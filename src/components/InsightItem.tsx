"use client";

import { useState } from "react";
import type { AiOutcome, Outputs } from "@/lib/ai/contract";
import { challengeRequest } from "@/lib/client/requests";
import { currentReading, reduce, type Action } from "@/lib/client/state";
import type { Claim, Insight, InsightCategory, Mirror } from "@/lib/domain/types";
import { Citations } from "./Evidence";
import { JudgeBadge, TraceButton } from "./Judge";
import { useStore } from "./store";
import { Failure, Progress, StrengthTag } from "./ui";

const CATEGORY: Record<InsightCategory, string> = { reconciliation: "Stories disagree", pattern: "Pattern", turning_point: "Turning point", blind_spot: "Blind spot", achievement: "Achievement", blocker: "Blocker" };
const MIRROR: Record<Mirror, string> = { intended: "Intended", recorded: "Recorded", remembered: "Remembered" };
const KIND: Record<Claim["kind"], string> = { observation: "Observed", interpretation: "Interpreted", unknown: "Unknown" };

export function Claims({ claims }: { claims: Claim[] }) {
  return (
    <ul className="space-y-3">
      {claims.map((c) => (
        <li key={c.text}><p><span className={c.kind === "observation" ? "text-lapis" : "text-gold"}>{KIND[c.kind]}:</span> {c.text}</p><div className="mt-1"><Citations ids={c.evidenceIds} /></div></li>
      ))}
    </ul>
  );
}

export function InsightItem({ insight: i }: { insight: Insight }) {
  const { ws, dispatch } = useStore();
  const reading = currentReading(i);
  const revision = i.revisions.at(-1);
  const hasQuest = ws.quests.some((q) => q.origin.id === i.id);
  const mirrors = (Object.keys(MIRROR) as Mirror[]).filter((m) => i.mirrors[m]);
  return (
    <li id={i.id} className="border-t border-rule">
      <details className="py-5">
        <summary className="list-none">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1"><span className="text-gold">{CATEGORY[i.category]}</span><StrengthTag strength={revision?.body.strength ?? i.strength} /><span className="text-dusk">{i.period}</span>{revision && <span className="text-moss">Revised with your context</span>}{i.sealed && <span className="text-dusk">Sealed from story</span>}</span>
          <span className="mt-1 block font-display text-2xl leading-tight">{reading.title}</span>
          <span className="measure mt-2 block">{reading.explanation}</span>
          <span className="mt-2 block text-lapis underline">Evidence, caveats and challenge</span>
        </summary>
        <div className="mt-5 space-y-6 border-l-2 border-rule pl-5">
          {mirrors.length > 0 && <dl className="grid gap-4 md:grid-cols-3">{mirrors.map((m) => <div key={m} className="border-t-2 border-lapis pt-2"><dt className="font-display text-xl">{MIRROR[m]}</dt><dd>{i.mirrors[m]}</dd></div>)}</dl>}
          {revision ? (
            <>
              <div><h4 className="font-bold">What changed</h4><p className="measure">{revision.body.whatChanged}</p></div>
              <Claims claims={revision.body.claims} />
              <Caveats items={revision.body.caveats} />
              <JudgeBadge judge={revision.judge} />
              <details><summary className="text-dusk">Original reading, kept unchanged</summary><div className="mt-3 space-y-3"><p className="font-display text-xl">{i.title}</p><p className="measure">{i.explanation}</p><Claims claims={i.claims} /></div></details>
            </>
          ) : <><Claims claims={i.claims} /><Caveats items={i.caveats} /></>}
          <p className="measure"><span className="font-bold">It could also be:</span> {i.alternativeExplanation}</p>
          <Challenge insight={i} />
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" disabled={hasQuest} onClick={() => dispatch({ do: "apply", action: { type: "generate_quest", insightId: i.id } })}>{hasQuest ? "In your quest log" : "Make this a quest"}</button>
            <button type="button" className="btn" onClick={() => dispatch({ do: "seal_insight", id: i.id, sealed: !i.sealed })}>{i.sealed ? "Allow in story" : "Seal from story"}</button>
          </div>
        </div>
      </details>
    </li>
  );
}

const Caveats = ({ items }: { items: string[] }) => <div><h4 className="font-bold">Caveats</h4><ul className="measure list-disc pl-5">{items.map((c) => <li key={c}>{c}</li>)}</ul></div>;

function Challenge({ insight }: { insight: Insight }) {
  const { ws, dispatch, ask, busy } = useStore();
  const [context, setContext] = useState("");
  const [failure, setFailure] = useState<AiOutcome | null>(null);
  const [active, setActive] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = context.trim();
    // Save the person's account first: it stays as evidence even if the AI call fails.
    const save: Action = { do: "add_correction", record: { content: text, insightId: insight.id } };
    const correctionId = `E${ws.nextEvidence}`;
    const next = reduce(ws, save);
    dispatch(save);
    setFailure(null);
    setActive(true);
    const outcome = await ask(() => challengeRequest(next, insight, text));
    setActive(false);
    if (outcome?.status === "delivered") {
      dispatch({ do: "add_revision", insightId: insight.id, context: text, correctionId, judge: outcome.judge, body: outcome.result as Outputs["challenge"] });
      setContext("");
    } else setFailure(outcome);
  };
  return (
    <form onSubmit={submit} className="measure space-y-3">
      <label className="block font-bold">Does this ring false?
        {insight.contextQuestion && <span className="block font-normal text-gold">{insight.contextQuestion}</span>}
        <textarea className="field mt-1 font-normal" rows={3} maxLength={1200} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Say what the records miss" />
      </label>
      <div className="flex flex-wrap gap-3"><button className="btn btn-main" disabled={!context.trim() || busy !== null}>Challenge this reading</button><TraceButton task="challenge" /></div>
      {active && busy?.task === "challenge" && <Progress stage={busy.stage} />}
      <Failure outcome={failure} />
      {failure && <p className="text-dusk">Your context was saved as evidence. The original reading is unchanged.</p>}
    </form>
  );
}
