import { describe, expect, it } from "vitest";
import { buildCharacter } from "@/lib/analytics/character";
import { DEFAULT_SIMULATION, findFork, simulate } from "@/lib/analytics/simulate";
import { buildFacts, computeStats, findBosses, peakMonth } from "@/lib/analytics/stats";
import { analysable } from "@/lib/privacy/filter";
import { demo, record } from "./helpers";

const records = analysable(demo().records);
const stats = computeStats(records);

describe("monthly statistics", () => {
  it("adds hours and spending by month", () => {
    const s = computeStats([record(), record({ id: "E2", duration: 1.5 }), record({ id: "E3", type: "expense", activity: "other", amount: 50, duration: null, date: "2026-04-01" })]);
    expect(s.months[2].hours.meeting).toBe(3.5);
    expect(s.months[3].spend).toBe(50);
    expect(buildFacts(s).find((f) => f.id === "S-meeting-hours")?.value).toBe(3.5);
  });
  it("matches the demo calendar", () => {
    expect(stats.months[8].hours.meeting).toBe(34);
    expect(peakMonth(stats, (m) => m.hours.meeting)).toBe(9);
  });
  it("handles an empty year", () => {
    const empty = computeStats([]);
    expect(peakMonth(empty, (m) => m.workHours)).toBeNull();
    expect(simulate(empty, DEFAULT_SIMULATION).available).toEqual([]);
  });
  it("calls a month a boss only when the person wrote about difficulty", () => {
    expect(findBosses(records, stats).map((b) => b.month)).toEqual([8, 9]);
    expect(findBosses(records.filter((r) => r.type !== "journal"), stats)).toEqual([]);
  });
});

describe("character", () => {
  it("leaves health, wealth, relationships and energy unknown without a self-report", () => {
    const basis = Object.fromEntries(buildCharacter(records, stats, {}).map((s) => [s.key, s.basis]));
    expect(basis).toEqual({ energy: "UNKNOWN", focus: "OBSERVED", wealth: "UNKNOWN", health: "UNKNOWN", relationships: "UNKNOWN", craft: "OBSERVED" });
  });
  it("labels a person's own rating", () => expect(buildCharacter(records, stats, { health: 6 }).find((s) => s.key === "health")).toMatchObject({ basis: "SELF-REPORTED", level: 60 }));
});

describe("simulation", () => {
  const run = (meeting: number, over = {}) => simulate(stats, { ...DEFAULT_SIMULATION, changes: { ...DEFAULT_SIMULATION.changes, meeting }, ...over });
  it("reproduces the record when nothing changes", () => expect(run(0).projectedWork).toBe(run(0).baselineWork));
  it("gives different numbers for different slider values", () => {
    const totals = [-60, -30, 0, 40].map((v) => run(v).projectedWork);
    expect(new Set(totals).size).toBe(4);
    expect(run(-50, { reinvest: 0 }).totals.meeting.projected).toBeCloseTo(run(0).totals.meeting.baseline / 2, 1);
  });
  it("moves the chosen share of freed hours into focus", () => {
    const r = run(-50, { reinvest: 100 });
    expect(r.focusGained).toBeCloseTo(r.totals.meeting.baseline / 2, 1);
    expect(r.projectedWork).toBeCloseTo(r.baselineWork, 1);
  });
  it("caps only the fork month on the alternative branch", () => {
    const fork = findFork(stats)!;
    const alt = run(0, { branch: "alternative" });
    expect(fork).toMatchObject({ month: 9, actual: 34 });
    expect(alt.months[8].projected.meeting).toBeCloseTo(fork.typical, 1);
    expect(alt.months[7].projected.meeting).toBe(alt.months[7].baseline.meeting);
  });
  it("reaches each ending from its rule", () => {
    expect(run(60).ending).toBe("Overextended Operator");
    expect(run(-40, { reinvest: 100 }).ending).toBe("Focused Creator");
    expect(run(-60, { reinvest: 0 }).ending).toBe("Sustainable Builder");
    expect(simulate(computeStats([record()]), DEFAULT_SIMULATION).ending).toBe("Balanced Explorer");
  });
});
