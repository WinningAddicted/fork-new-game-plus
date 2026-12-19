import { describe, expect, it } from "vitest";
import { calculate, parseCommand, validateAction } from "@/lib/retrieval/intent";
import { readFilters, retrieve, spread } from "@/lib/retrieval/search";
import { analysable } from "@/lib/privacy/filter";
import { emptyWorkspace } from "@/lib/client/state";
import { demo } from "./helpers";

const records = analysable(demo().records);
const top = (q: string, n = 4) => retrieve(q, records, n).records.map((r) => `${r.title} ${r.content}`).join("\n");

describe("retrieval", () => {
  it("finds the matching records", () => expect(top("What happened with the guitar?")).toMatch(/guitar/i));
  it("applies month filters", () => expect(retrieve("What happened in August?", records).records.every((r) => r.date?.startsWith("2026-08"))).toBe(true));
  it("does not read the verb 'may' as a month", () => {
    expect(readFilters("What may happen next?").months).toEqual([]);
    expect(readFilters("How was work in May?").months).toEqual([5]);
  });
  it.each(["अगस्त में इतनी थकान क्यों थी?", "August mein itni thakan kyun thi?"])("reaches English records from: %s", (q) => expect(top(q)).toMatch(/exhausted/i));
  it("falls back to a spread and says so", () => expect(retrieve("zzxqv", records, 10)).toMatchObject({ matched: false }));
  it("keeps goals and several months in a bounded spread", () => {
    const s = spread(records, 40);
    expect(s).toHaveLength(40);
    expect(new Set(s.map((r) => r.date?.slice(5, 7))).size).toBeGreaterThan(10);
  });
});

describe("calculated answers", () => {
  const fmt = (f: { value: number; unit: string }) => `${f.value} ${f.unit}`;
  it("answers counting questions from records", () => {
    expect(calculate("How many hours of meetings in September?", records, fmt)?.answer).toContain("34 hours");
    expect(calculate("Which month had the most meetings?", records, fmt)?.answer).toMatch(/^September/);
  });
  it("leaves judgement to the AI", () => expect(calculate("Why did I spend so much?", records, fmt)).toBeNull());
  it("admits when nothing is recorded", () => expect(calculate("How much did I spend in total?", records.filter((r) => r.type !== "expense"), fmt)?.facts).toEqual([]));
});

describe("state actions", () => {
  const ws = { ...emptyWorkspace({ mode: "personal", year: 2026, title: "T", objectives: "", defaultPrivacy: "SHAREABLE" }), records };
  it("parses direct commands", () => {
    expect(parseCommand("Seal my Wealth stat.")).toEqual({ type: "seal", target: "stat:wealth" });
    expect(parseCommand("Reduce meeting load by 30%")).toEqual({ type: "set_assumption", control: "meeting", value: -30 });
    expect(parseCommand("exclude E4")).toEqual({ type: "exclude_record", recordId: "E4" });
    expect(parseCommand("Was August hard?")).toBeNull();
  });
  it("rejects actions outside the allowed set", () => {
    const raw = { value: null, text: null };
    expect(validateAction({ ...raw, type: "exclude_record", target: "E9999" }, ws)).toBeNull();
    expect(validateAction({ ...raw, type: "delete_everything", target: "" }, ws)).toBeNull();
    expect(validateAction({ ...raw, type: "seal", target: "stat:salary" }, ws)).toBeNull();
    expect(validateAction({ ...raw, type: "set_assumption", target: "meeting", value: 900 }, ws)).toBeNull();
    expect(validateAction({ ...raw, type: "set_assumption", target: "meeting", value: -20 }, ws)).toMatchObject({ control: "meeting", value: -20 });
  });
});
