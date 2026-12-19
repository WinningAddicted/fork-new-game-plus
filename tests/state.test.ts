import { describe, expect, it } from "vitest";
import { challengeRequest, insightsRequest, oracleRequest, planRequest, storyRequest } from "@/lib/client/requests";
import { emptyWorkspace, reduce } from "@/lib/client/state";
import { aiRequest } from "@/lib/ai/contract";
import type { InsightBody, Workspace } from "@/lib/domain/types";
import { demo, verdict } from "./helpers";

const report = { ...verdict(), repaired: false };
const body = (title: string, evidenceIds: string[]): InsightBody => ({
  title, category: "pattern", explanation: "x", claims: [{ text: "x", kind: "observation", evidenceIds }], evidenceIds, period: "2026", strength: "moderate", caveats: ["y"],
  alternativeExplanation: "z", contextQuestion: null, mirrors: { intended: null, recorded: null, remembered: null }, quest: { objective: "o", firstAction: "f", successIndicator: "s" },
});
const start = (): Workspace => {
  const ws = emptyWorkspace({ mode: "personal", year: 2026, title: "My year", objectives: "", defaultPrivacy: "PRIVATE_ANALYSIS_ONLY" });
  return reduce(reduce(ws, { do: "import_many", ...demo() }), { do: "set_insights", insights: [body("A", ["E1", "E2"]), body("B", ["E3"])], judge: report });
};

describe("privacy changes", () => {
  it("withdraws insights built on a record that becomes excluded, and keeps the rest", () => {
    const ws = reduce(start(), { do: "set_privacy", ids: ["E1"], privacy: "EXCLUDED" });
    expect(ws.insights.map((i) => i.title)).toEqual(["B"]);
    expect(ws.insightsNotice).toMatch(/1 insight was withdrawn/);
  });
  it("never puts an excluded record in any request", () => {
    const base = start();
    const target = base.records.find((r) => r.title.startsWith("Exhausted"))!;
    const ws = reduce(base, { do: "set_privacy", ids: [target.id], privacy: "EXCLUDED" });
    for (const req of [insightsRequest(ws), oracleRequest(ws, "When was I exhausted in August?"), challengeRequest(ws, ws.insights[0], "exhausted"), planRequest(ws), storyRequest(ws)]) {
      expect(JSON.stringify(req)).not.toContain("started my actual work");
      expect(aiRequest.safeParse(req).success).toBe(true);
    }
  });
  it("builds story requests, totals included, from shareable records only", () => {
    const req = storyRequest(start());
    expect(req.evidence.every((e) => e.privacy === "SHAREABLE")).toBe(true);
    expect(req.facts.some((f) => f.key.startsWith("spend"))).toBe(false);
    expect(req.evidence.some((e) => e.type === "journal")).toBe(false);
  });
});

describe("challenging an insight", () => {
  it("keeps the original, stores the context as evidence and appends the revision", () => {
    let ws = start();
    const insight = ws.insights[0];
    const id = `E${ws.nextEvidence}`;
    ws = reduce(ws, { do: "add_correction", record: { content: "That month was not draining.", insightId: insight.id } });
    expect(challengeRequest(ws, insight, "not draining").evidence.map((e) => e.id)).toContain(id);
    ws = reduce(ws, { do: "add_revision", insightId: insight.id, context: "c", correctionId: id, judge: report, body: { title: "A2", explanation: "n", whatChanged: "w", claims: [], evidenceIds: [id], strength: "thin", caveats: [] } });
    expect(ws.insights[0]).toMatchObject({ title: "A", revisions: [{ body: { title: "A2" } }] });
  });
});

describe("state actions", () => {
  it("creates one quest per insight and completes it", () => {
    let ws = start();
    const action = { do: "apply", action: { type: "generate_quest", insightId: ws.insights[0].id } } as const;
    ws = reduce(reduce(ws, action), action);
    expect(ws.quests).toHaveLength(1);
    expect(reduce(ws, { do: "quest_done", id: ws.quests[0].id, done: true }).quests[0].done).toBe(true);
  });
  it("seals a stat out of the story", () => {
    const before = storyRequest(start());
    const after = storyRequest(reduce(start(), { do: "apply", action: { type: "seal", target: "stat:craft" } }));
    expect(before.facts.some((f) => f.key === "milestones")).toBe(true);
    expect(after.facts.some((f) => f.key === "milestones")).toBe(false);
  });
  it("drops approval when a story is edited", () => {
    let ws = reduce(start(), { do: "set_story", judge: report, receipt: { included: 1, withheldPrivate: 0, withheldSealed: 0, neverSent: 0 }, sections: [{ kind: "opening", heading: "h", text: "t", evidenceIds: [] }] });
    ws = reduce(reduce(ws, { do: "story_approve", approved: true }), { do: "story_section", kind: "opening", patch: { text: "new" } });
    expect(ws.story).toMatchObject({ approved: false, sections: [{ edited: true }] });
  });
  it("leaves the previous state untouched, so Undo can restore it", () => {
    const before = start();
    const copy = structuredClone(before);
    reduce(before, { do: "remove_source", id: before.sources[0].id });
    expect(before).toEqual(copy);
  });
});

it("turns stated objectives into evidence", () => {
  const ws = emptyWorkspace({ mode: "team", year: 2026, title: "T", objectives: "- Ship v2\n- Hire one person", defaultPrivacy: "SHAREABLE" });
  expect(ws.records.map((r) => [r.id, r.type, r.title])).toEqual([["E1", "goal", "Ship v2"], ["E2", "goal", "Hire one person"]]);
});
