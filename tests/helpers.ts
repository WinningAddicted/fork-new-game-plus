import { readFileSync } from "node:fs";
import type { AiRequest, JudgeOutput, Outputs } from "@/lib/ai/contract";
import type { ModelCall } from "@/lib/ai/model";
import { JUDGE_CHECKS, type EvidenceRecord } from "@/lib/domain/types";
import { DEMO_FILES, ingestDemo } from "@/lib/ingest/demo";

export const demo = () => ingestDemo(DEMO_FILES.map(({ name }) => ({ name, text: readFileSync(`public/demo/${name}`, "utf8") })));

export const record = (over: Partial<EvidenceRecord> = {}): EvidenceRecord => ({
  id: "E1", sourceId: "F1", sourceName: "a.csv", type: "calendar", activity: "meeting", date: "2026-03-04", endDate: null, title: "Planning", content: "Planning",
  category: "Meeting", amount: null, duration: 2, privacy: "SHAREABLE", confidence: "high", status: "ready", notes: [], ...over,
});

export const aiRequest = (over: Partial<AiRequest> = {}): AiRequest => ({
  task: "oracle", consent: true, language: "en", mode: "personal", year: 2026,
  evidence: [
    { id: "E1", date: "2026-08-14", type: "journal", mirror: "remembered", source: "journal.md", title: "Exhausted", content: "Exhausted. In calls until 7.", amount: null, hours: null, privacy: "PRIVATE_ANALYSIS_ONLY" },
    { id: "E2", date: "2026-08-03", type: "calendar", mirror: "recorded", source: "calendar.csv", title: "Client steering", content: "Client steering", amount: null, hours: 10.5, privacy: "SHAREABLE" },
  ],
  facts: [{ id: "S-meeting-08", key: "meeting-08", label: "Meetings: hours in August", value: 31, unit: "hours", month: 8 }],
  ask: "How was August?", history: [], insight: null, insights: [], priorities: [], ...over,
});

export const oracle = (over: Partial<Outputs["oracle"]> = {}): Outputs["oracle"] => ({
  answer: "August held 31 meeting hours and you wrote that you were exhausted.", insufficient: false,
  claims: [{ text: "Meetings took 31 hours in August.", kind: "observation", evidenceIds: ["S-meeting-08"] }],
  evidenceIds: ["S-meeting-08", "E1"], strength: "moderate", caveats: ["One journal entry cannot describe a whole month."], nextAction: null, action: null, ...over,
});

export const verdict = (over: Partial<JudgeOutput> = {}): JudgeOutput => ({
  verdict: "PASS", checks: Object.fromEntries(JUDGE_CHECKS.map((c) => [c, { pass: true, note: "ok" }])) as JudgeOutput["checks"],
  hardFailures: [], unsupportedClaims: [], invalidReferences: [], privacyViolations: [], missingCaveats: [], repairInstructions: "", reason: "Supported.", ...over,
});

/** Replays scripted replies in order and records the prompts. Used only in tests. */
export function scripted(...replies: (object | string | Error)[]) {
  const prompts: string[] = [];
  const call: ModelCall = async (prompt) => {
    prompts.push(prompt.user);
    const reply = replies[prompts.length - 1];
    if (reply === undefined) throw new Error("unexpected extra model call");
    if (reply instanceof Error) throw reply;
    return { text: typeof reply === "string" ? reply : JSON.stringify(reply), tokens: 10 };
  };
  return { call, prompts };
}
