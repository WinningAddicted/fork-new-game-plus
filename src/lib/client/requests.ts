import { AI_LIMITS, PROMPT_VERSION, type AiOutcome, type AiRequest, type EvidenceInput, type Stage, type StreamEvent, type Task } from "@/lib/ai/contract";
import { buildFacts, computeStats } from "@/lib/analytics/stats";
import type { EvidenceRecord, Insight, Workspace } from "@/lib/domain/types";
import { mirrorOf } from "@/lib/ingest/classify";
import { analysable, storyRecords } from "@/lib/privacy/filter";
import { redact } from "@/lib/privacy/scan";
import { retrieve, spread } from "@/lib/retrieval/search";
import { currentReading } from "./state";
import { readCache, writeCache } from "./storage";

function toInput(r: EvidenceRecord, clean: (t: string) => string = (t) => t): EvidenceInput {
  if (r.privacy === "EXCLUDED") throw new Error("Excluded records must never be sent.");
  const content = clean(r.content);
  return {
    id: r.id, date: r.date, type: r.type, mirror: mirrorOf(r), source: r.sourceName.slice(0, 200), title: clean(r.title).slice(0, 200),
    content: content.length > AI_LIMITS.excerpt ? `${content.slice(0, AI_LIMITS.excerpt)}…` : content,
    amount: r.amount, hours: r.duration, privacy: r.privacy,
  };
}

const base = (ws: Workspace, task: Task, records: EvidenceRecord[], factsFrom: EvidenceRecord[]): AiRequest => ({
  task, consent: true, language: ws.language, mode: ws.mode, year: ws.year,
  evidence: records.slice(0, AI_LIMITS.evidence).map((r) => toInput(r)),
  facts: buildFacts(computeStats(factsFrom)).slice(0, AI_LIMITS.facts).map((f) => ({ ...f, label: f.label.slice(0, 200) })),
  ask: "", history: [], insight: null, insights: [], priorities: ws.priorities,
});

const merge = (...lists: EvidenceRecord[][]) => [...new Map(lists.flat().map((r) => [r.id, r])).values()];
const insightRefs = (ws: Workspace) => ws.insights.slice(0, 12).map((i) => ({ id: i.id, title: currentReading(i).title }));

// spread() ranks goals, milestones, journals and retrospectives first, so a smaller cap than the
// schema's own maximum still keeps everything with a story to tell; it only drops the generic
// "Maker block"/"Status sync" calendar filler. A real year's worth of that filler was the biggest
// thing bulking out the Generator's prompt, and so one of the biggest levers on how long it takes.
const INSIGHTS_EVIDENCE = 55;

export function insightsRequest(ws: Workspace): AiRequest {
  const records = analysable(ws.records);
  return base(ws, "insights", spread(records, INSIGHTS_EVIDENCE), records);
}

export function oracleRequest(ws: Workspace, question: string): AiRequest {
  const records = analysable(ws.records);
  const corrections = records.filter((r) => r.type === "correction").slice(-6);
  const found = retrieve(question, records, 28).records;
  return {
    ...base(ws, "oracle", merge(found, corrections), records),
    ask: question.slice(0, AI_LIMITS.ask),
    insights: insightRefs(ws),
    history: ws.oracle.filter((t) => t.source === "ai").slice(-3).map((t) => ({ question: t.question.slice(0, 600), answer: t.answer.slice(0, 1000) })),
  };
}

export function challengeRequest(ws: Workspace, insight: Insight, context: string): AiRequest {
  const records = analysable(ws.records);
  const reading = currentReading(insight);
  const cited = records.filter((r) => reading.evidenceIds.includes(r.id) || insight.evidenceIds.includes(r.id) || r.insightId === insight.id);
  return {
    ...base(ws, "challenge", merge(cited, retrieve(context, records, 14).records), records),
    ask: context.slice(0, AI_LIMITS.ask),
    insight: { id: insight.id, title: reading.title, explanation: reading.explanation },
  };
}

export function planRequest(ws: Workspace): AiRequest {
  const records = analysable(ws.records);
  return { ...base(ws, "plan", spread(records, 60), records), insights: insightRefs(ws) };
}

/** Facts are recomputed from shareable records alone, so a total can never reveal a private entry. */
export function storyRequest(ws: Workspace): AiRequest {
  const records = storyRecords(ws);
  const req = base(ws, "story", [], records);
  return { ...req, priorities: [], evidence: spread(records, 70).map((r) => toInput(r, redact)), facts: req.facts.map((f) => ({ ...f, label: redact(f.label) })) };
}

async function hash(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const offline = (code: string, reason: string): AiOutcome => ({ status: "unavailable", code, reason, trace: [], metrics: { generatorMs: [], judgeMs: [], tokens: 0 } });

export interface Reply {
  outcome: AiOutcome;
  cached: boolean;
}

/** Sends one request and reports stages. Only verified results are cached, keyed by the full input. */
export async function callAi(req: AiRequest, opts: { fresh: boolean; onStage: (s: Stage) => void }): Promise<Reply> {
  const body = JSON.stringify(req);
  const key = await hash(PROMPT_VERSION + body);
  if (!opts.fresh) {
    const hit = await readCache(key).catch(() => undefined);
    if (hit) return { outcome: hit, cached: true };
  }
  let outcome: AiOutcome | null = null;
  try {
    const res = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body });
    if (!res.ok || !res.body) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      return { outcome: offline(`http_${res.status}`, error ?? "The server could not handle this request."), cached: false };
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      buffer += value ?? "";
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line) as StreamEvent;
        if ("stage" in event) opts.onStage(event.stage);
        else outcome = event.outcome;
      }
      if (done) break;
    }
  } catch {
    return { outcome: offline("network", "The connection dropped before a verified answer arrived. Try again."), cached: false };
  }
  if (!outcome) return { outcome: offline("network", "The server stopped before a verified answer arrived. Try again."), cached: false };
  if (outcome.status === "delivered") await writeCache(key, outcome).catch(() => {});
  return { outcome, cached: false };
}
