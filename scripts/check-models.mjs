// Confirms the key works and both model IDs exist, then makes one tiny real call to each.
// Usage: npm run check:models   (reads GEMINI_API_KEY from the environment or .env.local; never prints it)
import { loadEnv } from "./env.mjs";

loadEnv();
const key = process.env.GEMINI_API_KEY;
const models = {
  Generator: process.env.GEMINI_GENERATOR_MODEL || "gemini-3-flash-preview",
  Judge: process.env.GEMINI_JUDGE_MODEL || "gemini-3.5-flash-lite",
};
if (!key) {
  console.error("GEMINI_API_KEY is not set. Put it in .env.local or export it, then run this again.");
  process.exit(1);
}
const base = "https://generativelanguage.googleapis.com/v1beta/models";
const headers = { "x-goog-api-key": key, "content-type": "application/json" };
let failed = false;

for (const [role, id] of Object.entries(models)) {
  const info = await fetch(`${base}/${id}`, { headers }).catch(() => null);
  if (!info) { console.error(`${role} ${id}: could not reach Gemini (network or proxy).`); failed = true; continue; }
  if (!info.ok) { console.error(`${role} ${id}: model lookup failed with HTTP ${info.status}. Check the model ID and key.`); failed = true; continue; }
  const meta = await info.json();
  const canGenerate = meta.supportedGenerationMethods?.includes("generateContent");
  const start = performance.now();
  const res = await fetch(`${base}/${id}:generateContent`, {
    method: "POST", headers,
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: 'Reply with JSON {"ok": true}.' }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 200 },
    }),
  }).catch(() => null);
  const ms = Math.round(performance.now() - start);
  const body = res?.ok ? await res.json() : null;
  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const ok = canGenerate && /"ok"\s*:\s*true/.test(text);
  console.log(`${ok ? "OK  " : "FAIL"} ${role.padEnd(9)} ${id}  generateContent=${canGenerate ? "yes" : "no"}  real call ${res ? `HTTP ${res.status}` : "failed"} in ${ms} ms`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);
