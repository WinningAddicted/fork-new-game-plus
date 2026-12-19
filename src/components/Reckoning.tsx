"use client";

import { useState } from "react";
import type { AiOutcome, Outputs } from "@/lib/ai/contract";
import { insightsRequest } from "@/lib/client/requests";
import { Challenge, InsightCard } from "./InsightItem";
import { JudgeBadge, TraceButton } from "./Judge";
import { stageOf, type StageId } from "./run";
import { StageFoot, StageHead } from "./Stage";
import { useStore } from "./store";
import { useYear } from "./Evidence";
import { Failure, Progress } from "./ui";

type Response = "true" | "wrong";

export function Reckoning({ go }: { go: (id: StageId) => void }) {
  const { ws, dispatch, ask, busy, status } = useStore();
  const { records } = useYear();
  const [failure, setFailure] = useState<AiOutcome | null>(null);
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Response>>({});

  const run = async (fresh: boolean) => {
    setFailure(null);
    const outcome = await ask(() => insightsRequest(ws), fresh);
    if (outcome?.status === "delivered") {
      dispatch({ do: "set_insights", insights: (outcome.result as Outputs["insights"]).insights, judge: outcome.judge });
      setAt(0);
      setAnswers({});
    } else setFailure(outcome);
  };

  const insights = ws.insights;
  const blocked = status?.aiConfigured === false || records.length < 5;

  if (!insights.length) {
    return (
      <>
        <StageHead stage={stageOf("reckoning")} />
        <div className="panel measure p-6">
          <p>Three versions of your year go to the AI at once: the goals you set, the records you kept and the words you wrote. It looks for places where they do not line up.</p>
          <ol className="mt-4 space-y-2 text-dusk">
            <li><span className="font-bold text-vellum">1.</span> A Generator writes the findings, citing your records by ID.</li>
            <li><span className="font-bold text-vellum">2.</span> Code checks every citation and number against your own data.</li>
            <li><span className="font-bold text-vellum">3.</span> A second, independent model judges the result and can send it back once.</li>
            <li><span className="font-bold text-vellum">4.</span> Anything that fails is withheld. You see why, never a stand-in answer.</li>
          </ol>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-main" disabled={busy !== null || blocked} onClick={() => run(false)}>Begin the Reckoning</button>
            <TraceButton task="insights" />
          </div>
          <div className="mt-4 space-y-2">
            {status?.aiConfigured === false && <p className="text-gold">No Gemini key is set on this server, so this stage cannot run. Everything else still works.</p>}
            {records.length < 5 && <p className="text-gold">This needs at least 5 usable records. You have {records.length}.</p>}
            {busy?.task === "insights" && <Progress stage={busy.stage} />}
            <Failure outcome={failure} />
            {ws.insightsNotice && <p className="text-gold">{ws.insightsNotice}</p>}
          </div>
        </div>
        <StageFoot current="reckoning" go={go} ready={false} hint="You can walk on without this, but the plan and the story are much thinner without it." />
      </>
    );
  }

  const i = insights[Math.min(at, insights.length - 1)];
  const answered = answers[i.id];
  const hasQuest = ws.quests.some((q) => q.origin.id === i.id);
  const seen = Object.keys(answers).length;

  return (
    <>
      <StageHead stage={stageOf("reckoning")} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="numeral">FINDING {at + 1} OF {insights.length}</p>
        <div className="flex items-center gap-2">
          <TraceButton task="insights" />
          <button type="button" className="btn btn-small" disabled={busy !== null || blocked} onClick={() => run(true)}>Run it again</button>
        </div>
      </div>

      <ol className="mb-5 flex flex-wrap gap-1.5" aria-label="Findings">
        {insights.map((x, n) => (
          <li key={x.id}>
            <button
              type="button"
              aria-label={`Finding ${n + 1}${answers[x.id] ? ", answered" : ""}`}
              aria-current={n === at ? "true" : undefined}
              onClick={() => setAt(n)}
              className={`h-2.5 w-10 ${n === at ? "bg-gold" : answers[x.id] ? "bg-lapis" : "bg-rule hover:bg-dusk"}`}
            />
          </li>
        ))}
      </ol>

      {ws.insightsStale && <p className="mb-4 text-gold">Your records changed after this ran. Run it again to bring the findings up to date.</p>}
      {insights[0] && <div className="mb-4"><JudgeBadge judge={insights[0].judge} /></div>}

      <InsightCard insight={i} />

      <div className="panel mt-4 p-5">
        <h3>Your answer</h3>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={`btn ${answered === "true" ? "btn-main" : ""}`} onClick={() => setAnswers((a) => ({ ...a, [i.id]: "true" }))}>This rings true</button>
          <button type="button" className={`btn ${answered === "wrong" ? "btn-main" : ""}`} onClick={() => setAnswers((a) => ({ ...a, [i.id]: "wrong" }))}>The records missed something</button>
          <button type="button" className="btn" disabled={hasQuest} onClick={() => dispatch({ do: "apply", action: { type: "generate_quest", insightId: i.id } })}>{hasQuest ? "In your quest log" : "Make this a quest"}</button>
          <button type="button" className="btn" onClick={() => dispatch({ do: "seal_insight", id: i.id, sealed: !i.sealed })}>{i.sealed ? "Allow in story" : "Keep out of story"}</button>
        </div>
        {answered === "wrong" && <Challenge insight={i} />}
        {answered === "true" && <p className="mt-3 text-moss">Noted. Nothing is sent for this; it just marks where you agreed.</p>}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn" disabled={at === 0} onClick={() => setAt((n) => n - 1)}>Previous finding</button>
        <span className="text-dusk">{seen} of {insights.length} answered</span>
        <button type="button" className="btn btn-main" disabled={at >= insights.length - 1} onClick={() => setAt((n) => n + 1)}>Next finding</button>
      </div>

      <StageFoot
        current="reckoning"
        go={go}
        ready={seen >= insights.length}
        hint={seen >= insights.length ? "You have answered every finding." : `${insights.length - seen} findings still want an answer, though you can move on.`}
      />
    </>
  );
}
