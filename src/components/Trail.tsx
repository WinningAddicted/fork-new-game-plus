"use client";

import { useState } from "react";
import { CONTROL_LABEL, DEFAULT_SIMULATION, findFork, simulate, type SimulationResult } from "@/lib/analytics/simulate";
import { ACTIVITY_LABEL, findBosses, median, MONTH_NAMES, monthName, type MonthStats } from "@/lib/analytics/stats";
import { consequenceOf, optionsFor, type TrailOption } from "@/lib/analytics/trail";
import type { ActivityClass, Control, SimulationInput, TrailPick } from "@/lib/domain/types";
import { monthOf } from "@/lib/ingest/dates";
import { Citations, useYear } from "./Evidence";
import type { StageId } from "./run";
import { Choice } from "./Stage";
import { Sparkle, Spirit, type SpiritMood } from "./Spirit";
import { useStore } from "./store";
import { BasisTag, formatNumber } from "./ui";

const END = 13;
const unit = (c: Control) => (c === "spending" ? "" : " h");
const signed = (n: number) => `${n > 0.05 ? "+" : n < -0.05 ? "−" : ""}${formatNumber(Math.abs(n) < 0.05 ? 0 : Math.abs(n))}`;

export function Trail({ go }: { go: (id: StageId) => void }) {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const picks = ws.simulation.picks ?? {};
  const optionCount = (m: number) => optionsFor(stats, m).length;
  /** The first stop that still wants a choice. Stops with nothing to choose never block the way. */
  const reach = (() => {
    for (let m = 1; m <= 12; m++) if (optionCount(m) > 1 && !picks[m]) return m;
    return END;
  })();
  const [viewing, setViewing] = useState(() => (ws.simulation.finished ? END : Math.min(reach, 12)));
  const [hops, setHops] = useState(0);

  if (!records.length) {
    return (
      <div className="panel measure p-5">
        <p>There are no records yet, so there is no year to walk. Open <span className="font-bold">Records</span> at the top to bring in a calendar, journal or activity export.</p>
      </div>
    );
  }

  const input = { ...DEFAULT_SIMULATION, ...ws.simulation, picks };
  const result = simulate(stats, input);
  const setPick = (month: number, o: TrailOption) => {
    dispatch({ do: "simulation", patch: { picks: { ...picks, [month]: { id: o.id, label: o.label, changes: o.changes } satisfies TrailPick }, finished: false } });
    setHops((n) => n + 1);
  };
  const move = (to: number) => {
    setViewing(to);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const finish = () => {
    dispatch({ do: "simulation", patch: { finished: true } });
    move(END);
  };
  const restart = () => {
    dispatch({ do: "simulation", patch: { picks: {}, finished: false } });
    setViewing(1);
    setHops(0);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  return (
    <>
      <Hud viewing={viewing} reach={reach} picks={picks} result={result} move={move} hops={hops} />
      {viewing === END ? (
        <JourneyEnd result={result} picks={picks} restart={restart} go={go} />
      ) : (
        <Stop key={viewing} month={viewing} input={input} picks={picks} setPick={setPick} move={move} finish={finish} />
      )}
    </>
  );
}

/** The year as a road: twelve stops, the ridge of recorded hours behind them, and your own line on top. */
function Hud({ viewing, reach, picks, result, move, hops }: { viewing: number; reach: number; picks: Record<number, TrailPick>; result: SimulationResult; move: (m: number) => void; hops: number }) {
  const W = 480;
  const H = 70;
  const max = Math.max(1, ...result.months.flatMap((m) => [m.baselineWork, m.projectedWork]));
  const x = (i: number) => (i + 0.5) * (W / 12);
  const line = (pick: (m: SimulationResult["months"][number]) => number) =>
    result.months.map((m, i) => `${i ? "L" : "M"}${x(i)} ${H - 8 - (pick(m) / max) * (H - 18)}`).join(" ");
  const moved = Object.values(picks).filter((p) => p.id !== "stay").length;
  const better = result.projectedWork < result.baselineWork;
  const mood: SpiritMood = hops === 0 ? "idle" : better ? "happy" : result.projectedWork > result.baselineWork ? "thinking" : "idle";
  return (
    <section aria-label="Your progress along the trail" className="panel mb-8 p-4">
      <div className="mb-2 flex items-center gap-3">
        <span key={hops} className={hops > 0 ? "spirit-hop" : ""}><Spirit mood={mood} size={40} bob={hops === 0} /></span>
        <p className="text-dusk">{hops === 0 ? "Choose at each stop and I’ll keep track of how the year bends." : better ? "Lighter so far. Keep going." : "Noted. Let’s see how the rest of the year goes."}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none" role="img" aria-label={`Recorded work hours by month, and the simulated line after your ${moved} changes. Recorded total ${formatNumber(result.baselineWork)} hours, simulated ${formatNumber(result.projectedWork)}.`}>
        {viewing <= 12 && <rect x={viewing * (W / 12) - W / 12} y={0} width={W / 12} height={H} fill="var(--color-gold)" opacity="0.16" />}
        <path d={line((m) => m.baselineWork)} fill="none" stroke="var(--color-lapis)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={line((m) => m.projectedWork)} fill="none" stroke="var(--color-moss)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="mt-1 grid grid-cols-12 gap-1">
        {MONTH_NAMES.map((n, i) => {
          const m = i + 1;
          const pick = picks[m];
          const here = viewing === m;
          const open = m <= reach;
          return (
            <li key={n}>
              <button
                type="button"
                disabled={!open}
                aria-current={here ? "step" : undefined}
                aria-label={`${n}${pick ? `, chose ${pick.label}` : ""}`}
                onClick={() => move(m)}
                className={`flex w-full flex-col items-center gap-1 border-b-4 py-1 text-sm ${here ? "border-gold font-bold text-gold" : open ? "border-transparent hover:bg-slate/60" : "border-transparent text-dusk/50"}`}
              >
                {n.slice(0, 3)}
                <span aria-hidden className={`size-2.5 rounded-full ${pick ? (pick.id === "stay" ? "bg-lapis" : "bg-moss") : "border border-dusk/60"}`} />
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-6 text-dusk">
        <span className="flex gap-4"><span><span aria-hidden className="mr-1.5 inline-block h-0.5 w-4 align-middle bg-lapis" />what you recorded</span><span><span aria-hidden className="mr-1.5 inline-block h-0.5 w-4 align-middle bg-moss" />your trail</span></span>
        <span className="tabular">{moved} {moved === 1 ? "change" : "changes"} so far</span>
      </p>
    </section>
  );
}

function headlineFor(m: MonthStats, opts: { boss: boolean; fork: boolean; typicalWork: number }): string {
  if (opts.boss) return "A month you wrote about as hard.";
  if (opts.fork) return "The fork in the road. Your meetings ran furthest above a normal month here.";
  if (!m.records) return "The trail goes quiet. Nothing is recorded this month.";
  if (m.milestones.length) return m.milestones.length === 1 ? "You logged a milestone." : `You logged ${m.milestones.length} milestones.`;
  if (opts.typicalWork > 0 && m.workHours > opts.typicalWork * 1.25) return "A heavy month, by the numbers.";
  return "A steady stretch.";
}

function Stop({ month, input, picks, setPick, move, finish }: { month: number; input: SimulationInput; picks: Record<number, TrailPick>; setPick: (m: number, o: TrailOption) => void; move: (m: number) => void; finish: () => void }) {
  const { records, stats } = useYear();
  const m = stats.months[month - 1];
  const options = optionsFor(stats, month);
  const chosen = picks[month];
  const fork = findFork(stats);
  const boss = findBosses(records, stats).some((b) => b.month === month);
  const typicalWork = median(stats.months.filter((x) => x.workHours > 0).map((x) => x.workHours));
  const here = records.filter((r) => monthOf(r.date) === month);
  const words = here.filter((r) => r.type === "journal" || r.type === "retrospective" || r.type === "note");
  const hours = (Object.entries(m.hours) as [ActivityClass, number][]).filter(([, h]) => h > 0);
  const hasChoice = options.length > 1;
  const canGo = !hasChoice || !!chosen;
  const last = month === 12;
  const result = simulate(stats, input);
  const effect = chosen ? consequenceOf(stats, input, month) : null;
  const delta = effect ? effect.projectedWork - effect.baselineWork : 0;

  return (
    <article className="stop-arrive">
      <header className="mb-6">
        <p className="numeral">STOP {month} OF 12</p>
        <h1 className="mt-1">{monthName(month)}</h1>
        <p className="measure mt-3 text-xl text-dusk">{headlineFor(m, { boss, fork: fork?.month === month, typicalWork })}</p>
      </header>

      <section className="panel p-5">
        <h2 className="text-2xl">What your records say</h2>
        {m.records ? (
          <>
            <p className="mt-2 text-dusk">{m.records} records. {formatNumber(m.workHours)} recorded work hours{typicalWork > 0 ? `, against ${formatNumber(typicalWork)} in a typical month` : ""}.</p>
            {hours.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-8 gap-y-1">
                {hours.map(([k, h]) => <li key={k}><span className="tabular text-2xl font-bold">{formatNumber(h)}</span> <span className="text-dusk">h {ACTIVITY_LABEL[k].toLowerCase()}</span></li>)}
              </ul>
            )}
            {m.milestones.length > 0 && <div className="mt-4"><h3 className="text-xl">Milestones</h3><div className="mt-1"><Citations ids={m.milestones.map((r) => r.id)} /></div></div>}
            {words.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xl">In your words</h3>
                <ul className="mt-1 space-y-2">
                  {words.slice(0, 3).map((r) => (
                    <li key={r.id} className="border-l-2 border-gold pl-3"><p className="measure">“{r.content.length > 260 ? `${r.content.slice(0, 260)}…` : r.content}”</p><div className="mt-1"><Citations ids={[r.id]} /></div></li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="mt-2 text-dusk">That is a gap in the records, not proof that nothing happened.</p>
        )}
      </section>

      {hasChoice ? (
        <section className="mt-8" aria-labelledby="choose">
          <h2 id="choose">What do you do?</h2>
          <p className="note mt-1">Pick one. It changes only this month, and you will see the result straight away.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {options.map((o) => <Choice key={o.id} label={o.label} detail={o.detail} pressed={chosen?.id === o.id} onClick={() => setPick(month, o)} />)}
          </div>
        </section>
      ) : (
        <p className="mt-8 text-dusk">There is nothing to change here. Walk on.</p>
      )}

      {effect && chosen && (
        <section key={chosen.id} className="panel-result relative mt-6 overflow-hidden p-5" aria-live="polite">
          {chosen.id !== "stay" && <Sparkle />}
          <p className="numeral">WHAT THAT DOES</p>
          {chosen.id === "stay" ? (
            <p className="mt-2 text-xl">You live {monthName(month)} as it happened: <span className="tabular font-bold">{formatNumber(effect.baselineWork)}</span> work hours.</p>
          ) : (
            <>
              <p className="mt-2 text-xl"><span className="font-bold">{chosen.label}.</span> Work hours this month go from <span className="tabular font-bold">{formatNumber(effect.baselineWork)}</span> to <span className="tabular font-bold text-moss">{formatNumber(effect.projectedWork)}</span> ({signed(delta)} h).</p>
              <ul className="mt-2 space-y-1">
                {effect.changedControls.map((c) => {
                  const mm = result.months[month - 1];
                  return <li key={c}><span className="text-dusk">{CONTROL_LABEL[c]}:</span> <span className="tabular">{formatNumber(mm.baseline[c])}{unit(c)} → <span className="font-bold text-moss">{formatNumber(mm.projected[c])}{unit(c)}</span></span></li>;
                })}
                {effect.focusGained > 0 && <li><span className="text-dusk">Moved into focused work:</span> <span className="tabular font-bold text-moss">+{formatNumber(effect.focusGained)} h</span></li>}
              </ul>
            </>
          )}
          <p className="mt-3 text-dusk"><BasisTag basis="SIMULATED" /> Year to date: <span className="tabular">{formatNumber(effect.ytdProjected)}</span> simulated hours against <span className="tabular">{formatNumber(effect.ytdBaseline)}</span> recorded. A simulation of your own numbers, not a prediction.</p>
        </section>
      )}

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
        {month > 1 ? <button type="button" className="btn" onClick={() => move(month - 1)}>Previous stop</button> : <span />}
        <div className="flex flex-wrap items-center gap-4">
          {hasChoice && !chosen && <span className="text-gold">Choose what you would do to move on.</span>}
          {last ? (
            <button type="button" className="btn btn-main" disabled={!canGo} onClick={finish}>Reach the end of the trail</button>
          ) : (
            <button type="button" className="btn btn-main" disabled={!canGo} onClick={() => move(month + 1)}>Continue to {monthName(month + 1)}</button>
          )}
        </div>
      </div>
    </article>
  );
}

function JourneyEnd({ result, picks, restart, go }: { result: SimulationResult; picks: Record<number, TrailPick>; restart: () => void; go: (id: StageId) => void }) {
  const { stats } = useYear();
  const recorded = simulate(stats, DEFAULT_SIMULATION);
  const changed = Object.entries(picks).filter(([, p]) => p.id !== "stay");
  const same = result.ending === recorded.ending;
  return (
    <article className="stop-arrive">
      <header className="relative mb-6 overflow-hidden">
        <Sparkle />
        <div className="spirit-pop"><Spirit mood="happy" size={72} /></div>
        <p className="numeral mt-3">THE END OF THE TRAIL</p>
        <h1 className="mt-1">{result.ending}</h1>
        <p className="measure mt-3 text-xl text-dusk">{changed.length ? "That is how your year would have ended with the choices you made." : "You stayed the course at every stop, so the year ends just as it was recorded."}</p>
      </header>

      <section className="panel-result p-6">
        <p className="measure"><BasisTag basis="SIMULATED" /> {result.endingRule}</p>
        <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-3">
          <div><dt className="text-dusk">As recorded</dt><dd className="font-display text-2xl">{recorded.ending}</dd><dd className="tabular text-dusk">{formatNumber(recorded.baselineWork)} work hours</dd></div>
          <div><dt className="text-dusk">Your trail</dt><dd className="font-display text-2xl text-gold">{result.ending}</dd><dd className="tabular text-dusk">{formatNumber(result.projectedWork)} work hours</dd></div>
          <div><dt className="text-dusk">Heavy months</dt><dd className="tabular text-2xl font-bold">{result.heavyMonths.baseline} → <span className={result.heavyMonths.projected < result.heavyMonths.baseline ? "text-moss" : result.heavyMonths.projected > result.heavyMonths.baseline ? "text-ember" : ""}>{result.heavyMonths.projected}</span></dd><dd className="text-dusk">above {formatNumber(result.heavyThreshold)} hours</dd></div>
        </dl>
        {!same && <p className="mt-4 text-moss">Your choices moved the ending from {recorded.ending} to {result.ending}.</p>}
      </section>

      {changed.length > 0 && (
        <section className="mt-8">
          <h2>What you changed</h2>
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {changed.map(([m, p]) => <li key={m} className="flex flex-wrap justify-between gap-x-4 py-2"><span className="font-bold">{monthName(Number(m))}</span><span>{p.label}</span></li>)}
          </ul>
        </section>
      )}

      <details className="panel mt-8 p-5">
        <summary className="font-bold">Month by month, and the assumptions</summary>
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Monthly work hours table">
          <table className="w-full min-w-[26rem]">
            <thead className="text-left text-dusk"><tr><th className="font-medium">Month</th><th className="text-right font-medium">Recorded</th><th className="text-right font-medium">Your trail</th><th className="text-right font-medium">Change</th></tr></thead>
            <tbody>
              {result.months.map((m) => {
                const d = m.projectedWork - m.baselineWork;
                return <tr key={m.month} className="border-t border-rule"><th scope="row" className="py-1.5 text-left font-normal">{MONTH_NAMES[m.month - 1]}</th><td className="tabular text-right">{formatNumber(m.baselineWork)}</td><td className="tabular text-right">{formatNumber(m.projectedWork)}</td><td className="tabular text-right">{signed(d)}</td></tr>;
              })}
              <tr className="border-t-2 border-gold font-bold"><th scope="row" className="py-2 text-left">Year</th><td className="tabular text-right">{formatNumber(result.baselineWork)}</td><td className="tabular text-right">{formatNumber(result.projectedWork)}</td><td className="tabular text-right">{signed(result.projectedWork - result.baselineWork)}</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="measure mt-4 list-disc pl-5 text-dusk">
          <li>Work hours are recorded meetings, late work and focused work. Unrecorded work is missing from both sides.</li>
          <li>Half of any hours you free are assumed to go into focused work. The rest are simply not worked.</li>
          <li>It cannot say how you would have felt, earned or performed.</li>
          <li>The ending is a label for these numbers, not a description of you.</li>
        </ul>
      </details>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
        <button type="button" className="btn" onClick={restart}>Walk the trail again</button>
        <button type="button" className="btn btn-main" onClick={() => go("reckoning")}>Continue to The Reckoning</button>
      </div>
    </article>
  );
}

