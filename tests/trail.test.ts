import { describe, expect, it } from "vitest";
import { DEFAULT_SIMULATION, findFork, simulate } from "@/lib/analytics/simulate";
import { computeStats } from "@/lib/analytics/stats";
import { consequenceOf, optionsFor, typicalMeetings, withPicks } from "@/lib/analytics/trail";
import { analysable } from "@/lib/privacy/filter";
import { demo } from "./helpers";

const stats = computeStats(analysable(demo().records));

describe("choices at a stop", () => {
  it("always begins with staying the course and offers at most four choices", () => {
    for (let m = 1; m <= 12; m++) {
      const o = optionsFor(stats, m);
      expect(o[0].id).toBe("stay");
      expect(o[0].changes).toEqual({});
      expect(o.length).toBeLessThanOrEqual(4);
    }
  });
  it("offers nothing to change in a month with no records", () => {
    const empty = computeStats([]);
    expect(optionsFor(empty, 5).map((o) => o.id)).toEqual(["stay"]);
  });
  it("holds the fork month's meetings to the typical month", () => {
    const fork = findFork(stats)!;
    const o = optionsFor(stats, fork.month).find((x) => x.id === "meetings")!;
    const projected = simulate(stats, withPicks({ [fork.month]: { id: o.id, label: o.label, changes: o.changes } })).months[fork.month - 1].projected.meeting;
    expect(Math.abs(projected - typicalMeetings(stats))).toBeLessThan(0.6);
  });
  it("only offers changes to things the month actually recorded", () => {
    for (let m = 1; m <= 12; m++) {
      const month = stats.months[m - 1];
      for (const o of optionsFor(stats, m)) {
        if (o.changes.late_work !== undefined) expect(month.hours.late_work).toBeGreaterThan(0);
        if (o.changes.meeting !== undefined) expect(month.hours.meeting).toBeGreaterThan(0);
        if (o.changes.spending !== undefined) expect(month.spend).toBeGreaterThan(0);
      }
    }
  });
});

describe("a choice changes its own month and nothing else", () => {
  const fork = findFork(stats)!;
  const o = optionsFor(stats, fork.month).find((x) => x.id === "meetings")!;
  const input = withPicks({ [fork.month]: { id: o.id, label: o.label, changes: o.changes } });
  const base = simulate(stats, DEFAULT_SIMULATION);
  const after = simulate(stats, input);
  it("lowers work hours in the chosen month", () => {
    expect(after.months[fork.month - 1].projectedWork).toBeLessThan(base.months[fork.month - 1].projectedWork);
  });
  it("leaves every other month as recorded", () => {
    after.months.filter((m) => m.month !== fork.month).forEach((m, i) => expect(m.projectedWork).toBeCloseTo(base.months.filter((b) => b.month !== fork.month)[i].projectedWork, 9));
  });
  it("reports the year to date up to the chosen month", () => {
    const c = consequenceOf(stats, input, fork.month);
    expect(c.ytdProjected).toBeLessThan(c.ytdBaseline);
    expect(c.changedControls).toEqual(["meeting"]);
  });
  it("still works for a workspace saved before the trail existed", () => {
    const old = { changes: DEFAULT_SIMULATION.changes, reinvest: DEFAULT_SIMULATION.reinvest, branch: DEFAULT_SIMULATION.branch };
    expect(simulate(stats, old).projectedWork).toBe(base.projectedWork);
  });
});
