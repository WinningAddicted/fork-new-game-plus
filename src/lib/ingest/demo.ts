import type { PrivacySetting, RecordType, Workspace } from "@/lib/domain/types";
import { ingest, parseInput } from "./ingest";

export const DEMO_YEAR = 2026;

/** Only file names and default privacy live here. Every record goes through the normal import path. */
export const DEMO_FILES: { name: string; type: RecordType; privacy: PrivacySetting }[] = [
  { name: "goals.md", type: "goal", privacy: "SHAREABLE" },
  { name: "journal.md", type: "journal", privacy: "PRIVATE_ANALYSIS_ONLY" },
  { name: "calendar.csv", type: "calendar", privacy: "SHAREABLE" },
  { name: "activity.csv", type: "activity", privacy: "SHAREABLE" },
  { name: "projects.csv", type: "project", privacy: "SHAREABLE" },
  { name: "expenses.csv", type: "expense", privacy: "PRIVATE_ANALYSIS_ONLY" },
  { name: "retrospective.md", type: "retrospective", privacy: "SHAREABLE" },
];

export function ingestDemo(files: { name: string; text: string }[], nextEvidence = 1): Pick<Workspace, "sources" | "records" | "nextEvidence"> {
  const out: Pick<Workspace, "sources" | "records" | "nextEvidence"> = { sources: [], records: [], nextEvidence };
  for (const meta of DEMO_FILES) {
    const file = files.find((f) => f.name === meta.name);
    if (!file) continue;
    const result = ingest(parseInput(file.name, file.text), { ...meta, year: DEMO_YEAR, nextEvidence: out.nextEvidence, demo: true });
    out.sources.push(result.source);
    out.records.push(...result.records);
    out.nextEvidence = result.nextEvidence;
  }
  return out;
}
