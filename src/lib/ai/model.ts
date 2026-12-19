import type { Prompt } from "./prompts";

export class ModelError extends Error {
  constructor(
    public code: "timeout" | "quota" | "auth" | "model" | "blocked" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

export interface ModelReply {
  text: string;
  tokens: number;
}

/** The seam between the pipeline and a provider. Tests supply their own. */
export type ModelCall = (prompt: Prompt, schema: object, timeoutMs: number) => Promise<ModelReply>;

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

const byStatus = (status: number): ModelError => {
  if (status === 429) return new ModelError("quota", "The Gemini quota is used up for now. Wait a minute and try again.");
  if (status === 401 || status === 403) return new ModelError("auth", "Gemini rejected the server's API key.");
  if (status === 400) return new ModelError("model", "Gemini rejected the request. Check the API key and model settings.");
  if (status === 404) return new ModelError("model", "The configured Gemini model was not found.");
  return new ModelError("unavailable", "Gemini is not responding right now.");
};

interface GeminiBody {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  usageMetadata?: { totalTokenCount?: number };
}

/**
 * Server only. Errors never include the prompt, the reply or the key.
 * If Gemini answers 400 to the constrained request (for example a schema keyword or thinking setting
 * it does not accept), it asks again for plain JSON with the schema in the instructions, and as a last
 * resort without the thinking setting.
 * Every reply is still validated by code, so the fallback loosens the transport, not the checks.
 */
export function geminiModel(apiKey: string, model: string): ModelCall {
  const thinks = model.startsWith("gemini-3");
  /** Most capable first. Each step loosens the request, never the checks that run on the reply. */
  const attempts = [
    { schema: true, thinking: thinks },
    { schema: false, thinking: thinks },
    ...(thinks ? [{ schema: false, thinking: false }] : []),
  ];
  return async (prompt, schema, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    const post = (a: (typeof attempts)[number]) =>
      fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: a.schema ? prompt.system : `${prompt.system}\n\nReturn only JSON that matches this JSON Schema:\n${JSON.stringify(schema)}` }] },
          contents: [{ role: "user", parts: [{ text: prompt.user }] }],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 16_000,
            // Low thinking keeps a retry from running at the model's default depth, which can take a minute.
            ...(a.thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
            ...(a.schema ? { responseJsonSchema: schema } : {}),
          },
        }),
      });
    let body: GeminiBody;
    let tried = 0;
    try {
      let res: Response;
      do res = await post(attempts[tried++]);
      while (res.status === 400 && tried < attempts.length);
      if (!res.ok) throw byStatus(res.status);
      body = await res.json();
    } catch (e) {
      if (e instanceof ModelError) throw e;
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
        throw new ModelError("timeout", tried > 1 ? `Gemini took too long to reply, after ${tried - 1} ${tried === 2 ? "retry" : "retries"} with a simpler request.` : "Gemini took too long to reply.");
      }
      throw new ModelError("unavailable", "Gemini could not be reached.");
    }
    const text = (body.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    if (!text) throw new ModelError("blocked", "Gemini returned no answer for this request.");
    return { text, tokens: body.usageMetadata?.totalTokenCount ?? 0 };
  };
}
