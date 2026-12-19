import type { ActivityClass, EvidenceRecord, Fact, RecordType } from "@/lib/domain/types";
import { monthOf } from "@/lib/ingest/dates";

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: number) => MONTH_NAMES[m - 1];

export const ACTIVITY_LABEL: Record<ActivityClass, string> = {
  meeting: "Meetings",
  late_work: "Late work",
  focus: "Focused work",
  exercise: "Exercise",
  learning: "Learning",
  personal: "Personal time",
  milestone: "Milestones",
  other: "Other",
};

export const round = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface MonthStats {
  month: number;
  records: number;
  byType: Partial<Record<RecordType, number>>;
  hours: Record<ActivityClass, number>;
  totalHours: number;
  /** Meetings, late work and focused work. */
  workHours: number;
  spend: number;
  milestones: EvidenceRecord[];
}

export interface YearStats {
  months: MonthStats[];
  total: number;
  undated: number;
  hours: Record<ActivityClass, number>;
  spend: number;
  hasSpend: boolean;
  spendByCategory: [string, number][];
  milestones: EvidenceRecord[];
}

const zeroHours = (): Record<ActivityClass, number> => ({ meeting: 0, late_work: 0, focus: 0, exercise: 0, learning: 0, personal: 0, milestone: 0, other: 0 });

/** Expects authorised records only (see privacy/filter.ts). */
export function computeStats(records: EvidenceRecord[]): YearStats {
  const months: MonthStats[] = MONTH_NAMES.map((_, i) => ({ month: i + 1, records: 0, byType: {}, hours: zeroHours(), totalHours: 0, workHours: 0, spend: 0, milestones: [] }));
  const hours = zeroHours();
  const categories = new Map<string, number>();
  let spend = 0;
  let undated = 0;

  for (const r of records) {
    const isSpend = r.type === "expense" && r.amount !== null;
    if (r.duration) hours[r.activity] += r.duration;
    if (isSpend) {
      spend += r.amount!;
      const key = r.category || "Uncategorised";
      categories.set(key, (categories.get(key) ?? 0) + r.amount!);
    }
    const m = monthOf(r.date);
    if (m === null) {
      undated++;
      continue;
    }
    const s = months[m - 1];
    s.records++;
    s.byType[r.type] = (s.byType[r.type] ?? 0) + 1;
    if (r.duration) {
      s.hours[r.activity] += r.duration;
      s.totalHours += r.duration;
      if (r.activity === "meeting" || r.activity === "late_work" || r.activity === "focus") s.workHours += r.duration;
    }
    if (isSpend) s.spend += r.amount!;
    if (r.activity === "milestone") s.milestones.push(r);
  }

  return {
    months,
    total: records.length,
    undated,
    hours,
    spend,
    hasSpend: records.some((r) => r.type === "expense" && r.amount !== null),
    spendByCategory: [...categories].sort((a, b) => b[1] - a[1]),
    milestones: months.flatMap((m) => m.milestones),
  };
}

/** First month with the highest positive value, or null when nothing was recorded. */
export function peakMonth(stats: YearStats, value: (m: MonthStats) => number): number | null {
  let best: MonthStats | null = null;
  for (const m of stats.months) if (value(m) > 0 && (!best || value(m) > value(best))) best = m;
  return best?.month ?? null;
}

const TIMED: ActivityClass[] = ["meeting", "late_work", "focus", "exercise", "learning", "personal"];

/** Every number the AI is allowed to state about totals comes from this list. */
export function buildFacts(stats: YearStats): Fact[] {
  const facts: Fact[] = [];
  const add = (key: string, label: string, value: number, unit: string, month: number | null = null) =>
    facts.push({ id: `S-${key}`, key, label, value: round(value), unit, month });
  const pad = (m: number) => String(m).padStart(2, "0");

  add("records", "Records analysed", stats.total, "records");
  if (stats.undated) add("undated", "Records without a date", stats.undated, "records");
  const covered = stats.months.filter((m) => m.records > 0).length;
  add("months-covered", "Months with at least one record", covered, "months");
  if (stats.milestones.length) add("milestones", "Milestones logged in the year", stats.milestones.length, "milestones");

  const half = (cls: ActivityClass, from: number) => stats.months.slice(from, from + 6).reduce((n, m) => n + m.hours[cls], 0);
  for (const cls of TIMED) {
    if (!stats.hours[cls]) continue;
    const name = ACTIVITY_LABEL[cls];
    add(`${cls}-hours`, `${name}: hours recorded in the year`, stats.hours[cls], "hours");
    const [h1, h2] = [half(cls, 0), half(cls, 6)];
    add(`${cls}-h1`, `${name}: hours, January to June`, h1, "hours");
    add(`${cls}-h2`, `${name}: hours, July to December`, h2, "hours");
    if (h1 > 0 && h2 > 0) add(`${cls}-half-change`, `${name}: percent change, second half against first half`, ((h2 - h1) / h1) * 100, "percent");
    for (const m of stats.months) if (m.hours[cls]) add(`${cls}-${pad(m.month)}`, `${name}: hours in ${monthName(m.month)}`, m.hours[cls], "hours", m.month);
  }
  const active = stats.months.filter((m) => m.workHours > 0);
  if (active.length) {
    add("work-typical", "Typical (median) recorded work hours in a month", median(active.map((m) => m.workHours)), "hours");
    const p = peakMonth(stats, (m) => m.workHours)!;
    add("work-peak", `Highest recorded work hours in a month (${monthName(p)})`, stats.months[p - 1].workHours, "hours", p);
  }
  for (const m of stats.months) if (m.milestones.length) add(`milestones-${pad(m.month)}`, `Milestones logged in ${monthName(m.month)}`, m.milestones.length, "milestones", m.month);
  if (stats.hasSpend) {
    add("spend", "Recorded spending in the year", stats.spend, "currency");
    for (const m of stats.months) if (m.spend) add(`spend-${pad(m.month)}`, `Recorded spending in ${monthName(m.month)}`, m.spend, "currency", m.month);
    stats.spendByCategory.slice(0, 5).forEach(([c, v], i) => add(`spend-cat-${i + 1}`, `Recorded spending on ${c}`, v, "currency"));
  }
  return facts;
}

const DIFFICULT = /\b(exhaust(ed|ing)|overwhelm(ed|ing)|burn(t|ed)? ?out|struggl(ed|ing)|stress(ed|ful)|drained|draining|anxious|rough|worn out|hard week|hard month|too much)\b/i;

export interface Boss {
  month: number;
  evidence: EvidenceRecord[];
  workHours: number;
  typical: number;
}

/** A boss needs the person's own words about difficulty, not just a busy calendar. */
export function findBosses(records: EvidenceRecord[], stats: YearStats): Boss[] {
  const typical = median(stats.months.filter((m) => m.workHours > 0).map((m) => m.workHours));
  return stats.months.flatMap((m) => {
    const evidence = records.filter((r) => (r.type === "journal" || r.type === "retrospective") && monthOf(r.date) === m.month && DIFFICULT.test(r.content));
    const heavy = typical > 0 && m.workHours >= typical * 1.2;
    return evidence.length >= 2 || (evidence.length === 1 && heavy) ? [{ month: m.month, evidence, workHours: round(m.workHours), typical: round(typical) }] : [];
  });
}

export const formatMonthSummary = (m: MonthStats) => `${m.records} records, ${round(m.workHours)} recorded work hours, ${m.milestones.length} milestones.`;
