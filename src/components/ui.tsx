"use client";

import { useEffect, useId, useRef } from "react";
import type { Fact, PrivacySetting, StatBasis, Strength } from "@/lib/domain/types";
import type { AiOutcome, Stage } from "@/lib/ai/contract";

export const formatNumber = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });

export function formatFact(f: Pick<Fact, "value" | "unit">): string {
  if (f.unit === "percent") return `${formatNumber(f.value)}%`;
  if (f.unit === "currency") return formatNumber(f.value);
  return `${formatNumber(f.value)} ${f.value === 1 ? f.unit.replace(/s$/, "") : f.unit}`;
}

export const formatDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "No date";

export const PRIVACY_LABEL: Record<PrivacySetting, string> = { SHAREABLE: "Shareable", PRIVATE_ANALYSIS_ONLY: "Private analysis only", EXCLUDED: "Excluded" };

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`m-auto max-h-[88dvh] w-[calc(100%-2rem)] ${wide ? "max-w-4xl" : "max-w-xl"} overflow-y-auto rounded border border-rule bg-vault p-6 text-vellum`}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={heading}>{title}</h2>
        <button type="button" className="btn btn-small" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  );
}

const BASIS_COLOR: Record<StatBasis, string> = {
  OBSERVED: "border-lapis text-lapis", "SELF-REPORTED": "border-gold text-gold", INTERPRETED: "border-vellum text-vellum", SIMULATED: "border-moss text-moss", UNKNOWN: "border-rule text-dusk",
};
export const BasisTag = ({ basis }: { basis: StatBasis }) => <span className={`inline-block rounded-sm border px-1.5 text-sm font-medium ${BASIS_COLOR[basis]}`}>{basis}</span>;

const STRENGTH: Record<Strength, string> = { strong: "Strong evidence", moderate: "Moderate evidence", thin: "Thin evidence" };
export const StrengthTag = ({ strength }: { strength: Strength }) => (
  <span className="inline-flex items-center gap-1.5 text-base text-dusk">
    <span aria-hidden className="flex gap-0.5">
      {[1, 2, 3].map((n) => <span key={n} className={`h-3 w-1.5 ${n <= { thin: 1, moderate: 2, strong: 3 }[strength] ? "bg-lapis" : "bg-rule"}`} />)}
    </span>
    {STRENGTH[strength]}
  </span>
);

const STAGE: Record<Stage | "sending", string> = {
  sending: "Sending the selected records",
  generating: "The Generator is writing",
  validating: "Checking citations and numbers",
  judging: "The Judge is reviewing",
  repairing: "Sending it back for its one repair",
};
export const Progress = ({ stage }: { stage: Stage | "sending" }) => (
  <p role="status" className="flex items-center gap-3 text-gold">
    <span aria-hidden className="size-3 animate-pulse rotate-45 bg-gold" />
    {STAGE[stage]}…
  </p>
);

/** Says exactly why nothing was delivered. There is never a substitute answer. */
export function Failure({ outcome }: { outcome: AiOutcome | null }) {
  if (!outcome || outcome.status === "delivered") return null;
  return (
    <div role="alert" className="measure border-l-4 border-ember bg-vault px-4 py-3">
      <p className="font-bold">{outcome.status === "withheld" ? "Nothing was delivered" : "The AI is unavailable"}</p>
      <p>{outcome.reason}</p>
      {outcome.status === "withheld" && outcome.details.length > 0 && (
        <details className="mt-2">
          <summary>Why it was rejected</summary>
          <ul className="mt-1 list-disc pl-5 text-dusk">{outcome.details.map((d) => <li key={d}>{d}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
