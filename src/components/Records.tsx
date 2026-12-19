"use client";

import { useState } from "react";
import type { EvidenceRecord, PrivacySetting, RecordType } from "@/lib/domain/types";
import { MONTH_NAMES } from "@/lib/analytics/stats";
import type { DayFirst } from "@/lib/ingest/dates";
import { FIELDS, guessType, ingest, IngestError, LIMITS, parseInput, TEMPLATES, type Field, type Mapping, type ParsedInput } from "@/lib/ingest/ingest";
import { useYear } from "./Evidence";
import { fetchDemo } from "./Start";
import { useStore } from "./store";
import { download } from "./download";
import { formatDate, formatNumber, PRIVACY_LABEL } from "./ui";

const TYPE_LABEL: Record<RecordType, string> = {
  goal: "Goals", journal: "Journal", calendar: "Calendar", expense: "Expenses", activity: "Activity", project: "Project log", retrospective: "Retrospective", note: "Notes", correction: "Your context",
};
const IMPORTABLE = (Object.keys(TYPE_LABEL) as RecordType[]).filter((t) => t !== "correction");
const FIELD_LABEL: Record<Field, string> = { date: "Date", endDate: "End date", title: "Title", description: "Description", category: "Category", amount: "Amount", duration: "Duration" };

interface Draft {
  key: string;
  name: string;
  type: RecordType;
  privacy: PrivacySetting;
  parsed: ParsedInput | null;
  mapping: Mapping;
  dayFirst: DayFirst;
  error: string | null;
}

export function Records() {
  const { ws, dispatch } = useStore();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [paste, setPaste] = useState("");
  const [pasteType, setPasteType] = useState<RecordType>("journal");
  const [over, setOver] = useState(false);
  const [demoError, setDemoError] = useState(false);

  const draft = (name: string, text: string, type: RecordType): Draft => {
    const common = { key: crypto.randomUUID(), name, type, privacy: ws.defaultPrivacy, dayFirst: "unknown" as DayFirst };
    try {
      const parsed = parseInput(name, text);
      return { ...common, parsed, mapping: parsed.mapping ?? {}, error: null };
    } catch (e) {
      return { ...common, parsed: null, mapping: {}, error: e instanceof IngestError ? e.message : "This file could not be read." };
    }
  };
  const addFiles = async (files: Iterable<File>) => {
    const next = await Promise.all([...files].map(async (f) => (f.size > LIMITS.fileBytes ? { ...draft(f.name, "", "note"), error: "This file is over the 2 MB limit." } : draft(f.name, await f.text(), guessType(f.name)))));
    setDrafts((d) => [...d, ...next]);
  };
  const addPaste = () => {
    setDrafts((d) => [...d, draft(`Pasted ${TYPE_LABEL[pasteType].toLowerCase()} ${d.length + ws.sources.length + 1}.txt`, paste, pasteType)]);
    setPaste("");
  };
  const loadDemo = async () => {
    setDemoError(false);
    try {
      dispatch({ do: "import_many", ...(await fetchDemo(ws.nextEvidence)) });
    } catch {
      setDemoError(true);
    }
  };

  return (
    <div className="space-y-12">
      <section>
        <h2>Bring your records</h2>
        <p className="note mt-1">CSV, TXT, Markdown, JSON or a calendar (.ics) file, up to 2 MB each.</p>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <label
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles(e.dataTransfer.files); }}
            className={`flex min-h-52 flex-col items-center justify-center rounded border-2 border-dashed p-6 text-center focus-within:border-gold ${over ? "border-gold bg-slate" : "border-rule bg-vault"}`}
          >
            <span className="text-xl font-bold">Drop files here, or choose them</span>
            <span className="text-dusk">They are read in this browser</span>
            <input type="file" multiple accept=".csv,.txt,.md,.markdown,.json,.ics" className="sr-only" onChange={(e) => { void addFiles(e.target.files ?? []); e.target.value = ""; }} />
          </label>
          <div className="space-y-3">
            <label className="block font-bold">Or paste text
              <textarea className="field mt-1 font-normal" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={`${ws.year}-03-12\nWhat happened that day…`} />
            </label>
            <div className="flex gap-3">
              <select aria-label="Type of pasted text" className="field" value={pasteType} onChange={(e) => setPasteType(e.target.value as RecordType)}>
                {IMPORTABLE.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <button type="button" className="btn shrink-0" disabled={!paste.trim()} onClick={addPaste}>Preview text</button>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-dusk">CSV templates:</span>
          {Object.entries(TEMPLATES).map(([type, text]) => <button key={type} type="button" className="btn btn-small" onClick={() => download(`${type}-template.csv`, text)}>{TYPE_LABEL[type as RecordType]}</button>)}
          {!ws.sources.some((s) => s.demo) && ws.year === 2026 && <button type="button" className="btn btn-small" onClick={loadDemo}>Add demo data</button>}
        </div>
        {demoError && <p role="alert" className="mt-2 text-ember">The demo files could not be loaded. Try again.</p>}
        {drafts.map((d) => <DraftCard key={d.key} draft={d} change={(patch) => setDrafts((all) => all.map((x) => (x.key === d.key ? { ...x, ...patch } : x)))} close={() => setDrafts((all) => all.filter((x) => x.key !== d.key))} />)}
      </section>
      {ws.records.length > 0 && <><Coverage /><Sources /><RecordList /></>}
    </div>
  );
}

function DraftCard({ draft: d, change, close }: { draft: Draft; change: (patch: Partial<Draft>) => void; close: () => void }) {
  const { ws, dispatch } = useStore();
  const preview = d.parsed ? ingest(d.parsed, { name: d.name, type: d.type, year: ws.year, privacy: d.privacy, nextEvidence: ws.nextEvidence, mapping: d.mapping, dayFirst: d.dayFirst }) : null;
  const tooMany = preview !== null && ws.records.length + preview.records.length > LIMITS.records;
  const held = preview?.records.filter((r) => r.status === "needs_review").length ?? 0;
  const ambiguous = preview?.records.some((r) => r.notes.some((n) => n.includes("month-first")));
  return (
    <div className="mt-5 rounded border border-gold bg-vault p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="break-all">{d.name}</h3><button type="button" className="btn btn-small" onClick={close}>Discard</button></div>
      {d.error && <p role="alert" className="mt-2 text-ember">{d.error}</p>}
      {preview && d.parsed && (
        <>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="font-bold">What is this?<select className="field mt-1 font-normal" value={d.type} onChange={(e) => change({ type: e.target.value as RecordType })}>{IMPORTABLE.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
            <label className="font-bold">Privacy<select className="field mt-1 font-normal" value={d.privacy} onChange={(e) => change({ privacy: e.target.value as PrivacySetting })}>{(Object.keys(PRIVACY_LABEL) as PrivacySetting[]).map((p) => <option key={p} value={p}>{PRIVACY_LABEL[p]}</option>)}</select></label>
          </div>
          {d.parsed.table && (
            <details className="mt-4" open={!d.parsed.mappingCertain}>
              <summary>{d.parsed.mappingCertain ? "Columns matched" : "Check the columns: some were not recognised"}</summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {FIELDS.map((f) => (
                  <label key={f}>{FIELD_LABEL[f]}
                    <select className="field mt-1" value={d.mapping[f] ?? ""} onChange={(e) => change({ mapping: { ...d.mapping, [f]: e.target.value || undefined } })}>
                      <option value="">Not in this file</option>
                      {d.parsed!.table!.columns.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}
          {(ambiguous || d.dayFirst !== "unknown") && (
            <label className="mt-4 block font-bold">Date order in this file
              <select className="field mt-1 font-normal" value={String(d.dayFirst)} onChange={(e) => change({ dayFirst: e.target.value === "unknown" ? "unknown" : e.target.value === "true" })}>
                <option value="unknown">Not sure, hold for review</option><option value="true">Day first (25/12)</option><option value="false">Month first (12/25)</option>
              </select>
            </label>
          )}
          <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Preview of the first records">
            <table className="w-full min-w-[32rem] text-left">
              <thead className="text-dusk"><tr>{["Date", "Title", "Category", "Amount", "Hours"].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>{preview.records.slice(0, 4).map((r) => <tr key={r.id} className="border-t border-rule align-top"><td className="py-1 pr-3 whitespace-nowrap">{formatDate(r.date)}</td><td className="pr-3">{r.title}</td><td className="pr-3">{r.category}</td><td className="pr-3">{r.amount !== null && formatNumber(r.amount)}</td><td>{r.duration !== null && formatNumber(r.duration)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3">{preview.records.length} records ready to add{held ? `, ${held} held for your review` : ""}{preview.source.rejected.length ? `, ${preview.source.rejected.length} rows could not be used and will be listed` : ""}.</p>
          {tooMany && <p role="alert" className="text-ember">This would pass the limit of {formatNumber(LIMITS.records)} records.</p>}
          <button type="button" className="btn btn-main mt-3" disabled={tooMany || preview.records.length === 0} onClick={() => { dispatch({ do: "import", result: preview }); close(); }}>Add records</button>
        </>
      )}
    </div>
  );
}

function Coverage() {
  const { stats } = useYear();
  const max = Math.max(1, ...stats.months.map((m) => m.records));
  const empty = stats.months.filter((m) => !m.records).map((m) => MONTH_NAMES[m.month - 1]);
  return (
    <section>
      <h2>Coverage by month</h2>
      <p className="note mt-1">{empty.length ? `Nothing recorded for ${empty.join(", ")}. A gap means missing records, not an empty month.` : "Every month has at least one usable record."}{stats.undated > 0 && ` ${stats.undated} records have no date.`}</p>
      <ol className="mt-4 grid grid-cols-12 items-end gap-1 sm:gap-2">
        {stats.months.map((m) => (
          <li key={m.month} className="text-center">
            <span className="block">{m.records}</span>
            <span aria-hidden className="mt-1 block bg-lapis" style={{ height: `${(m.records / max) * 72 + 2}px` }} />
            <span className="text-dusk"><span aria-hidden>{MONTH_NAMES[m.month - 1].slice(0, 1)}<span className="hidden sm:inline">{MONTH_NAMES[m.month - 1].slice(1, 3)}</span></span><span className="sr-only">records in {MONTH_NAMES[m.month - 1]}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Sources() {
  const { ws, dispatch } = useStore();
  return (
    <section>
      <h2>Sources</h2>
      <ul className="mt-3">
        {ws.sources.map((s) => (
          <li key={s.id} className="border-t border-rule py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="font-bold break-all">{s.name}</span>
              {s.demo && <span className="rounded-sm bg-gold px-1.5 font-bold text-night">DEMO DATA</span>}
              <span className="text-dusk">{TYPE_LABEL[s.type]}, {s.recordCount} records</span>
              <span className="ml-auto flex gap-2">
                <select aria-label={`Privacy for every record in ${s.name}`} className="field min-h-9 w-auto py-1" value="" onChange={(e) => dispatch({ do: "set_privacy", ids: ws.records.filter((r) => r.sourceId === s.id).map((r) => r.id), privacy: e.target.value as PrivacySetting })}>
                  <option value="" disabled>Set privacy for all</option>
                  {(Object.keys(PRIVACY_LABEL) as PrivacySetting[]).map((p) => <option key={p} value={p}>{PRIVACY_LABEL[p]}</option>)}
                </select>
                <button type="button" className="btn btn-small" onClick={() => dispatch({ do: "remove_source", id: s.id })} aria-label={`Remove ${s.name}`}>Remove</button>
              </span>
            </div>
            {s.warnings.map((w) => <p key={w} className="mt-1 text-gold">{w}</p>)}
            {s.rejected.length > 0 && (
              <details className="mt-1"><summary className="text-ember">{s.rejected.length} rows could not be used</summary>
                <ul className="mt-1 pl-4 text-dusk">{s.rejected.slice(0, 100).map((r) => <li key={r.row}>Row {r.row}: {r.reason}. <span className="break-all">{r.raw}</span></li>)}</ul>
                {s.rejected.length > 100 && <button type="button" className="btn btn-small mt-2" onClick={() => download("unused-rows.txt", s.rejected.map((r) => `Row ${r.row}: ${r.reason}: ${r.raw}`).join("\n"))}>Download all {s.rejected.length}</button>}
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const PAGE = 40;

function RecordList() {
  const { ws } = useStore();
  const held = ws.records.filter((r) => r.status === "needs_review");
  const [type, setType] = useState<RecordType | "all">("all");
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(PAGE);
  const shown = ws.records.filter((r) => r.status !== "needs_review" && (type === "all" || r.type === type) && `${r.id} ${r.title} ${r.content}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <>
      {held.length > 0 && (
        <section>
          <h2>Waiting for your check</h2>
          <p className="note mt-1">These were hard to read, so they are not used as evidence until you confirm them.</p>
          <ul className="mt-3">{held.map((r) => <HeldRecord key={r.id} record={r} />)}</ul>
        </section>
      )}
      <section>
        <h2>All records</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <input className="field sm:max-w-xs" type="search" aria-label="Search records" placeholder="Search records" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select className="field sm:max-w-52" aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value as RecordType | "all")}>
            <option value="all">Every type</option>
            {(Object.keys(TYPE_LABEL) as RecordType[]).filter((t) => ws.records.some((r) => r.type === t)).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </div>
        <ul className="mt-3">{shown.slice(0, count).map((r) => <RecordRow key={r.id} record={r} />)}</ul>
        {shown.length === 0 && <p className="mt-3 text-dusk">No records match. Clear the search or choose another type.</p>}
        {shown.length > count && <button type="button" className="btn mt-4" onClick={() => setCount(count + PAGE)}>Show more ({shown.length - count} left)</button>}
      </section>
    </>
  );
}

function HeldRecord({ record: r }: { record: EvidenceRecord }) {
  const { ws, dispatch } = useStore();
  const [date, setDate] = useState(r.date ?? "");
  return (
    <li className="flex flex-wrap items-end gap-3 border-t border-rule py-3">
      <div className="min-w-60 flex-1"><p><span className="text-dusk">{r.id}</span> {r.title}</p><p className="text-gold">{r.notes.join(" ")}</p></div>
      <label className="text-dusk">Correct date<input type="date" className="field mt-1" min={`${ws.year}-01-01`} max={`${ws.year}-12-31`} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <button type="button" className="btn" onClick={() => dispatch({ do: "confirm_record", id: r.id, date: date || null })}>{date ? "Confirm" : "Use without a date"}</button>
    </li>
  );
}

function RecordRow({ record: r }: { record: EvidenceRecord }) {
  const { dispatch } = useStore();
  return (
    <li className={`grid gap-x-4 gap-y-1 border-t border-rule py-2.5 sm:grid-cols-[3.5rem_7.5rem_1fr_13rem] ${r.privacy === "EXCLUDED" ? "text-dusk" : ""}`}>
      <span className="text-dusk">{r.id}</span>
      <span className="text-dusk">{formatDate(r.date)}</span>
      <div>
        {r.content.length > 140 ? <details><summary>{r.title}</summary><p className="mt-1 whitespace-pre-wrap">{r.content}</p></details> : <p>{r.content}</p>}
        <p className="text-dusk">{[TYPE_LABEL[r.type], r.duration !== null && `${formatNumber(r.duration)} hours`, r.amount !== null && formatNumber(r.amount), r.status === "outside_year" && "outside this year, not analysed"].filter(Boolean).join(", ")}</p>
      </div>
      <select aria-label={`Privacy for ${r.id}`} className="field min-h-9 self-start py-1" value={r.privacy} onChange={(e) => dispatch({ do: "set_privacy", ids: [r.id], privacy: e.target.value as PrivacySetting })}>
        {(Object.keys(PRIVACY_LABEL) as PrivacySetting[]).map((p) => <option key={p} value={p}>{PRIVACY_LABEL[p]}</option>)}
      </select>
    </li>
  );
}
