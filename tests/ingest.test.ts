import { describe, expect, it } from "vitest";
import { ingest, IngestError, parseInput } from "@/lib/ingest/ingest";
import { parseDate } from "@/lib/ingest/dates";
import { demo } from "./helpers";

const opts = { name: "x.csv", type: "expense" as const, year: 2026, privacy: "PRIVATE_ANALYSIS_ONLY" as const, nextEvidence: 1 };
const load = (text: string, over = {}) => ingest(parseInput("x.csv", text), { ...opts, ...over });

describe("CSV import", () => {
  it("maps common columns and assigns sequential evidence IDs", () => {
    const { records, nextEvidence } = load('Transaction Date,Merchant,Category,Amount\n2026-01-05,"Cafe, Corner",Food,"1,20,000.50"\n2026-01-06,Bus,Travel,40');
    expect(records.map((r) => r.id)).toEqual(["E1", "E2"]);
    expect(records[0]).toMatchObject({ title: "Cafe, Corner", amount: 120000.5, date: "2026-01-05", category: "Food" });
    expect(nextEvidence).toBe(3);
  });
  it("reports malformed rows instead of dropping them", () => {
    const { records, source } = load("date,title,amount\n2026-01-05,Cafe,10\n2026-01-06,Bus\n2026-01-07,,5");
    expect(records).toHaveLength(1);
    expect(source.rejected.map((r) => r.row)).toEqual([3, 4]);
  });
  it("holds impossible dates, bad numbers and ambiguous dates for review", () => {
    const { records } = load("date,title,amount\n2026-02-30,A,10\n2026-02-03,B,ten\n03/04/2026,C,5");
    expect(records.map((r) => r.status)).toEqual(["needs_review", "needs_review", "needs_review"]);
  });
  it("settles day-first order from the rest of the column", () => {
    const { records } = load("date,title,amount\n03/04/2026,A,1\n25/04/2026,B,1");
    expect(records[0]).toMatchObject({ date: "2026-04-03", status: "ready" });
  });
  it("keeps records from other years but sets them aside", () => expect(load("date,title\n2024-01-01,Old").records[0].status).toBe("outside_year"));
  it("converts minutes to hours", () => expect(load("date,title,duration_minutes\n2026-01-01,Run,90", { type: "activity" }).records[0].duration).toBe(1.5));
  it("asks for a mapping check when columns are unfamiliar", () => expect(parseInput("x.csv", "foo,bar\n1,2").mappingCertain).toBe(false));
  it.each([["x.csv", ""], ["x.csv", "date,title"], ["x.exe", "hello"], ["x.json", "{bad"], ["x.txt", "a\u0000b"]])("rejects an unusable file: %s", (name, text) => {
    expect(() => parseInput(name, text)).toThrow(IngestError);
  });
});

describe("other formats", () => {
  it("splits a journal at its date headings", () => {
    const { records } = ingest(parseInput("j.md", "# Diary\n\n## 12 March 2026\nGood day.\n\nStill good.\n\n2026-03-14: Short one"), { ...opts, type: "journal" });
    expect(records.map((r) => [r.date, r.content])).toEqual([["2026-03-12", "Good day.\n\nStill good."], ["2026-03-14", "Short one"]]);
  });
  it("splits undated lists into one record per goal", () => {
    expect(ingest(parseInput("g.md", "# Goals\n\n- Run\n- Read"), { ...opts, type: "goal" }).records.map((r) => r.title)).toEqual(["Run", "Read"]);
  });
  it("reads JSON and calendar files", () => {
    expect(ingest(parseInput("a.json", '[{"date":"2026-01-02","title":"A"}]'), opts).records[0].date).toBe("2026-01-02");
    const ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260105T213000Z\nDTEND:20260105T230000Z\nSUMMARY:Catch-up\nRRULE:FREQ=WEEKLY\nEND:VEVENT\nEND:VCALENDAR";
    const out = ingest(parseInput("a.ics", ics), { ...opts, type: "calendar" });
    expect(out.records[0]).toMatchObject({ duration: 1.5, date: "2026-01-05", activity: "late_work" });
    expect(out.source.warnings[0]).toMatch(/repeating/);
  });
  it("never rolls an invalid date over to the next month", () => expect(parseDate("31/04/2026")).toBeNull());
});

it("imports the demo files through the same path, including one unreadable date", () => {
  const { records, sources } = demo();
  expect(sources.every((s) => s.demo)).toBe(true);
  expect(records.filter((r) => r.status === "needs_review").map((r) => r.title)).toEqual(["Desk lamp"]);
  expect(new Set(records.map((r) => r.id)).size).toBe(records.length);
});
