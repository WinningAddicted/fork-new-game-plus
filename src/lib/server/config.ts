import "server-only";

/** Both IDs come from Google's public model list; confirm them with `npm run check:models`. */
const DEFAULTS = { generator: "gemini-3-flash-preview", judge: "gemini-3.5-flash-lite" };

export function aiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || null;
  return {
    apiKey,
    generatorModel: process.env.GEMINI_GENERATOR_MODEL?.trim() || DEFAULTS.generator,
    judgeModel: process.env.GEMINI_JUDGE_MODEL?.trim() || DEFAULTS.judge,
    judgeTimeoutMs: Math.min(30_000, Math.max(2_000, Number(process.env.GEMINI_JUDGE_TIMEOUT_MS) || 8_000)),
  };
}
