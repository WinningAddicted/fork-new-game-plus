"use client";

import { CHANGE_RANGE, CONTROL_LABEL, DEFAULT_SIMULATION, findFork, simulate } from "@/lib/analytics/simulate";
import { MONTH_NAMES, monthName } from "@/lib/analytics/stats";
import { CONTROLS, type Control } from "@/lib/domain/types";
import { monthOf } from "@/lib/ingest/dates";
import { Citations, useYear } from "./Evidence";
import { useStore } from "./store";
import { BasisTag, formatNumber } from "./ui";

const unit = (c: Control) => (c === "spending" ? "" : " h");

export function Fork() {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const input = ws.simulation;
  const result = simulate(stats, input);
  const fork = findFork(stats);
  const missing = CONTROLS.filter((c) => !result.available.includes(c));
  const peak = Math.max(1, ...result.months.flatMap((m) => [m.baselineWork, m.projectedWork]));
  const changed = input.branch !== "recorded" || CONTROLS.some((c) => input.changes[c] !== 0);

  if (!result.available.length) return <section><h2>Nothing to simulate yet</h2><p className="note mt-2">The simulation needs records with hours or amounts. Add a calendar, activity log or expense file under Records.</p></section>;
  return (
    <div className="space-y-12">
      <p className="font-bold text-moss">SIMULATED — NOT A PREDICTION. <span className="font-normal text-vellum">Arithmetic on your own records, using the assumptions shown below. No AI is involved.</span></p>

      {fork && (
        <section>
          <h2>The fork in {monthName(fork.month)}</h2>
          <div className="mt-4 grid gap-px overflow-hidden rounded border border-rule bg-rule md:grid-cols-2">
            {([["recorded", "What you recorded", fork.actual, "Meetings ran at their highest of the year."], ["alternative", "The other road", fork.typical, "Meetings held to your typical (median) month."]] as const).map(([branch, title, hours, text]) => (
              <button key={branch} type="button" aria-pressed={input.branch === branch} onClick={() => dispatch({ do: "simulation", patch: { branch } })} className={`p-5 text-left ${input.branch === branch ? "bg-slate" : "bg-vault hover:bg-slate/60"}`}>
                <span className={`font-display text-2xl ${input.branch === branch ? "text-gold" : ""}`}>{title}</span>
                <span className="mt-1 block text-3xl font-bold">{formatNumber(hours)} hours</span>
                <span className="text-dusk">{text}{input.branch === branch ? " Showing now." : ""}</span>
              </button>
            ))}
          </div>
          <div className="mt-3"><Citations ids={records.filter((r) => r.activity === "meeting" && monthOf(r.date) === fork.month).map((r) => r.id)} /></div>
        </section>
      )}

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3"><h2>Respec the year</h2><button type="button" className="btn btn-small" disabled={!changed} onClick={() => dispatch({ do: "simulation", patch: DEFAULT_SIMULATION })}>Reset to the record</button></div>
        <div className="mt-4 grid gap-x-10 gap-y-5 md:grid-cols-2">
          {result.available.map((c) => (
            <label key={c} className="block">
              <span className="flex justify-between"><span className="font-bold">{CONTROL_LABEL[c]}</span><span>{input.changes[c] > 0 ? "+" : ""}{input.changes[c]}%</span></span>
              <input type="range" min={CHANGE_RANGE.min} max={CHANGE_RANGE.max} step={5} value={input.changes[c]} aria-valuetext={`${input.changes[c]} percent`} onChange={(e) => dispatch({ do: "simulation", patch: { changes: { ...input.changes, [c]: Number(e.target.value) } } })} />
              <span className="text-dusk">{formatNumber(result.totals[c].baseline)}{unit(c)} recorded, {formatNumber(result.totals[c].projected)}{unit(c)} simulated</span>
            </label>
          ))}
          <label className="block">
            <span className="flex justify-between"><span className="font-bold">Freed hours moved into focused work</span><span>{input.reinvest}%</span></span>
            <input type="range" min={0} max={100} step={10} value={input.reinvest} aria-valuetext={`${input.reinvest} percent`} onChange={(e) => dispatch({ do: "simulation", patch: { reinvest: Number(e.target.value) } })} />
            <span className="text-dusk">An assumption you control, not something your records show</span>
          </label>
        </div>
        {missing.length > 0 && <p className="mt-4 text-dusk">No records for {missing.map((c) => CONTROL_LABEL[c].toLowerCase()).join(", ")}, so {missing.length === 1 ? "it" : "they"} cannot be simulated.</p>}
      </section>

      <section>
        <h2>Work hours, month by month</h2>
        <p className="mt-1 flex gap-5 text-dusk"><span><span aria-hidden className="mr-1.5 inline-block size-3 bg-lapis" />recorded</span><span><span aria-hidden className="mr-1.5 inline-block size-3 bg-moss" />simulated</span></p>
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Monthly work hours table">
          <table className="w-full min-w-[34rem]">
            <thead className="text-left text-dusk"><tr><th className="font-medium">Month</th><th className="w-1/2"><span className="sr-only">Chart</span></th><th className="text-right font-medium">Recorded</th><th className="text-right font-medium">Simulated</th><th className="text-right font-medium">Change</th></tr></thead>
            <tbody>
              {result.months.map((m) => {
                const diff = m.projectedWork - m.baselineWork;
                return (
                  <tr key={m.month} className="border-t border-rule">
                    <th scope="row" className="py-1.5 text-left font-normal">{MONTH_NAMES[m.month - 1]}</th>
                    <td aria-hidden><div className="h-2 bg-lapis" style={{ width: `${(m.baselineWork / peak) * 100}%` }} /><div className="mt-0.5 h-2 bg-moss" style={{ width: `${(m.projectedWork / peak) * 100}%` }} /></td>
                    <td className="text-right tabular-nums">{formatNumber(m.baselineWork)}</td><td className="text-right tabular-nums">{formatNumber(m.projectedWork)}</td><td className="text-right tabular-nums">{diff > 0.05 ? "+" : ""}{formatNumber(Math.abs(diff) < 0.05 ? 0 : diff)}</td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-gold font-bold"><th scope="row" className="py-2 text-left">Year</th><td /><td className="text-right tabular-nums">{formatNumber(result.baselineWork)}</td><td className="text-right tabular-nums">{formatNumber(result.projectedWork)}</td><td className="text-right tabular-nums">{result.projectedWork > result.baselineWork ? "+" : ""}{formatNumber(result.projectedWork - result.baselineWork)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-t-4 border-gold bg-vault p-6">
        <p className="text-dusk">{changed ? "This version of the year ends as" : "The year as recorded ends as"}</p>
        <p className="font-display text-4xl text-gold">{result.ending}</p>
        <p className="measure mt-2"><BasisTag basis="SIMULATED" /> {result.endingRule}</p>
        <p className="mt-2">{formatNumber(result.focusGained)} hours move into focused work. Heavy months go from {result.heavyMonths.baseline} to {result.heavyMonths.projected}, where heavy means over {formatNumber(result.heavyThreshold)} hours.</p>
        <details className="mt-3"><summary>Assumptions and limits</summary>
          <ul className="measure mt-1 list-disc pl-5 text-dusk">
            <li>Work hours are recorded meetings, late work and focused work. Unrecorded work is missing from both sides.</li>
            <li>Each change applies evenly to every month. Real months would not move together.</li>
            <li>It cannot say how you would have felt, earned or performed.</li>
            <li>The ending is a label for these numbers, not a description of you.</li>
          </ul>
        </details>
      </section>
    </div>
  );
}
