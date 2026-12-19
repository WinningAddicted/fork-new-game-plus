import Papa from "papaparse";
import type { Confidence, EvidenceRecord, PrivacySetting, RecordType, RejectedRow, SourceFile } from "@/lib/domain/types";
import { classify } from "./classify";
import { detectDayFirst, parseDate, type DayFirst } from "./dates";

export const LIMITS = { fileBytes: 2_000_000, rowsPerFile: 5_000, records: 10_000, contentChars: 4_000 };

export const FIELDS = ["date", "endDate", "title", "description", "category", "amount", "duration"] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, string>>;

const ALIASES: Record<Field, string[]> = {
  date: ["date", "start", "start date", "start time", "day", "when", "timestamp", "transaction date", "created", "datetime"],
  endDate: ["end", "end date", "end time", "finish", "due", "due date"],
  title: ["title", "subject", "summary", "name", "event", "merchant", "payee", "activity", "task", "project", "goal"],
  description: ["description", "notes", "note", "details", "memo", "text", "content", "entry", "body", "comment"],
  category: ["category", "type", "kind", "label", "tag", "status"],
  amount: ["amount", "cost", "price", "total", "spend", "spent", "value", "debit", "inr", "usd"],
  duration: ["duration", "hours", "duration hours", "duration (hours)", "hrs", "minutes", "duration minutes", "duration (minutes)", "mins"],
};

const norm = (s: string) => s.toLowerCase().replace(/[_-]+/g, " ").trim();

export interface Table {
  columns: string[];
  rows: { row: number; values: Record<string, string> }[];
  rejected: RejectedRow[];
}

export interface ParsedInput {
  kind: "table" | "entries";
  table?: Table;
  mapping?: Mapping;
  /** False when no date or no text column was recognised, so the person should check it. */
  mappingCertain: boolean;
  entries?: Entry[];
  rejected: RejectedRow[];
  warnings: string[];
}

interface Entry {
  row: number;
  date: string;
  endDate?: string;
  title: string;
  content: string;
  category?: string;
  amount?: string;
  duration?: string;
  durationUnit?: "hours" | "minutes";
}

export class IngestError extends Error {}

export function suggestMapping(columns: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<string>();
  for (const field of FIELDS) {
    for (const alias of ALIASES[field]) {
      const hit = columns.find((c) => !used.has(c) && norm(c) === alias);
      if (hit) {
        mapping[field] = hit;
        used.add(hit);
        break;
      }
    }
  }
  return mapping;
}

function parseCsv(text: string): Table {
  const out = Papa.parse<string[]>(text.trim(), { skipEmptyLines: "greedy" });
  const [header, ...body] = out.data;
  if (!header || header.length === 0 || body.length === 0) throw new IngestError("This CSV has no data rows below its header.");
  if (body.length > LIMITS.rowsPerFile) throw new IngestError(`This file has ${body.length} rows. The limit is ${LIMITS.rowsPerFile}.`);
  const columns = header.map((c, i) => c.trim() || `Column ${i + 1}`);
  if (new Set(columns).size !== columns.length) throw new IngestError("Two columns share the same name. Rename one and import again.");
  const broken = new Set(out.errors.filter((e) => e.type === "Quotes" && e.row !== undefined).map((e) => e.row! - 1));
  const rows: Table["rows"] = [];
  const rejected: RejectedRow[] = [];
  body.forEach((cells, i) => {
    const row = i + 2;
    if (cells.length !== columns.length || broken.has(i)) {
      const reason = broken.has(i) ? "Unclosed or misplaced quotes" : `Has ${cells.length} cells; the header has ${columns.length}`;
      rejected.push({ row, reason, raw: cells.join(",").slice(0, 300) });
      return;
    }
    rows.push({ row, values: Object.fromEntries(columns.map((c, j) => [c, cells[j].trim()])) });
  });
  return { columns, rows, rejected };
}

function parseJson(text: string): Table {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new IngestError("This file is not valid JSON.");
  }
  const list = Array.isArray(data) ? data : data && typeof data === "object" ? Object.values(data).find(Array.isArray) : null;
  if (!list || list.length === 0) throw new IngestError("No list of records was found in this JSON.");
  if (list.length > LIMITS.rowsPerFile) throw new IngestError(`This file has ${list.length} records. The limit is ${LIMITS.rowsPerFile}.`);
  const columns = new Set<string>();
  const rows: Table["rows"] = [];
  const rejected: RejectedRow[] = [];
  list.forEach((item: unknown, i: number) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      rejected.push({ row: i + 1, reason: "Not an object", raw: JSON.stringify(item).slice(0, 300) });
      return;
    }
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(item)) {
      columns.add(k);
      values[k] = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    }
    rows.push({ row: i + 1, values });
  });
  return { columns: [...columns], rows, rejected };
}

/** Splits prose into entries at date headings; a file without dates splits at blank lines. */
function parseProse(text: string): Entry[] {
  const blocks: Entry[] = [];
  let current: { date: string; lines: string[]; row: number } | null = null;
  const flush = () => {
    if (!current) return;
    const { date, row, lines } = current;
    const paragraphs = date ? [lines.join("\n")] : lines.join("\n").split(/\n\s*\n/);
    for (const p of paragraphs) {
      const items = !date && /^\s*[-*]\s/.test(p) ? p.split(/\n(?=\s*[-*]\s)/) : [p];
      for (const item of items) {
        const content = item.trim();
        const plain = content.replace(/^[-*#>\s]+/, "");
        if (plain && !(content.startsWith("#") && !content.includes("\n"))) blocks.push({ row, date, title: plain.split("\n")[0].slice(0, 90), content });
      }
    }
  };
  text.split(/\r?\n/).forEach((line, i) => {
    const bare = line.replace(/^[#*\s>-]+/, "").replace(/\*+/g, "");
    const parsed = parseDate(bare);
    if (parsed) {
      flush();
      const stamp = bare.match(/^(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+\.?,?\s+\d{4}|[a-z]+\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})/i)?.[0] ?? "";
      const rest = bare.slice(stamp.length).replace(/^[\s:–—-]+/, "");
      current = { date: stamp, row: i + 1, lines: rest ? [rest] : [] };
    } else {
      current ??= { date: "", row: i + 1, lines: [] };
      current.lines.push(line);
    }
  });
  flush();
  return blocks;
}

function parseIcs(text: string): { entries: Entry[]; warnings: string[] } {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  let repeating = 0;
  const entries = unfolded.split("BEGIN:VEVENT").slice(1).map((event, i): Entry => {
    const get = (key: string) =>
      (event.match(new RegExp(`^${key}[^:\\r\\n]*:(.*)$`, "m"))?.[1] ?? "").trim().replace(/\\([,;])/g, "$1").replace(/\\n/gi, "\n");
    if (get("RRULE")) repeating++;
    const [start, end] = [get("DTSTART"), get("DTEND")];
    const clock = (s: string) => s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
    const [a, b] = [clock(start), clock(end)];
    const at = (m: RegExpMatchArray) => Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    const hours = a && b ? (at(b) - at(a)) / 3_600_000 : 0;
    return {
      row: i + 1,
      date: a ? `${a[1]}-${a[2]}-${a[3]} ${a[4]}:${a[5]}` : start,
      title: get("SUMMARY") || "Untitled event",
      content: [get("SUMMARY"), get("DESCRIPTION")].filter(Boolean).join("\n"),
      category: get("CATEGORIES") || undefined,
      duration: hours > 0 ? String(hours) : undefined,
      durationUnit: "hours",
    };
  });
  const warnings = repeating ? [`${repeating} repeating event(s) were imported once only. Their repeats are not counted.`] : [];
  return { entries, warnings };
}

export function parseInput(name: string, text: string): ParsedInput {
  if (!text.trim()) throw new IngestError("This file is empty.");
  if (text.length > LIMITS.fileBytes) throw new IngestError("This file is over the 2 MB limit.");
  if (text.includes("\u0000")) throw new IngestError("This looks like a binary file. Use CSV, TXT, Markdown, JSON or ICS.");
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "ics") {
    const { entries, warnings } = parseIcs(text);
    if (!entries.length) throw new IngestError("No events were found in this calendar file.");
    return { kind: "entries", entries, mappingCertain: true, rejected: [], warnings };
  }
  if (ext === "csv" || ext === "json") {
    const table = ext === "csv" ? parseCsv(text) : parseJson(text);
    const mapping = suggestMapping(table.columns);
    const certain = Boolean((mapping.title || mapping.description) && mapping.date);
    return { kind: "table", table, mapping, mappingCertain: certain, rejected: table.rejected, warnings: [] };
  }
  if (!["txt", "md", "markdown"].includes(ext ?? "")) throw new IngestError("Unsupported file type. Use CSV, TXT, Markdown, JSON or ICS.");
  return { kind: "entries", entries: parseProse(text), mappingCertain: true, rejected: [], warnings: [] };
}

function tableEntries(table: Table, mapping: Mapping): Entry[] {
  const cell = (v: Record<string, string>, f: Field) => (mapping[f] ? (v[mapping[f]!] ?? "") : "");
  const durationUnit = /min/i.test(mapping.duration ?? "") ? "minutes" : "hours";
  return table.rows.map(({ row, values }) => {
    const title = cell(values, "title");
    const description = cell(values, "description");
    return {
      row,
      date: cell(values, "date"),
      endDate: cell(values, "endDate"),
      title: title || description.slice(0, 90),
      content: [title, description].filter(Boolean).join(" — "),
      category: cell(values, "category"),
      amount: cell(values, "amount"),
      duration: cell(values, "duration"),
      durationUnit,
    };
  });
}

export function parseNumber(text: string | undefined): number | null {
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text.trim());
  const clean = text.replace(/[^\d.-]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return negative ? -Math.abs(Number(clean)) : Number(clean);
}

export interface IngestOptions {
  name: string;
  type: RecordType;
  year: number;
  privacy: PrivacySetting;
  nextEvidence: number;
  demo?: boolean;
  mapping?: Mapping;
  dayFirst?: DayFirst;
  now?: string;
}

export interface IngestResult {
  source: SourceFile;
  records: EvidenceRecord[];
  nextEvidence: number;
}

/** Turns parsed input into normalised evidence. Anything unusable is reported, never dropped. */
export function ingest(parsed: ParsedInput, opts: IngestOptions): IngestResult {
  const entries = parsed.kind === "table" ? tableEntries(parsed.table!, opts.mapping ?? parsed.mapping ?? {}) : parsed.entries!;
  const dayFirst = opts.dayFirst && opts.dayFirst !== "unknown" ? opts.dayFirst : detectDayFirst(entries.map((e) => e.date));
  const rejected = [...parsed.rejected];
  const records: EvidenceRecord[] = [];
  const sourceId = `F${opts.nextEvidence}-${opts.name}`;
  let next = opts.nextEvidence;

  for (const e of entries) {
    if (!e.content.trim()) {
      rejected.push({ row: e.row, reason: "No title or description", raw: [e.date, e.amount, e.duration].filter(Boolean).join(", ") });
      continue;
    }
    const notes: string[] = [];
    let confidence: Confidence = "high";
    let status: EvidenceRecord["status"] = "ready";
    const parsedDate = e.date ? parseDate(e.date, dayFirst) : null;
    const end = e.endDate ? parseDate(e.endDate, dayFirst) : null;

    if (!e.date) {
      confidence = "medium";
      notes.push("No date in the source, so it is left out of monthly figures.");
    } else if (!parsedDate) {
      confidence = "low";
      status = "needs_review";
      notes.push(`The date "${e.date.slice(0, 40)}" could not be read.`);
    } else if (parsedDate.ambiguous) {
      confidence = "low";
      status = "needs_review";
      notes.push(`"${e.date}" could be day-first or month-first. Read as day-first.`);
    } else if (Number(parsedDate.iso.slice(0, 4)) !== opts.year) {
      status = "outside_year";
      notes.push(`Dated outside ${opts.year}.`);
    }

    const amount = parseNumber(e.amount);
    let duration = parseNumber(e.duration);
    for (const [label, raw, value] of [["amount", e.amount, amount], ["duration", e.duration, duration]] as const) {
      if (raw && value === null) {
        confidence = "low";
        status = "needs_review";
        notes.push(`The ${label} "${raw.slice(0, 40)}" is not a number.`);
      }
    }
    if (duration !== null) {
      if (e.durationUnit === "minutes") duration = Math.round((duration / 60) * 100) / 100;
      if (duration < 0 || duration > 400) {
        confidence = "low";
        status = "needs_review";
        notes.push("The duration is out of range.");
      }
    }
    if (e.content.length > LIMITS.contentChars) notes.push("Long entry: shortened when sent for analysis.");

    records.push({
      id: `E${next++}`,
      sourceId,
      sourceName: opts.name,
      type: opts.type,
      activity: classify(opts.type, e.title, e.category || null, parsedDate?.hour ?? null),
      date: parsedDate?.iso ?? null,
      endDate: end?.iso ?? null,
      title: e.title || e.content.slice(0, 90),
      content: e.content,
      category: e.category || null,
      amount,
      duration,
      privacy: opts.privacy,
      confidence,
      status,
      notes,
    });
  }

  if (!records.length && !rejected.length) throw new IngestError("No records were found in this input.");
  return {
    records,
    nextEvidence: next,
    source: {
      id: sourceId,
      name: opts.name,
      type: opts.type,
      demo: opts.demo ?? false,
      importedAt: opts.now ?? new Date().toISOString(),
      recordCount: records.length,
      rejected,
      warnings: parsed.warnings,
    },
  };
}

export const TEMPLATES: Partial<Record<RecordType, string>> = {
  calendar: "date,title,category,duration_hours\n2026-03-04,Weekly planning,Meeting,1.5\n",
  expense: "date,title,category,amount\n2026-03-05,Train pass,Travel,1200\n",
  activity: "date,title,category,duration_hours\n2026-03-06,Morning run,Exercise,0.75\n",
  project: "date,title,status,description\n2026-03-20,Billing redesign,Milestone,Released to all customers\n",
  goal: "title,description\nRun a half marathon,By November\n",
};

export function guessType(name: string): RecordType {
  const n = name.toLowerCase();
  if (/goal|resolution|intention|priorit/.test(n)) return "goal";
  if (/journal|diary/.test(n)) return "journal";
  if (/calendar|event|\.ics$/.test(n)) return "calendar";
  if (/expense|spend|transaction|bank|finance/.test(n)) return "expense";
  if (/activity|habit|workout|health|time/.test(n)) return "activity";
  if (/project|task|milestone|log/.test(n)) return "project";
  if (/retro/.test(n)) return "retrospective";
  return "note";
}
