// Real Gemini calls. Run with `npm run test:live` once GEMINI_API_KEY is set. Costs a few requests.
// It reports what the Generator and Judge actually did. A withheld answer is a valid outcome, so only
// transport failures and broken guarantees fail the run.
import { loadEnv } from "../../scripts/env.mjs";
import { describe, expect, it } from "vitest";
import { aiRequest, type AiOutcome, type AiRequest } from "@/lib/ai/contract";
import { geminiModel } from "@/lib/ai/model";
import { runPipeline } from "@/lib/ai/pipeline";
import { aiConfig } from "@/lib/server/config";
import { challengeRequest, insightsRequest, oracleRequest, planRequest, storyRequest } from "@/lib/client/requests";
import { emptyWorkspace, reduce } from "@/lib/client/state";
import type { Outputs } from "@/lib/ai/contract";
import { demo } from "../helpers";

loadEnv();
const { apiKey, generatorModel, judgeModel, judgeTimeoutMs } = aiConfig();
const live = apiKey ? describe : describe.skip;
const tally: string[] = [];

async function run(label: string, req: AiRequest): Promise<AiOutcome> {
  expect(aiRequest.safeParse(req).success).toBe(true);
  const outcome = await runPipeline(req, {
    generator: geminiModel(apiKey!, generatorModel),
    judge: geminiModel(apiKey!, judgeModel),
    models: { generator: generatorModel, judge: judgeModel },
    judgeTimeoutMs,
  });
  const verdict = outcome.status === "delivered" ? `${outcome.judge.verdict}${outcome.judge.repaired ? " after repair" : ""}` : outcome.status === "withheld" ? "withheld" : `unavailable (${outcome.code})`;
  const line = `${label.padEnd(22)} ${verdict.padEnd(24)} generator ${outcome.metrics.generatorMs.join("+")} ms, judge ${outcome.metrics.judgeMs.join("+")} ms, ${outcome.metrics.tokens} tokens`;
  tally.push(line);
  console.log(line);
  if (outcome.status !== "delivered") console.log("   reason:", outcome.reason, outcome.status === "withheld" ? outcome.details.slice(0, 3) : "");
  expect(outcome.status, `${label}: ${"reason" in outcome ? outcome.reason : ""}`).not.toBe("unavailable");
  return outcome;
}

live("real Gemini Generator and Judge on the demo data", () => {
  let ws = reduce(emptyWorkspace({ mode: "personal", year: 2026, title: "Live check", objectives: "", defaultPrivacy: "PRIVATE_ANALYSIS_ONLY" }), { do: "import_many", ...demo() });

  it("analyses the year", async () => {
    const out = await run("insights", insightsRequest(ws));
    if (out.status === "delivered") {
      const { insights } = out.result as Outputs["insights"];
      ws = reduce(ws, { do: "set_insights", insights, judge: out.judge });
      expect(insights.every((i) => i.evidenceIds.length > 0)).toBe(true);
    }
  });
  it("answers an English question from the records", async () => void (await run("oracle (English)", oracleRequest(ws, "What happened to my guitar goal, and what did I write about it?"))));
  it("answers a Hindi question against English records", async () => void (await run("oracle (Hindi)", oracleRequest(ws, "अगस्त में इतनी थकान क्यों थी?"))));
  it("answers a Hinglish question", async () => void (await run("oracle (Hinglish)", oracleRequest(ws, "September mein meri sabse badi mushkil kya thi?"))));
  it("admits missing evidence", async () => {
    const out = await run("oracle (no evidence)", oracleRequest(ws, "How much did I spend on my pet dog's vet bills?"));
    if (out.status === "delivered") expect((out.result as Outputs["oracle"]).insufficient).toBe(true);
  });
  it("revises an insight from the person's context", async () => {
    const insight = ws.insights[0];
    if (!insight) return console.log("skipped: no insight was delivered earlier");
    const context = "August was not draining. I chose those calls and enjoyed the client work.";
    ws = reduce(ws, { do: "add_correction", record: { content: context, insightId: insight.id } });
    await run("challenge", challengeRequest(ws, insight, context));
  });
  it("writes a plan", async () => void (await run("plan", planRequest(ws))));
  it("writes a story from shareable records only", async () => {
    const req = storyRequest(ws);
    expect(req.evidence.every((e) => e.privacy === "SHAREABLE")).toBe(true);
    const out = await run("story", req);
    if (out.status === "delivered") expect(JSON.stringify(out.result)).not.toMatch(/Anand|father|physiotherapy/i);
  });
  it("prints the summary", () => console.log(`\nSummary\n${tally.join("\n")}`));
});
