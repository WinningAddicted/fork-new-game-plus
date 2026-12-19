"use client";

import { useState } from "react";
import type { AiOutcome, Outputs } from "@/lib/ai/contract";
import { buildCharacter } from "@/lib/analytics/character";
import { planRequest } from "@/lib/client/requests";
import { PLAN_SECTIONS, type PlanItem, type PlanSection, type StatKey } from "@/lib/domain/types";
import { Citations, useYear } from "./Evidence";
import { JudgeBadge, TraceButton } from "./Judge";
import { stageOf, type StageId } from "./run";
import { StageFoot, StageHead } from "./Stage";
import { useStore } from "./store";
import { BasisTag, Failure, formatDate, Progress } from "./ui";

const SECTION: Record<PlanSection, string> = {
  priority: "Priorities", continue: "Habits to continue", reduce: "Habits to reduce", skill: "Skills", goal: "Goals", risk: "Risks", milestone: "Monthly milestones", warning: "Early warning signs", success: "How you’ll know it worked", thirty_day: "First thirty days",
};
const BASIS: Record<PlanItem["basis"], string> = { evidence: "From your records", goal: "From your stated goal", assumption: "An assumption" };

export function NewGame({ go }: { go: (id: StageId) => void }) {
  const { ws, dispatch, ask, busy, status } = useStore();
  const { records } = useYear();
  const [failure, setFailure] = useState<AiOutcome | null>(null);
  const [priorities, setPriorities] = useState(ws.priorities.join("\n"));
  const [seen, setSeen] = useState(ws.priorities);
  if (seen !== ws.priorities) {
    // Keep the box in step when the Oracle or Undo changes priorities.
    setSeen(ws.priorities);
    setPriorities(ws.priorities.join("\n"));
  }
  const run = async () => {
    setFailure(null);
    const outcome = await ask(() => planRequest(ws), ws.plan !== null);
    if (outcome?.status === "delivered") {
      const { items, caveats } = outcome.result as Outputs["plan"];
      dispatch({ do: "set_plan", items, caveats, judge: outcome.judge });
    } else setFailure(outcome);
  };
  const plan = ws.plan;
  return (
    <>
      <StageHead stage={stageOf("newgame")} />
      <div className="space-y-14">
      <CharacterSheet />
      <Quests />
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2>The plan for {ws.year + 1}</h2><p className="note mt-1">Each item says whether it rests on your records, your goals or an assumption.</p></div>
          <div className="flex gap-2"><TraceButton task="plan" /><button type="button" className="btn btn-main" disabled={busy !== null || records.length < 5 || status?.aiConfigured === false} onClick={run}>{plan ? "Write it again" : "Write my plan"}</button></div>
        </div>
        <label className="measure mt-4 block font-bold">What matters most next year?
          <textarea className="field mt-1 font-normal" rows={3} value={priorities} onChange={(e) => setPriorities(e.target.value)} onBlur={() => { const next = priorities.split("\n").map((p) => p.trim().slice(0, 120)).filter(Boolean).slice(0, 5); if (next.join("\n") !== ws.priorities.join("\n")) dispatch({ do: "priorities", priorities: next }); }} placeholder="Optional. One per line, most important first" />
        </label>
        <div className="mt-4 space-y-3">
          {status?.aiConfigured === false && <p className="text-gold">AI is not set up on this server, so plans cannot be written yet.</p>}
          {records.length < 5 && <p className="text-gold">A plan needs at least 5 usable records. You have {records.length}.</p>}
          {busy?.task === "plan" && <Progress stage={busy.stage} />}
          <Failure outcome={failure} />
          {plan?.stale && <p className="text-gold">Your records or priorities changed after this plan was written. Write it again to bring it up to date.</p>}
          {plan && <JudgeBadge judge={plan.judge} edited={plan.items.some((i) => i.edited)} />}
        </div>
        {plan && PLAN_SECTIONS.map((s) => {
          const items = plan.items.filter((i) => i.section === s);
          return items.length > 0 && <section key={s} className="mt-8"><h3 className="text-gold">{SECTION[s]}</h3><ol className="mt-1">{items.map((i, n) => <PlanRow key={i.id} item={i} first={n === 0} last={n === items.length - 1} />)}</ol></section>;
        })}
        {plan && <ul className="measure mt-6 list-disc pl-5 text-dusk">{plan.caveats.map((c) => <li key={c}>{c}</li>)}</ul>}
      </section>
      </div>
      <StageFoot current="newgame" go={go} ready={plan !== null} hint={plan ? "Your plan is written. The last stage turns all of this into something you can share." : "Write the plan, or carry on and come back for it."} />
    </>
  );
}

/** Who the year made you, by the records. An unknown stat stays unknown. */
function CharacterSheet() {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const sheet = buildCharacter(records, stats, ws.selfReports);
  return (
    <section>
      <h2>Your character</h2>
      <p className="note mt-1">Built from the records, not from a quiz. A stat the records cannot support stays unknown, and you can rate those yourself.</p>
      <ul className="mt-4 grid gap-x-10 lg:grid-cols-2">
        {sheet.map((s) => {
          const sealed = ws.seals.includes(`stat:${s.key}`);
          return (
            <li key={s.key} className="border-t border-rule py-4">
              <div className="flex items-baseline justify-between gap-3"><h3>{s.name}</h3><span className={`tabular text-xl font-bold ${s.level === null ? "text-dusk" : "text-gold"}`}>{s.display}</span></div>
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

function PlanRow({ item: i, first, last }: { item: PlanItem; first: boolean; last: boolean }) {
  const { ws, dispatch } = useStore();
  const [draft, setDraft] = useState<{ title: string; detail: string } | null>(null);
  const hasQuest = ws.quests.some((q) => q.origin.id === i.id);
  if (draft) {
    return (
      <li className="border-t border-rule py-4">
        <form className="measure space-y-2" onSubmit={(e) => { e.preventDefault(); dispatch({ do: "plan_edit", id: i.id, title: draft.title.trim() || i.title, detail: draft.detail.trim() || i.detail }); setDraft(null); }}>
          <input className="field" aria-label="Title" maxLength={240} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <textarea className="field" aria-label="Detail" rows={3} maxLength={500} value={draft.detail} onChange={(e) => setDraft({ ...draft, detail: e.target.value })} />
          <div className="flex gap-2"><button className="btn btn-main btn-small">Save</button><button type="button" className="btn btn-small" onClick={() => setDraft(null)}>Cancel</button></div>
        </form>
      </li>
    );
  }
  return (
    <li className={`border-t border-rule py-4 ${i.state === "accepted" ? "border-l-4 border-l-moss pl-4" : ""}`}>
      <p className="text-xl font-bold">{i.title}{i.when && <span className="font-normal text-dusk"> ({i.when})</span>}</p>
      <p className="measure">{i.detail}</p>
      <p className="measure mt-1 text-dusk"><span className="text-lapis">{BASIS[i.basis]}:</span> {i.reason}{i.edited && " You edited this item."}</p>
      <div className="mt-2"><Citations ids={i.evidenceIds} limit={4} /></div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-small" aria-pressed={i.state === "accepted"} onClick={() => dispatch({ do: "plan_accept", id: i.id, accepted: i.state !== "accepted" })}>{i.state === "accepted" ? "Accepted" : "Accept"}</button>
        <button type="button" className="btn btn-small" onClick={() => dispatch({ do: "plan_remove", id: i.id })} aria-label={`Reject ${i.title}`}>Reject</button>
        <button type="button" className="btn btn-small" onClick={() => setDraft({ title: i.title, detail: i.detail })} aria-label={`Edit ${i.title}`}>Edit</button>
        {!first && <button type="button" className="btn btn-small" onClick={() => dispatch({ do: "plan_move", id: i.id, by: -1 })} aria-label={`Move ${i.title} up`}>Up</button>}
        {!last && <button type="button" className="btn btn-small" onClick={() => dispatch({ do: "plan_move", id: i.id, by: 1 })} aria-label={`Move ${i.title} down`}>Down</button>}
        {["priority", "goal", "skill", "thirty_day"].includes(i.section) && <button type="button" className="btn btn-small" disabled={hasQuest} onClick={() => dispatch({ do: "quest_from_plan", itemId: i.id })}>{hasQuest ? "In quest log" : "Make a quest"}</button>}
      </div>
    </li>
  );
}

function Quests() {
  const { ws, dispatch } = useStore();
  const done = ws.quests.filter((q) => q.done).length;
  return (
    <section>
      <h2>Quest log</h2>
      {!ws.quests.length ? <p className="note mt-1">No quests yet. Turn a finding from the Reckoning, or an item in the plan below, into one.</p> : (
        <>
          <p className="note mt-1">{done} of {ws.quests.length} complete</p>
          <div aria-hidden className="mt-2 h-3 bg-slate"><div className="h-full bg-moss transition-[width]" style={{ width: `${(done / ws.quests.length) * 100}%` }} /></div>
          <ul className="mt-4">
            {[...ws.quests].sort((a, b) => Number(a.done) - Number(b.done)).map((q) => (
              <li key={q.id} className="border-t border-rule py-4">
                <label className="flex items-start gap-3"><input type="checkbox" className="mt-1.5 shrink-0" checked={q.done} onChange={(e) => dispatch({ do: "quest_done", id: q.id, done: e.target.checked })} /><span className={`text-xl font-bold ${q.done ? "text-moss line-through" : ""}`}>{q.objective}</span></label>
                <dl className="measure mt-1 grid grid-cols-[max-content_1fr] gap-x-4 pl-7">
                  {([["First step", q.firstAction], ["Why", `${q.reason} (from the ${q.origin.kind === "insight" ? "insight" : "plan item"} “${q.origin.label}”)`], ["Priority", q.priority], ["Target", formatDate(q.targetDate)], ["Success", q.successIndicator]]).map(([k, v]) => <div key={k} className="contents"><dt className="text-dusk">{k}</dt><dd>{v}</dd></div>)}
                </dl>
                <div className="mt-2 flex flex-wrap gap-2 pl-7"><Citations ids={q.evidenceIds} limit={3} /><button type="button" className="btn btn-small" onClick={() => dispatch({ do: "quest_remove", id: q.id })} aria-label={`Remove quest ${q.objective}`}>Remove</button></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
