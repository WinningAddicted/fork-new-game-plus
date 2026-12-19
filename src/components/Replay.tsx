"use client";

import { useState } from "react";
import type { AiOutcome, Outputs } from "@/lib/ai/contract";
import { buildCharacter } from "@/lib/analytics/character";
import { ACTIVITY_LABEL, findBosses, monthName, MONTH_NAMES, peakMonth } from "@/lib/analytics/stats";
import type { ActivityClass, StatKey } from "@/lib/domain/types";
import { insightsRequest } from "@/lib/client/requests";
import { monthOf } from "@/lib/ingest/dates";
import { retrieve } from "@/lib/retrieval/search";
import { Citations, useYear } from "./Evidence";
import { InsightItem } from "./InsightItem";
import { JudgeBadge, TraceButton } from "./Judge";
import { useStore } from "./store";
import { BasisTag, Failure, formatNumber, Progress } from "./ui";
import { YearMap } from "./YearMap";

export function Replay() {
  const { ws } = useStore();
  const [month, setMonth] = useState<number | null>(null);
  return (
    <div className="space-y-14">
      <section>
        <h2>The shape of {ws.year}</h2>
        <p className="note mt-1">The ridge rises with recorded work hours. Choose a month to look inside it.</p>
        <YearMap selected={month} select={setMonth} />
        {month !== null && <MonthDetail month={month} />}
      </section>
      <Memory />
      <Insights />
      <Character />
    </div>
  );
}

function MonthDetail({ month }: { month: number }) {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const m = stats.months[month - 1];
  const boss = findBosses(records, stats).find((b) => b.month === month);
  const ids = new Set(records.filter((r) => monthOf(r.date) === month).map((r) => r.id));
  const insights = ws.insights.filter((i) => i.evidenceIds.some((id) => ids.has(id)));
  const sealed = ws.seals.includes(`month:${month}`);
  const words = records.filter((r) => ids.has(r.id) && (r.type === "journal" || r.type === "retrospective" || r.type === "note"));
  const hours = (Object.entries(m.hours) as [ActivityClass, number][]).filter(([, h]) => h > 0);
  return (
    <div className="mt-4 border-t-4 border-gold bg-vault p-5" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3>{monthName(month)}</h3>
        <button type="button" className="btn btn-small" onClick={() => dispatch({ do: "apply", action: { type: sealed ? "unseal" : "seal", target: `month:${month}` } })}>{sealed ? "Allow in story" : "Keep out of story"}</button>
      </div>
      <p className="mt-1 text-dusk">{m.records ? `${m.records} records: ${Object.entries(m.byType).map(([t, n]) => `${n} ${t}`).join(", ")}.` : "No records this month. That means the year has a gap here, not that nothing happened."}</p>
      {boss && (
        <div className="mt-4 border-l-4 border-ember pl-4">
          <p className="font-bold text-ember">Boss month</p>
          <p>You wrote about this month being hard. It held {formatNumber(boss.workHours)} recorded work hours; your typical month holds {formatNumber(boss.typical)}.</p>
          <div className="mt-2"><Citations ids={boss.evidence.map((r) => r.id)} /></div>
        </div>
      )}
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div><h4 className="font-bold">Recorded hours</h4>{hours.length ? <ul>{hours.map(([k, h]) => <li key={k}>{ACTIVITY_LABEL[k]}: {formatNumber(h)}</li>)}</ul> : <p className="text-dusk">None recorded</p>}</div>
        <div><h4 className="font-bold">Milestones</h4>{m.milestones.length ? <Citations ids={m.milestones.map((r) => r.id)} /> : <p className="text-dusk">None logged</p>}</div>
        <div><h4 className="font-bold">In your words</h4>{words.length ? <Citations ids={words.map((r) => r.id)} /> : <p className="text-dusk">Nothing written</p>}</div>
        <div><h4 className="font-bold">Insights touching this month</h4>{insights.length ? <ul>{insights.map((i) => <li key={i.id}><a className="underline" href={`#${i.id}`}>{i.title}</a></li>)}</ul> : <p className="text-dusk">{ws.insights.length ? "None cite this month" : "Analyse the year to find some"}</p>}</div>
      </div>
    </div>
  );
}

function Insights() {
  const { ws, dispatch, ask, busy, status } = useStore();
  const { records } = useYear();
  const [failure, setFailure] = useState<AiOutcome | null>(null);
  const run = async (fresh: boolean) => {
    setFailure(null);
    const outcome = await ask(() => insightsRequest(ws), fresh);
    if (outcome?.status === "delivered") dispatch({ do: "set_insights", insights: (outcome.result as Outputs["insights"]).insights, judge: outcome.judge });
    else setFailure(outcome);
  };
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h2>Where the stories disagree</h2><p className="note mt-1">Gemini compares what you intended, recorded and remembered. A second model reviews the result before you see it.</p></div>
        <div className="flex gap-2">
          <TraceButton task="insights" />
          <button type="button" className="btn btn-main" disabled={busy !== null || records.length < 5 || status?.aiConfigured === false} onClick={() => run(ws.insights.length > 0)}>{ws.insights.length ? "Analyse again" : "Analyse the year"}</button>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {status?.aiConfigured === false && <p className="text-gold">AI is not set up on this server, so analysis is off. The map, memory check, simulation and records work without it.</p>}
        {records.length < 5 && <p className="text-gold">Analysis needs at least 5 usable records. You have {records.length}.</p>}
        {busy?.task === "insights" && <Progress stage={busy.stage} />}
        <Failure outcome={failure} />
        {ws.insightsNotice && <p className="text-gold">{ws.insightsNotice}</p>}
        {ws.insightsStale && <p className="text-gold">Your records have changed since this analysis. Analyse again to bring it up to date.</p>}
        {ws.insights[0] && <JudgeBadge judge={ws.insights[0].judge} />}
      </div>
      <ul className="mt-4">{ws.insights.map((i) => <InsightItem key={i.id} insight={i} />)}</ul>
    </section>
  );
}

const COMMITMENTS: ActivityClass[] = ["meeting", "late_work", "focus", "exercise", "learning", "personal"];

function Memory() {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const { memory } = ws;
  const set = (patch: Partial<typeof memory>) => dispatch({ do: "memory", patch });
  const hasHours = COMMITMENTS.some((c) => stats.hours[c] > 0);

  const monthSelect = (label: string, key: "demanding" | "spending" | "strongest") => (
    <label className="block font-bold">{label}
      <select className="field mt-1 font-normal" disabled={memory.revealed} value={memory[key] ?? ""} onChange={(e) => set({ [key]: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Choose a month</option>
        {MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
      </select>
    </label>
  );

  if (!records.length) return null;
  const name = (m: number | null) => (m ? monthName(m) : null);
  const commitment = COMMITMENTS.reduce<ActivityClass | null>((a, c) => (stats.hours[c] > (a ? stats.hours[a] : 0) ? c : a), null);
  const found = memory.achievement.trim() ? retrieve(memory.achievement, records.filter((r) => r.type !== "goal"), 3) : null;
  const results: { label: string; guess: string | null; actual: string | null; basis: string }[] = [
    { label: "Most demanding month", guess: name(memory.demanding), actual: name(peakMonth(stats, (m) => m.workHours)), basis: "most recorded work hours" },
    { label: "Biggest time commitment", guess: memory.commitment && ACTIVITY_LABEL[memory.commitment], actual: commitment && ACTIVITY_LABEL[commitment], basis: "most recorded hours" },
    ...(stats.hasSpend ? [{ label: "Highest-spending month", guess: name(memory.spending), actual: name(peakMonth(stats, (m) => m.spend)), basis: "recorded expenses" }] : []),
    { label: "Strongest month", guess: name(memory.strongest), actual: name(peakMonth(stats, (m) => m.milestones.length)), basis: "most logged milestones; the earliest month wins a tie" },
  ];
  const answered = memory.demanding !== null || memory.commitment !== null || memory.spending !== null || memory.strongest !== null || memory.achievement.trim() !== "";

  return (
    <section>
      <h2>What do you remember?</h2>
      <p className="note mt-1">Answer from memory, then compare with the records. A mismatch is not a mistake; it is something to look into.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {hasHours && monthSelect("Which month was most demanding?", "demanding")}
        {hasHours && (
          <label className="block font-bold">What took the most time?
            <select className="field mt-1 font-normal" disabled={memory.revealed} value={memory.commitment ?? ""} onChange={(e) => set({ commitment: (e.target.value || null) as ActivityClass | null })}>
              <option value="">Choose one</option>{COMMITMENTS.map((c) => <option key={c} value={c}>{ACTIVITY_LABEL[c]}</option>)}
            </select>
          </label>
        )}
        {stats.hasSpend && monthSelect("When did you spend the most?", "spending")}
        {monthSelect("When were you at your strongest?", "strongest")}
        <label className="block font-bold sm:col-span-2">What was your key achievement?<input className="field mt-1 font-normal" maxLength={200} disabled={memory.revealed} value={memory.achievement} onChange={(e) => set({ achievement: e.target.value })} /></label>
      </div>
      {!memory.revealed ? <button type="button" className="btn btn-main mt-4" disabled={!answered} onClick={() => set({ revealed: true })}>Compare with the records</button> : (
        <div className="mt-5" aria-live="polite">
          <dl>
            {results.map((r) => (
              <div key={r.label} className="grid gap-x-4 border-t border-rule py-2 sm:grid-cols-[13rem_1fr_1fr]">
                <dt className="font-bold">{r.label}</dt>
                <dd>You said: {r.guess ?? "no answer"}</dd>
                <dd className={r.guess && r.guess === r.actual ? "text-moss" : "text-gold"}>Records: {r.actual ?? "not enough data"} <span className="text-dusk">({r.basis})</span></dd>
              </div>
            ))}
            {found && (
              <div className="grid gap-x-4 border-t border-rule py-2 sm:grid-cols-[13rem_1fr]">
                <dt className="font-bold">Key achievement</dt>
                <dd>“{memory.achievement}” {found.matched ? <><span className="text-dusk">has these possible traces in your records:</span><div className="mt-1"><Citations ids={found.records.map((r) => r.id)} /></div></> : <span className="text-gold">does not appear in any record. Add it as context if it matters.</span>}</dd>
              </div>
            )}
          </dl>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => set({ revealed: false })}>Change my answers</button>
            {found && !found.matched && <button type="button" className="btn" onClick={() => dispatch({ do: "apply", action: { type: "add_context", text: `Key achievement I remember: ${memory.achievement}` } })}>Add this achievement as context</button>}
          </div>
        </div>
      )}
    </section>
  );
}

function Character() {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const sheet = buildCharacter(records, stats, ws.selfReports);
  return (
    <section>
      <h2>Character sheet</h2>
      <p className="note mt-1">A stat stays unknown when the records cannot support it. You can rate those yourself.</p>
      <ul className="mt-4 grid gap-x-10 lg:grid-cols-2">
        {sheet.map((s) => {
          const sealed = ws.seals.includes(`stat:${s.key}`);
          return (
            <li key={s.key} className="border-t border-rule py-4">
              <div className="flex items-baseline justify-between gap-3"><h3>{s.name}</h3><span className={`text-xl font-bold ${s.level === null ? "text-dusk" : "text-gold"}`}>{s.display}</span></div>
              <div aria-hidden className={`my-2 h-3 ${s.level === null ? "border border-dashed border-rule" : "bg-slate"}`}>{s.level !== null && <div className="h-full bg-gold" style={{ width: `${s.level}%` }} />}</div>
              <p><BasisTag basis={s.basis} /> {s.explanation}</p>
              {s.evidenceIds.length > 0 && <div className="mt-2"><Citations ids={s.evidenceIds} limit={3} /></div>}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {s.basis !== "OBSERVED" && <SelfRating stat={s.key} name={s.name} />}
                <button type="button" className="btn btn-small" aria-pressed={sealed} onClick={() => dispatch({ do: "apply", action: { type: sealed ? "unseal" : "seal", target: `stat:${s.key}` } })}>{sealed ? "Sealed from story" : "Seal from story"}</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SelfRating({ stat, name }: { stat: StatKey; name: string }) {
  const { ws, dispatch } = useStore();
  return (
    <select className="field min-h-9 w-auto py-1" aria-label={`Rate your ${name.toLowerCase()} from 0 to 10`} value={ws.selfReports[stat] ?? ""} onChange={(e) => dispatch({ do: "self_report", stat, value: e.target.value === "" ? null : Number(e.target.value) })}>
      <option value="">Rate it yourself</option>
      {Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{n} out of 10</option>)}
    </select>
  );
}
