import type { ActivityClass, Control, SimulationInput } from "@/lib/domain/types";
import { CONTROLS } from "@/lib/domain/types";
import { median, round, type YearStats } from "./stats";

export const CONTROL_LABEL: Record<Control, string> = {
  meeting: "Meeting load",
  late_work: "Late work",
  exercise: "Exercise",
  spending: "Spending",
  learning: "Learning",
  personal: "Personal time",
};

export const DEFAULT_SIMULATION: SimulationInput = {
  changes: { meeting: 0, late_work: 0, exercise: 0, spending: 0, learning: 0, personal: 0 },
  reinvest: 50,
  branch: "recorded",
  picks: {},
  finished: false,
};

export const CHANGE_RANGE = { min: -80, max: 100 };

export interface ForkEvent {
  month: number;
  actual: number;
  typical: number;
}

/** The fork: the month whose meeting hours sit furthest above the person's own typical month. */
export function findFork(stats: YearStats): ForkEvent | null {
  const active = stats.months.filter((m) => m.hours.meeting > 0);
  if (active.length < 3) return null;
  const typical = median(active.map((m) => m.hours.meeting));
  const peak = active.reduce((a, b) => (b.hours.meeting > a.hours.meeting ? b : a));
  return peak.hours.meeting > typical ? { month: peak.month, actual: round(peak.hours.meeting), typical: round(typical) } : null;
}

export interface SimMonth {
  month: number;
  baseline: Record<Control, number>;
  projected: Record<Control, number>;
  baselineWork: number;
  projectedWork: number;
  focusGained: number;
}

export type Ending = "Sustainable Builder" | "Focused Creator" | "Balanced Explorer" | "Overextended Operator";

export interface SimulationResult {
  months: SimMonth[];
  totals: Record<Control, { baseline: number; projected: number }>;
  baselineWork: number;
  projectedWork: number;
  focusGained: number;
  heavyMonths: { baseline: number; projected: number };
  heavyThreshold: number;
  available: Control[];
  ending: Ending;
  endingRule: string;
}

const hoursOf = (c: Control): ActivityClass | null => (c === "spending" ? null : c);

export function simulate(stats: YearStats, input: SimulationInput): SimulationResult {
  const fork = findFork(stats);
  const months = stats.months.map((m): SimMonth => {
    const baseline = {} as Record<Control, number>;
    const projected = {} as Record<Control, number>;
    for (const c of CONTROLS) {
      const cls = hoursOf(c);
      baseline[c] = cls ? m.hours[cls] : m.spend;
      let from = baseline[c];
      if (c === "meeting" && input.branch === "alternative" && fork?.month === m.month) from = Math.min(from, fork.typical);
      const pick = input.picks?.[m.month]?.changes[c] ?? 0;
      projected[c] = from * Math.max(0, 1 + (input.changes[c] + pick) / 100);
    }
    const freed = Math.max(0, baseline.meeting + baseline.late_work - projected.meeting - projected.late_work);
    const focusGained = (freed * input.reinvest) / 100;
    return {
      month: m.month, baseline, projected, focusGained,
      baselineWork: m.workHours,
      projectedWork: projected.meeting + projected.late_work + m.hours.focus + focusGained,
    };
  });

  const sum = (f: (m: SimMonth) => number) => months.reduce((n, m) => n + f(m), 0);
  const totals = Object.fromEntries(CONTROLS.map((c) => [c, { baseline: round(sum((m) => m.baseline[c])), projected: round(sum((m) => m.projected[c])) }])) as SimulationResult["totals"];
  const baselineWork = sum((m) => m.baselineWork);
  const projectedWork = sum((m) => m.projectedWork);
  const focusGained = sum((m) => m.focusGained);
  const heavyThreshold = median(months.filter((m) => m.baselineWork > 0).map((m) => m.baselineWork)) * 1.25;
  const heavy = (f: (m: SimMonth) => number) => (heavyThreshold > 0 ? months.filter((m) => f(m) > heavyThreshold).length : 0);
  const heavyMonths = { baseline: heavy((m) => m.baselineWork), projected: heavy((m) => m.projectedWork) };

  const restore = (k: "baseline" | "projected") => sum((m) => m[k].exercise + m[k].personal + m[k].learning);
  const restoreGrew = restore("projected") > restore("baseline");
  const ratio = baselineWork ? projectedWork / baselineWork : 1;

  let ending: Ending;
  let endingRule: string;
  if (ratio > 1.05 || heavyMonths.projected >= 3) {
    ending = "Overextended Operator";
    endingRule = "Projected work hours rise more than 5%, or three or more months stay above 1.25 times your typical month.";
  } else if (baselineWork > 0 && focusGained >= baselineWork * 0.05) {
    ending = "Focused Creator";
    endingRule = "At least 5% of your recorded work hours move from meetings and late work into focused work.";
  } else if (ratio <= 0.95) {
    ending = "Sustainable Builder";
    endingRule = "Projected work hours fall by at least 5%, with fewer than three heavy months.";
  } else {
    ending = "Balanced Explorer";
    endingRule = restoreGrew
      ? "Work hours hold steady while exercise, learning or personal time grows."
      : "Work hours stay within 5% of the record and no other rule applies.";
  }

  return {
    months, totals, heavyMonths, ending, endingRule,
    baselineWork: round(baselineWork),
    projectedWork: round(projectedWork),
    focusGained: round(focusGained),
    heavyThreshold: round(heavyThreshold),
    available: CONTROLS.filter((c) => totals[c].baseline > 0),
  };
}
