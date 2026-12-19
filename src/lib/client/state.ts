import type { AiOutcome } from "@/lib/ai/contract";
import { CHANGE_RANGE, DEFAULT_SIMULATION } from "@/lib/analytics/simulate";
import type {
  Claim, EvidenceRecord, Insight, InsightBody, InsightRevision, JudgeReport, MemoryGuess, Metrics, NextYearPlan, OracleTurn, PlanItemBody, PrivacySetting,
  Quest, ShareableStory, SimulationInput, SourceFile, StateAction, StatKey, StorySectionBody, StorySectionKind, Workspace,
} from "@/lib/domain/types";
import { ingest, parseInput, type IngestResult } from "@/lib/ingest/ingest";

export interface Setup {
  mode: Workspace["mode"];
  year: number;
  title: string;
  objectives: string;
  context?: string;
  defaultPrivacy: PrivacySetting;
}

const emptyMemory: MemoryGuess = { demanding: null, commitment: null, spending: null, strongest: null, achievement: "", revealed: false };
const emptyMetrics: Metrics = { calls: 0, pass: 0, repaired: 0, abstain: 0, failed: 0, generatorMs: [], judgeMs: [], tokens: 0 };

/** Objectives and context become ordinary evidence, so the AI must cite them like anything else. */
export function emptyWorkspace(setup: Setup): Workspace {
  const ws: Workspace = {
    version: 1, mode: setup.mode, year: setup.year, title: setup.title, priorities: [], defaultPrivacy: setup.defaultPrivacy, consentAt: null, language: "auto",
    nextEvidence: 1, sources: [], records: [], insights: [], insightsStale: false, insightsNotice: null, selfReports: {}, seals: [], memory: emptyMemory,
    simulation: DEFAULT_SIMULATION, quests: [], plan: null, story: null, oracle: [], metrics: emptyMetrics,
  };
  return ([["Your objectives.txt", "goal", setup.objectives], ["Your context.txt", "note", setup.context ?? ""]] as const).reduce(
    (w, [name, type, text]) => (text.trim() ? addImport(w, ingest(parseInput(name, text), { name, type, year: w.year, privacy: w.defaultPrivacy, nextEvidence: w.nextEvidence })) : w),
    ws,
  );
}

export type Action =
  | { do: "import"; result: IngestResult }
  | { do: "import_many"; sources: SourceFile[]; records: EvidenceRecord[]; nextEvidence: number }
  | { do: "remove_source"; id: string }
  | { do: "set_privacy"; ids: string[]; privacy: PrivacySetting }
  | { do: "confirm_record"; id: string; date: string | null }
  | { do: "set"; patch: Partial<Pick<Workspace, "consentAt" | "language" | "title">> }
  | { do: "set_insights"; insights: InsightBody[]; judge: JudgeReport }
  | { do: "add_correction"; record: Pick<EvidenceRecord, "content" | "insightId"> }
  | { do: "add_revision"; insightId: string; context: string; correctionId: string; body: InsightRevision; judge: JudgeReport }
  | { do: "seal_insight"; id: string; sealed: boolean }
  | { do: "self_report"; stat: StatKey; value: number | null }
  | { do: "memory"; patch: Partial<MemoryGuess> }
  | { do: "simulation"; patch: Partial<SimulationInput> }
  | { do: "quest_from_plan"; itemId: string }
  | { do: "quest_done"; id: string; done: boolean }
  | { do: "quest_remove"; id: string }
  | { do: "set_plan"; items: PlanItemBody[]; caveats: string[]; judge: JudgeReport }
  | { do: "plan_accept"; id: string; accepted: boolean }
  | { do: "plan_edit"; id: string; title: string; detail: string }
  | { do: "plan_remove"; id: string }
  | { do: "plan_move"; id: string; by: -1 | 1 }
  | { do: "priorities"; priorities: string[] }
  | { do: "set_story"; sections: StorySectionBody[]; judge: JudgeReport; receipt: ShareableStory["receipt"] }
  | { do: "story_section"; kind: StorySectionKind; patch: { heading?: string; text?: string; included?: boolean } }
  | { do: "story_approve"; approved: boolean }
  | { do: "oracle_add"; turn: OracleTurn }
  | { do: "oracle_action"; id: string; state: OracleTurn["actionState"] }
  | { do: "apply"; action: StateAction }
  | { do: "metrics"; outcome: AiOutcome };

export const uid = () => Math.random().toString(36).slice(2, 10);

const citedBy = (x: { evidenceIds: string[]; claims?: Claim[] }) => [...x.evidenceIds, ...(x.claims ?? []).flatMap((c) => c.evidenceIds)];

/** Marks AI output out of date after the records behind it change. The story is dropped because its privacy basis changed. */
const invalidate = (ws: Workspace): Workspace => ({
  ...ws,
  insightsStale: ws.insights.length > 0,
  plan: ws.plan && { ...ws.plan, stale: true },
  story: null,
});

/** Removes everything derived from records that may no longer be analysed. */
function withdraw(ws: Workspace, gone: Set<string>): Workspace {
  const clean = (x: { evidenceIds: string[]; claims?: Claim[] }) => !citedBy(x).some((id) => gone.has(id));
  const insights = ws.insights.filter(clean).map((i) => ({ ...i, revisions: i.revisions.filter((r) => clean(r.body) && !gone.has(r.correctionId)) }));
  const removed = ws.insights.length - insights.length;
  return invalidate({
    ...ws,
    insights,
    insightsNotice: removed ? `${removed} ${removed === 1 ? "insight was" : "insights were"} withdrawn because a record behind ${removed === 1 ? "it" : "them"} is no longer available.` : ws.insightsNotice,
    oracle: ws.oracle.filter(clean),
    quests: ws.quests.filter(clean),
    plan: ws.plan && { ...ws.plan, items: ws.plan.items.filter(clean) },
  });
}

function addImport(ws: Workspace, r: { source: SourceFile; records: EvidenceRecord[]; nextEvidence: number }): Workspace {
  return invalidate({ ...ws, sources: [...ws.sources, r.source], records: [...ws.records, ...r.records], nextEvidence: r.nextEvidence });
}

function addCorrection(ws: Workspace, content: string, insightId?: string): Workspace {
  const record: EvidenceRecord = {
    id: `E${ws.nextEvidence}`, sourceId: "corrections", sourceName: "Your context", type: "correction", activity: "other", date: null, endDate: null,
    title: content.slice(0, 90), content, category: null, amount: null, duration: null, privacy: "PRIVATE_ANALYSIS_ONLY", confidence: "high", status: "ready", notes: [],
    ...(insightId ? { insightId } : {}),
  };
  return { ...ws, records: [...ws.records, record], nextEvidence: ws.nextEvidence + 1 };
}

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

function questFromInsight(i: Insight): Quest {
  return {
    id: uid(), objective: i.quest.objective, reason: i.title, priority: i.strength === "strong" ? "high" : i.strength === "moderate" ? "medium" : "low",
    firstAction: i.quest.firstAction, targetDate: inDays(14), successIndicator: i.quest.successIndicator, origin: { kind: "insight", id: i.id, label: i.title },
    evidenceIds: i.evidenceIds, done: false,
  };
}

function applyAction(ws: Workspace, a: StateAction): Workspace {
  switch (a.type) {
    case "exclude_record":
      return reduce(ws, { do: "set_privacy", ids: [a.recordId], privacy: "EXCLUDED" });
    case "add_context":
      return invalidate(addCorrection(ws, a.text));
    case "challenge_insight":
      return addCorrection(ws, a.context, a.insightId);
    case "set_assumption":
      return reduce(ws, { do: "simulation", patch: { changes: { ...ws.simulation.changes, [a.control]: a.value } } });
    case "select_branch":
      return reduce(ws, { do: "simulation", patch: { branch: a.branch } });
    case "generate_quest": {
      const insight = ws.insights.find((i) => i.id === a.insightId);
      if (!insight || ws.quests.some((q) => q.origin.id === insight.id)) return ws;
      return { ...ws, quests: [...ws.quests, questFromInsight(insight)] };
    }
    case "set_priority":
      return reduce(ws, { do: "priorities", priorities: [a.text, ...ws.priorities.filter((p) => p !== a.text)].slice(0, 5) });
    case "seal":
      return { ...ws, seals: [...new Set([...ws.seals, a.target])], story: null };
    case "unseal":
      return { ...ws, seals: ws.seals.filter((s) => s !== a.target), story: null };
  }
}

const tally = (m: Metrics, o: AiOutcome): Metrics => ({
  calls: m.calls + 1,
  pass: m.pass + Number(o.status === "delivered" && !o.judge.repaired),
  repaired: m.repaired + Number(o.status === "delivered" && o.judge.repaired),
  abstain: m.abstain + Number(o.status === "withheld"),
  failed: m.failed + Number(o.status === "unavailable"),
  generatorMs: [...m.generatorMs, ...o.metrics.generatorMs].slice(-50),
  judgeMs: [...m.judgeMs, ...o.metrics.judgeMs].slice(-50),
  tokens: m.tokens + o.metrics.tokens,
});

const editPlan = (ws: Workspace, f: (items: NextYearPlan["items"]) => NextYearPlan["items"]): Workspace => (ws.plan ? { ...ws, plan: { ...ws.plan, items: f(ws.plan.items) } } : ws);

export function reduce(ws: Workspace, a: Action): Workspace {
  switch (a.do) {
    case "import":
      return addImport(ws, a.result);
    case "import_many":
      return invalidate({ ...ws, sources: [...ws.sources, ...a.sources], records: [...ws.records, ...a.records], nextEvidence: a.nextEvidence });
    case "remove_source": {
      const gone = new Set(ws.records.filter((r) => r.sourceId === a.id).map((r) => r.id));
      return withdraw({ ...ws, sources: ws.sources.filter((s) => s.id !== a.id), records: ws.records.filter((r) => !gone.has(r.id)) }, gone);
    }
    case "set_privacy": {
      const ids = new Set(a.ids);
      const next = { ...ws, records: ws.records.map((r) => (ids.has(r.id) ? { ...r, privacy: a.privacy } : r)) };
      return a.privacy === "EXCLUDED" ? withdraw(next, ids) : invalidate(next);
    }
    case "confirm_record":
      return invalidate({
        ...ws,
        records: ws.records.map((r) =>
          r.id === a.id ? { ...r, date: a.date, confidence: "medium", status: a.date && Number(a.date.slice(0, 4)) !== ws.year ? "outside_year" : "ready", notes: [...r.notes, "Checked by you."] } : r,
        ),
      });
    case "set":
      return { ...ws, ...a.patch };
    case "set_insights":
      return { ...ws, insights: a.insights.map((i) => ({ ...i, id: `I-${uid()}`, judge: a.judge, sealed: false, revisions: [] })), insightsStale: false, insightsNotice: null };
    case "add_correction":
      return addCorrection(ws, a.record.content, a.record.insightId);
    case "add_revision":
      return {
        ...ws,
        story: null,
        insights: ws.insights.map((i) =>
          i.id === a.insightId ? { ...i, revisions: [...i.revisions, { id: uid(), context: a.context, correctionId: a.correctionId, judge: a.judge, body: a.body }] } : i,
        ),
      };
    case "seal_insight":
      return { ...ws, insights: ws.insights.map((i) => (i.id === a.id ? { ...i, sealed: a.sealed } : i)), story: null };
    case "self_report": {
      const selfReports = { ...ws.selfReports };
      if (a.value === null) delete selfReports[a.stat];
      else selfReports[a.stat] = Math.min(10, Math.max(0, Math.round(a.value)));
      return { ...ws, selfReports };
    }
    case "memory":
      return { ...ws, memory: { ...ws.memory, ...a.patch } };
    case "simulation": {
      const next = { ...ws.simulation, ...a.patch };
      const clamp = (v: number) => Math.min(CHANGE_RANGE.max, Math.max(CHANGE_RANGE.min, v));
      return { ...ws, simulation: { ...next, changes: Object.fromEntries(Object.entries(next.changes).map(([k, v]) => [k, clamp(v)])) as SimulationInput["changes"] } };
    }
    case "quest_from_plan": {
      const item = ws.plan?.items.find((i) => i.id === a.itemId);
      if (!item || ws.quests.some((q) => q.origin.id === item.id)) return ws;
      const quest: Quest = {
        id: uid(), objective: item.title, reason: item.reason, priority: item.section === "priority" ? "high" : "medium", firstAction: item.detail, targetDate: inDays(30),
        successIndicator: `Done when: ${item.title}`, origin: { kind: "plan", id: item.id, label: item.title }, evidenceIds: item.evidenceIds, done: false,
      };
      return { ...ws, quests: [...ws.quests, quest] };
    }
    case "quest_done":
      return { ...ws, quests: ws.quests.map((q) => (q.id === a.id ? { ...q, done: a.done } : q)) };
    case "quest_remove":
      return { ...ws, quests: ws.quests.filter((q) => q.id !== a.id) };
    case "set_plan":
      return { ...ws, plan: { items: a.items.map((i) => ({ ...i, id: `P-${uid()}`, state: "proposed", edited: false })), caveats: a.caveats, judge: a.judge, stale: false } };
    case "plan_accept":
      return editPlan(ws, (items) => items.map((i) => (i.id === a.id ? { ...i, state: a.accepted ? "accepted" : "proposed" } : i)));
    case "plan_edit":
      return editPlan(ws, (items) => items.map((i) => (i.id === a.id ? { ...i, title: a.title, detail: a.detail, edited: true } : i)));
    case "plan_remove":
      return editPlan(ws, (items) => items.filter((i) => i.id !== a.id));
    case "plan_move":
      return editPlan(ws, (items) => {
        const from = items.findIndex((i) => i.id === a.id);
        let to = from + a.by;
        while (items[to] && items[to].section !== items[from].section) to += a.by;
        if (!items[to]) return items;
        const next = [...items];
        [next[from], next[to]] = [next[to], next[from]];
        return next;
      });
    case "priorities":
      return { ...ws, priorities: a.priorities, plan: ws.plan && { ...ws.plan, stale: true } };
    case "set_story":
      return { ...ws, story: { sections: a.sections.map((s) => ({ ...s, included: true, edited: false })), judge: a.judge, receipt: a.receipt, approved: false } };
    case "story_section":
      return ws.story
        ? { ...ws, story: { ...ws.story, approved: false, sections: ws.story.sections.map((s) => (s.kind === a.kind ? { ...s, ...a.patch, edited: s.edited || a.patch.text !== undefined || a.patch.heading !== undefined } : s)) } }
        : ws;
    case "story_approve":
      return ws.story ? { ...ws, story: { ...ws.story, approved: a.approved } } : ws;
    case "oracle_add":
      return { ...ws, oracle: [...ws.oracle, a.turn].slice(-40) };
    case "oracle_action":
      return { ...ws, oracle: ws.oracle.map((t) => (t.id === a.id ? { ...t, actionState: a.state } : t)) };
    case "apply":
      return applyAction(ws, a.action);
    case "metrics":
      return { ...ws, metrics: tally(ws.metrics, a.outcome) };
  }
}

/** Actions worth an Undo step. Typing, sliders and bookkeeping are left out. */
export const UNDOABLE: ReadonlySet<Action["do"]> = new Set<Action["do"]>(["import", "import_many", "remove_source", "set_privacy", "confirm_record", "apply", "seal_insight", "plan_remove", "plan_move", "quest_remove", "quest_done", "set_insights", "set_plan"]);

/** The latest reading of an insight: its newest revision, or the original. */
export function currentReading(i: Insight): Pick<InsightBody, "title" | "explanation" | "evidenceIds"> {
  return i.revisions.at(-1)?.body ?? i;
}
