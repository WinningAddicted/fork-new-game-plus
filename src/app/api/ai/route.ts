import { AI_LIMITS, aiRequest, type StreamEvent } from "@/lib/ai/contract";
import { geminiModel } from "@/lib/ai/model";
import { runPipeline } from "@/lib/ai/pipeline";
import { aiConfig } from "@/lib/server/config";
import { checkRate, defaultStore } from "@/lib/server/rateLimit";

export const maxDuration = 120;

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

/** Reads at most `limit` bytes, whatever Content-Length claims. */
async function readBody(req: Request, limit: number): Promise<string | null> {
  if (!req.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Requests must come from this site.");
  const { apiKey, generatorModel, judgeModel, judgeTimeoutMs } = aiConfig();
  if (!apiKey) return fail(503, "AI is not set up on this server yet. Everything that does not use AI still works.");

  const body = await readBody(req, AI_LIMITS.bodyBytes);
  if (body === null) return fail(413, "This request is too large.");
  let parsed;
  try {
    parsed = aiRequest.safeParse(JSON.parse(body));
  } catch {
    return fail(400, "This request is not valid JSON.");
  }
  if (!parsed.success) return fail(400, "This request was rejected because it does not match the allowed format or privacy rules.");

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  try {
    const limited = await checkRate(ip, defaultStore());
    if (limited) return fail(429, limited);
  } catch {
    return fail(503, "Usage limits could not be checked, so the request was not sent.");
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The browser went away; the pipeline result has nowhere to go.
        }
      };
      try {
        const outcome = await runPipeline(parsed.data, {
          generator: geminiModel(apiKey, generatorModel),
          judge: geminiModel(apiKey, judgeModel),
          models: { generator: generatorModel, judge: judgeModel },
          judgeTimeoutMs,
          onStage: (stage) => send({ stage }),
        });
        const { metrics, status } = outcome;
        // Counts and timings only; never content.
        console.info(JSON.stringify({ event: "ai", task: parsed.data.task, status, ...metrics }));
        send({ outcome });
      } catch {
        console.error(JSON.stringify({ event: "ai_error", task: parsed.data.task }));
        send({ outcome: { status: "unavailable", code: "internal", reason: "Something failed on the server. Nothing was saved.", metrics: { generatorMs: [], judgeMs: [], tokens: 0 }, trace: [] } });
      }
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
