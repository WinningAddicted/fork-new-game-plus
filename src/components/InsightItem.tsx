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

export const CATEGORY: Record<InsightCategory, string> = { reconciliation: "Stories disagree", pattern: "Pattern", turning_point: "Turning point", blind_spot: "Blind spot", achievement: "Achievement", blocker: "Blocker" };
const MIRROR: Record<Mirror, string> = { intended: "What you intended", recorded: "What you recorded", remembered: "What you remember" };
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

const Caveats = ({ items }: { items: string[] }) => (
  <div><h4 className="font-bold">Caveats</h4><ul className="measure list-disc pl-5">{items.map((c) => <li key={c}>{c}</li>)}</ul></div>
);

/** One finding, opened. The three mirrors lead, because the disagreement is the point. */
export function InsightCard({ insight: i }: { insight: Insight }) {
  const reading = currentReading(i);
  const revision = i.revisions.at(-1);
  const mirrors = (Object.keys(MIRROR) as Mirror[]).filter((m) => i.mirrors[m]);
  return (
    <div className="panel-result p-6">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="numeral">{CATEGORY[i.category].toUpperCase()}</span>
        <StrengthTag strength={revision?.body.strength ?? i.strength} />
        <span className="text-dusk">{i.period}</span>
        {revision && <span className="text-moss">Revised with your context</span>}
        {i.sealed && <span className="text-dusk">Sealed from story</span>}
      </p>
      <h2 className="mt-2">{reading.title}</h2>
      <p className="measure mt-3 text-lg">{reading.explanation}</p>

      {mirrors.length > 0 && (
        <dl className="mt-6 grid gap-4 md:grid-cols-3">
          {mirrors.map((m) => (
            <div key={m} className="border-t-2 border-lapis bg-night/40 p-3">
              <dt className="font-display text-xl">{MIRROR[m]}</dt>
              <dd className="mt-1">{i.mirrors[m]}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-6 space-y-6 border-l-2 border-rule pl-5">
        {revision ? (
          <>
            <div><h4 className="font-bold">What changed</h4><p className="measure">{revision.body.whatChanged}</p></div>
            <Claims claims={revision.body.claims} />
            <Caveats items={revision.body.caveats} />
            <JudgeBadge judge={revision.judge} />
            <details><summary className="text-dusk">Original reading, kept unchanged</summary><div className="mt-3 space-y-3"><p className="font-display text-xl">{i.title}</p><p className="measure">{i.explanation}</p><Claims claims={i.claims} /></div></details>
          </>
        ) : (
          <><Claims claims={i.claims} /><Caveats items={i.caveats} /></>
        )}
        <p className="measure"><span className="font-bold">It could also be:</span> {i.alternativeExplanation}</p>
      </div>
    </div>
  );
}

export function Challenge({ insight, onDone }: { insight: Insight; onDone?: () => void }) {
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
      onDone?.();
    } else setFailure(outcome);
  };
  return (
    <form onSubmit={submit} className="measure mt-4 space-y-3">
      <label className="block font-bold">What do the records miss?
        {insight.contextQuestion && <span className="block font-normal text-gold">{insight.contextQuestion}</span>}
        <textarea className="field mt-1 font-normal" rows={3} maxLength={1200} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Tell it what it could not see" />
      </label>
      <div className="flex flex-wrap gap-3">
        <button className="btn btn-main" disabled={!context.trim() || busy !== null}>Send my side of it</button>
        <TraceButton task="challenge" />
      </div>
      {active && busy?.task === "challenge" && <Progress stage={busy.stage} />}
      <Failure outcome={failure} />
      {failure && <p className="text-dusk">Your context was saved as evidence. The original reading is unchanged.</p>}
    </form>
  );
}
