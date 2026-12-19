import { describe, expect, it } from "vitest";
import { analysable, storyReceipt, storyRecords } from "@/lib/privacy/filter";
import { findContactDetails, redact, scanStory } from "@/lib/privacy/scan";
import { record } from "./helpers";

const records = [
  record(),
  record({ id: "E2", privacy: "PRIVATE_ANALYSIS_ONLY", content: "Missed the birthday call with Anand because of steering", title: "Missed call", amount: 4800 }),
  record({ id: "E3", privacy: "EXCLUDED" }),
  record({ id: "E4", status: "needs_review" }),
  record({ id: "E5", date: "2026-08-01" }),
  record({ id: "E6", type: "expense", activity: "other", amount: 900 }),
];
const ws = { records, seals: ["month:8", "stat:wealth"], insights: [] };

describe("permissions", () => {
  it("keeps excluded and unreviewed records out of analysis", () => expect(analysable(records).map((r) => r.id)).toEqual(["E1", "E2", "E5", "E6"]));
  it("keeps private, sealed-month and sealed-stat records out of a story", () => expect(storyRecords(ws).map((r) => r.id)).toEqual(["E1"]));
  it("accounts for every record in the receipt", () => expect(storyReceipt(ws)).toEqual({ included: 1, withheldPrivate: 1, withheldSealed: 2, neverSent: 2 }));
});

describe("story scan", () => {
  const withheld = [records[1]];
  it("finds copied phrases, names and amounts from withheld records", () => {
    const kinds = scanStory("I missed the birthday call with Anand and paid 4,800.", withheld, [records[0]]).map((f) => f.kind);
    expect(new Set(kinds)).toEqual(new Set(["phrase", "name", "amount"]));
  });
  it("passes a clean story", () => expect(scanStory("I learned to protect my mornings.", withheld, [records[0]])).toEqual([]));
  it("masks contact details but leaves dates alone", () => {
    expect(redact("Mail a@b.com or +91 98765 43210 on 2026-03-04")).toBe("Mail [email address removed] or [phone number removed] on 2026-03-04");
    expect(findContactDetails("see https://x.y/z")).toEqual(["link"]);
  });
});
