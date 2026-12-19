import type { Control, TrailPick } from "@/lib/domain/types";
import { DEFAULT_SIMULATION, simulate, type SimulationResult } from "./simulate";
import { median, round, type MonthStats, type YearStats } from "./stats";
import type { SimulationInput } from "@/lib/domain/types";

export interface TrailOption extends TrailPick {
  detail: string;
}

/** The typical meeting month, taken over months that have any meetings. */
export const typicalMeetings = (stats: YearStats) => median(stats.months.filter((m) => m.hours.meeting > 0).map((m) => m.hours.meeting));

/**
 * What the player can do at one stop. Every option is a percent change to this month's own recorded
 * numbers, so nothing is offered for something the records do not contain. "Stay the course" is always first.
 */
export function optionsFor(stats: YearStats, month: number): TrailOption[] {
  const m: MonthStats = stats.months[month - 1];
  const out: TrailOption[] = [{ id: "stay", label: "Stay the course", detail: "Live the month the way you recorded it.", changes: {} }];

  if (m.hours.meeting > 0) {
    const typical = typicalMeetings(stats);
    if (typical > 0 && m.hours.meeting > typical * 1.1) {
      const cut = -Math.round((1 - typical / m.hours.meeting) * 100);
      out.push({ id: "meetings", label: "Hold meetings to a normal month", detail: `Meetings fall from ${round(m.hours.meeting)} to about ${round(typical)} hours.`, changes: { meeting: cut } });
    } else {
      out.push({ id: "meetings", label: "Cut meetings by a third", detail: `Meetings fall from ${round(m.hours.meeting)} to about ${round(m.hours.meeting * 0.67)} hours.`, changes: { meeting: -33 } });
    }
  }
  if (m.hours.late_work > 0) {
    out.push({ id: "late", label: "Stop when the day ends", detail: `Late work falls from ${round(m.hours.late_work)} to about ${round(m.hours.late_work * 0.25)} hours.`, changes: { late_work: -75 } });
  }
  if (m.hours.exercise > 0 || m.hours.personal > 0) {
    out.push({ id: "move", label: "Make room to move", detail: "Exercise and personal time each grow by half again, from what you recorded.", changes: { ...(m.hours.exercise > 0 ? { exercise: 50 } : {}), ...(m.hours.personal > 0 ? { personal: 50 } : {}) } });
  }
  if (m.spend > 0) {
    out.push({ id: "spend", label: "Spend less", detail: "Recorded spending falls by 30 percent.", changes: { spending: -30 } });
  }
  // Four choices at most keeps a stop readable: stay plus the three most relevant.
  return out.slice(0, 4);
}

/** A trail with only these picks, and every other month as recorded. */
export const withPicks = (picks: SimulationInput["picks"]): SimulationInput => ({ ...DEFAULT_SIMULATION, picks });

export interface Consequence {
  month: number;
  baselineWork: number;
  projectedWork: number;
  focusGained: number;
  /** Year to date, up to and including this month. */
  ytdBaseline: number;
  ytdProjected: number;
  changedControls: Control[];
}

export function consequenceOf(stats: YearStats, input: SimulationInput, month: number): Consequence {
  const result: SimulationResult = simulate(stats, input);
  const upTo = result.months.filter((x) => x.month <= month);
  const here = result.months[month - 1];
  return {
    month,
    baselineWork: round(here.baselineWork),
    projectedWork: round(here.projectedWork),
    focusGained: round(here.focusGained),
    ytdBaseline: round(upTo.reduce((n, x) => n + x.baselineWork, 0)),
    ytdProjected: round(upTo.reduce((n, x) => n + x.projectedWork, 0)),
    changedControls: Object.keys(input.picks?.[month]?.changes ?? {}) as Control[],
  };
}
