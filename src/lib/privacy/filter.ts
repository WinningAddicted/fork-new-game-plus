import type { EvidenceRecord, Workspace } from "@/lib/domain/types";
import { monthOf } from "@/lib/ingest/dates";

/** Records that may be analysed privately. Excluded, unreviewed and out-of-year records never pass. */
export const analysable = (records: EvidenceRecord[]) => records.filter((r) => r.status === "ready" && r.privacy !== "EXCLUDED");

const STAT_RECORDS: Record<string, (r: EvidenceRecord) => boolean> = {
  wealth: (r) => r.type === "expense" || r.amount !== null,
  health: (r) => r.activity === "exercise",
  focus: (r) => r.activity === "focus",
  craft: (r) => r.activity === "milestone" || r.activity === "learning",
  relationships: (r) => r.activity === "personal",
  energy: (r) => r.activity === "late_work",
};

/** Records allowed into a shareable story: marked SHAREABLE and not under any seal. */
export function storyRecords(ws: Pick<Workspace, "records" | "seals" | "insights">): EvidenceRecord[] {
  const sealed = new Set(ws.seals);
  const sealedByInsight = new Set(ws.insights.filter((i) => i.sealed).flatMap((i) => i.evidenceIds));
  const sealedStats = Object.entries(STAT_RECORDS).filter(([k]) => sealed.has(`stat:${k}`)).map(([, test]) => test);
  return analysable(ws.records).filter(
    (r) => r.privacy === "SHAREABLE" && !sealed.has(`month:${monthOf(r.date)}`) && !sealedByInsight.has(r.id) && !sealedStats.some((test) => test(r)),
  );
}

export function storyReceipt(ws: Pick<Workspace, "records" | "seals" | "insights">) {
  const included = storyRecords(ws).length;
  const usable = analysable(ws.records);
  const withheldPrivate = usable.filter((r) => r.privacy === "PRIVATE_ANALYSIS_ONLY").length;
  return {
    included,
    withheldPrivate,
    withheldSealed: usable.length - withheldPrivate - included,
    neverSent: ws.records.length - usable.length,
  };
}
