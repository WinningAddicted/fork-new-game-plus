import type { EvidenceRecord, Fact, StateAction, Workspace } from "@/lib/domain/types";
import { CONTROLS, STATS } from "@/lib/domain/types";
import { ACTIVITY_LABEL, buildFacts, computeStats, monthName, peakMonth, round, type YearStats } from "@/lib/analytics/stats";
import { readFilters } from "./search";

export interface Calculated {
  answer: string;
  facts: Fact[];
  evidenceIds: string[];
}

const SUBJECTS: [string, RegExp, (s: YearStats, m: number) => number][] = [
  ["meeting", /\bmeetings?\b|मीटिंग|बैठक/i, (s, m) => s.months[m - 1].hours.meeting],
  ["late_work", /\blate (work|nights?)\b/i, (s, m) => s.months[m - 1].hours.late_work],
  ["exercise", /\b(exercise|workouts?)\b/i, (s, m) => s.months[m - 1].hours.exercise],
  ["learning", /\blearning\b/i, (s, m) => s.months[m - 1].hours.learning],
  ["focus", /\bfocus(ed)?( work)?\b/i, (s, m) => s.months[m - 1].hours.focus],
  ["spend", /\b(spend(ing)?|spent|expenses?|kharcha?)\b|खर्च/i, (s, m) => s.months[m - 1].spend],
  ["milestones", /\bmilestones?\b/i, (s, m) => s.months[m - 1].milestones.length],
];

const idsFor = (key: string, records: EvidenceRecord[]) =>
  records.filter((r) => (key === "spend" ? r.type === "expense" && r.amount !== null : key === "milestones" ? r.activity === "milestone" : r.activity === key && r.duration !== null));

/**
 * Answers plain counting questions without AI. Returns null for anything that needs judgement,
 * so "why did meetings grow?" still goes to the Generator and Judge.
 */
export function calculate(question: string, records: EvidenceRecord[], format: (f: Fact) => string): Calculated | null {
  if (/\b(why|should|feel|because|mean|worth|relat|compare|versus|vs)\b|क्यों|\bkyu+n?\b/i.test(question)) return null;
  const total = /\b(how (much|many)|total|number of|kitn[aei])\b|कितन/i.test(question);
  const peak = /\b(which|what) month\b|\b(busiest|highest|most|peak)\b.*\bmonth\b|\bmonth\b.*\b(most|highest)\b|kis mah?ine|किस महीने/i.test(question);
  if (!total && !peak) return null;
  const hits = SUBJECTS.filter(([, rule]) => rule.test(question));
  if (hits.length !== 1) return null;
  const [key, , value] = hits[0];
  const stats = computeStats(records);
  const facts = buildFacts(stats);
  const source = idsFor(key, records);
  const missing: Calculated = { answer: "Nothing in your usable records covers that, so there is no number to give.", facts: [], evidenceIds: [] };

  if (peak) {
    const m = peakMonth(stats, (s) => value(stats, s.month));
    if (!m) return missing;
    const fact = facts.find((f) => f.id === `S-${key}-${String(m).padStart(2, "0")}`)!;
    return { answer: `${monthName(m)}, with ${format(fact)} recorded.`, facts: [fact], evidenceIds: source.filter((r) => Number(r.date?.slice(5, 7)) === m).map((r) => r.id) };
  }
  const { months } = readFilters(question);
  const wanted = months.length ? months.map((m) => `S-${key}-${String(m).padStart(2, "0")}`) : [key === "spend" || key === "milestones" ? `S-${key}` : `S-${key}-hours`];
  const found = facts.filter((f) => wanted.includes(f.id));
  if (!found.length) return missing;
  const inScope = source.filter((r) => !months.length || months.includes(Number(r.date?.slice(5, 7))));
  return { answer: `${found.map((f) => `${f.label}: ${format(f)}`).join(". ")}. Counted from ${inScope.length} records.`, facts: found, evidenceIds: inScope.map((r) => r.id) };
}

const CONTROL_WORDS: [(typeof CONTROLS)[number], RegExp][] = [
  ["meeting", /meeting/i], ["late_work", /late (work|night)/i], ["exercise", /exercise/i], ["spending", /spend/i], ["learning", /learning/i], ["personal", /personal time/i],
];

/** Direct commands that need no AI. Anything phrased loosely goes to the Oracle instead. */
export function parseCommand(text: string): StateAction | null {
  const t = text.trim().replace(/[.!]+$/, "");
  let m = t.match(/^(seal|unseal)\s+(?:my\s+)?(\w+)(?:\s+stat)?$/i);
  if (m) {
    const name = m[2].toLowerCase();
    const type = m[1].toLowerCase() as "seal" | "unseal";
    if ((STATS as readonly string[]).includes(name)) return { type, target: `stat:${name}` };
    const month = readFilters(`in ${name}`).months[0];
    if (month) return { type, target: `month:${month}` };
  }
  m = t.match(/^exclude\s+(?:record\s+)?(E\d+)$/i);
  if (m) return { type: "exclude_record", recordId: m[1].toUpperCase() };
  m = t.match(/^(reduce|cut|increase|raise)\s+(?:my\s+)?(.+?)\s+by\s+(\d{1,3})\s*(?:%|percent)$/i);
  if (m) {
    const control = CONTROL_WORDS.find(([, rule]) => rule.test(m![2]))?.[0];
    if (control) return { type: "set_assumption", control, value: (/reduce|cut/i.test(m[1]) ? -1 : 1) * Number(m[3]) };
  }
  if (/^show (me )?the alternative branch$/i.test(t)) return { type: "select_branch", branch: "alternative" };
  if (/^show (me )?the recorded branch$/i.test(t)) return { type: "select_branch", branch: "recorded" };
  m = t.match(/^(?:change|set) my priority to\s+(.{2,80})$/i);
  if (m) return { type: "set_priority", text: m[1] };
  return null;
}

/** Code, not the AI, decides whether a proposed action is allowed. */
export function validateAction(raw: { type: string; target: string; value: number | null; text: string | null } | null, ws: Workspace): StateAction | null {
  if (!raw) return null;
  const target = raw.target.trim();
  const text = raw.text?.trim().slice(0, 1000) ?? "";
  switch (raw.type) {
    case "challenge_insight":
      return ws.insights.some((i) => i.id === target) && text ? { type: raw.type, insightId: target, context: text } : null;
    case "add_context":
      return text ? { type: raw.type, text } : null;
    case "exclude_record":
      return ws.records.some((r) => r.id === target && r.privacy !== "EXCLUDED") ? { type: raw.type, recordId: target } : null;
    case "set_assumption":
      return (CONTROLS as readonly string[]).includes(target) && raw.value !== null && Number.isFinite(raw.value) && raw.value >= -80 && raw.value <= 100
        ? { type: raw.type, control: target as (typeof CONTROLS)[number], value: round(raw.value, 0) }
        : null;
    case "select_branch":
      return target === "recorded" || target === "alternative" ? { type: raw.type, branch: target } : null;
    case "generate_quest":
      return ws.insights.some((i) => i.id === target) ? { type: raw.type, insightId: target } : null;
    case "set_priority":
      return text ? { type: raw.type, text: text.slice(0, 120) } : null;
    case "seal":
    case "unseal": {
      const ok = /^stat:(energy|focus|wealth|health|relationships|craft)$/.test(target) || /^month:([1-9]|1[0-2])$/.test(target);
      return ok ? { type: raw.type, target } : null;
    }
    default:
      return null;
  }
}

export function describeAction(a: StateAction, ws: Workspace): string {
  const insight = (id: string) => ws.insights.find((i) => i.id === id)?.title ?? id;
  const sealName = (t: string) => (t.startsWith("month:") ? monthName(Number(t.slice(6))) : `the ${t.slice(5)} stat`);
  switch (a.type) {
    case "challenge_insight": return `Challenge “${insight(a.insightId)}” with your context`;
    case "add_context": return `Save this as your own context: “${a.text}”`;
    case "exclude_record": return `Exclude ${a.recordId} from all analysis`;
    case "set_assumption": return `Set ${a.control === "spending" ? "Spending" : ACTIVITY_LABEL[a.control]} to ${a.value > 0 ? "+" : ""}${a.value}% in the simulation`;
    case "select_branch": return `Show the ${a.branch} branch`;
    case "generate_quest": return `Create a quest from “${insight(a.insightId)}”`;
    case "set_priority": return `Put “${a.text}” first in your priorities`;
    case "seal": return `Seal ${sealName(a.target)} out of your story`;
    case "unseal": return `Unseal ${sealName(a.target)}`;
  }
}
