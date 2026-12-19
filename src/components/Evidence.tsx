"use client";

import { useMemo, useState } from "react";
import type { Fact } from "@/lib/domain/types";
import { buildFacts, computeStats } from "@/lib/analytics/stats";
import { mirrorOf } from "@/lib/ingest/classify";
import { analysable } from "@/lib/privacy/filter";
import { useStore } from "./store";
import { Dialog, formatDate, formatFact, formatNumber, PRIVACY_LABEL } from "./ui";

export function useYear() {
  const { ws } = useStore();
  return useMemo(() => {
    const records = analysable(ws.records);
    const stats = computeStats(records);
    return { records, stats, facts: buildFacts(stats) };
  }, [ws.records]);
}

/** Citation buttons. Each opens the untouched source record, or the calculation behind a number. */
export function Citations({ ids, limit = 8 }: { ids: string[]; limit?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { ws } = useStore();
  const { facts } = useYear();
  const unique = [...new Set(ids)];
  if (!unique.length) return null;
  const shown = all ? unique : unique.slice(0, limit);
  const factOf = (id: string) => facts.find((f) => f.id === id);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((id) => {
        const record = ws.records.find((r) => r.id === id);
        const fact = factOf(id);
        return (
          <button key={id} type="button" onClick={() => setOpen(id)} className="min-h-8 max-w-60 truncate rounded-sm bg-slate px-2 text-left text-base text-lapis hover:bg-rule"
            aria-label={`Open evidence ${id}: ${record?.title ?? fact?.label ?? "unavailable"}`}>
            {fact ? fact.label : `${id} ${record?.title ?? ""}`}
          </button>
        );
      })}
      {unique.length > limit && !all && <button type="button" className="btn btn-small" onClick={() => setAll(true)}>Show {unique.length - limit} more</button>}
      {open && <EvidenceDialog id={open} fact={factOf(open)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function EvidenceDialog({ id, fact, onClose }: { id: string; fact?: Fact; onClose: () => void }) {
  const { ws, dispatch } = useStore();
  const r = ws.records.find((x) => x.id === id);
  if (fact) {
    return (
      <Dialog title={fact.label} onClose={onClose}>
        <p className="font-display text-4xl text-gold">{formatFact(fact)}</p>
        <p className="note mt-2">Calculated by code from your usable records, not by AI. Reference {fact.id}.</p>
      </Dialog>
    );
  }
  if (!r) return <Dialog title={id} onClose={onClose}><p>This reference came from an earlier version of your records and is no longer available. Analyse the year again to refresh it.</p></Dialog>;
  const rows: [string, string][] = [
    ["Date", r.endDate ? `${formatDate(r.date)} to ${formatDate(r.endDate)}` : formatDate(r.date)],
    ["Source", r.sourceName],
    ["Mirror", { intended: "Intended", recorded: "Recorded", remembered: "Remembered" }[mirrorOf(r)]],
    ...(r.duration !== null ? [["Duration", `${formatNumber(r.duration)} hours`] as [string, string]] : []),
    ...(r.amount !== null ? [["Amount", formatNumber(r.amount)] as [string, string]] : []),
    ["Reading confidence", r.confidence],
    ["Privacy", PRIVACY_LABEL[r.privacy]],
  ];
  return (
    <Dialog title={`Evidence ${r.id}`} onClose={onClose}>
      <blockquote className="whitespace-pre-wrap border-l-4 border-gold pl-4 text-lg">{r.content}</blockquote>
      <dl className="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-dusk">{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {r.privacy !== "EXCLUDED" && (
        <button type="button" className="btn mt-5" onClick={() => { dispatch({ do: "apply", action: { type: "exclude_record", recordId: r.id } }); onClose(); }}>Exclude this record</button>
      )}
    </Dialog>
  );
}
