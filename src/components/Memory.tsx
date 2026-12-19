"use client";

import { ACTIVITY_LABEL, monthName, MONTH_NAMES, peakMonth } from "@/lib/analytics/stats";
import type { ActivityClass } from "@/lib/domain/types";
import { retrieve } from "@/lib/retrieval/search";
import { Citations, useYear } from "./Evidence";
import { stageOf, type StageId } from "./run";
import { Choice, StageFoot, StageHead } from "./Stage";
import { useStore } from "./store";

const COMMITMENTS: ActivityClass[] = ["meeting", "late_work", "focus", "exercise", "learning", "personal"];

export function Memory({ go }: { go: (id: StageId) => void }) {
  const { ws, dispatch } = useStore();
  const { records, stats } = useYear();
  const { memory } = ws;
  const set = (patch: Partial<typeof memory>) => dispatch({ do: "memory", patch });
  const locked = memory.revealed;
  const hasHours = COMMITMENTS.some((c) => stats.hours[c] > 0);

  if (!records.length) {
    return (
      <>
        <StageHead stage={stageOf("guess")} />
        <p className="panel measure p-5">There is nothing to check your memory against yet. Add records first.</p>
        <StageFoot current="guess" go={go} />
      </>
    );
  }

  const topCommitment = COMMITMENTS.reduce<ActivityClass | null>((a, c) => (stats.hours[c] > (a ? stats.hours[a] : 0) ? c : a), null);
  const name = (m: number | null) => (m ? monthName(m) : null);

  const questions = [
    hasHours && { key: "demanding" as const, ask: "Which month asked the most of you?", kind: "month" as const, actual: peakMonth(stats, (m) => m.workHours), basis: "most recorded work hours" },
    hasHours && { key: "commitment" as const, ask: "What took the most of your time?", kind: "activity" as const, actual: topCommitment, basis: "most recorded hours" },
    stats.hasSpend && { key: "spending" as const, ask: "In which month did you spend the most?", kind: "month" as const, actual: peakMonth(stats, (m) => m.spend), basis: "recorded expenses" },
    { key: "strongest" as const, ask: "When were you at your strongest?", kind: "month" as const, actual: peakMonth(stats, (m) => m.milestones.length), basis: "most logged milestones; the earliest month wins a tie" },
  ].filter(Boolean) as { key: "demanding" | "commitment" | "spending" | "strongest"; ask: string; kind: "month" | "activity"; actual: number | ActivityClass | null; basis: string }[];

  const answeredCount = questions.filter((q) => memory[q.key] !== null).length;
  const right = questions.filter((q) => memory[q.key] !== null && memory[q.key] === q.actual).length;
  const found = memory.achievement.trim() ? retrieve(memory.achievement, records.filter((r) => r.type !== "goal"), 3) : null;
  const answered = answeredCount > 0 || memory.achievement.trim() !== "";

  return (
    <>
      <StageHead stage={stageOf("guess")} />
      <p className="note mb-6">No peeking at the records. A wrong guess is the interesting result, not a failure.</p>

      <div className="space-y-6">
        {questions.map((q) => {
          const picked = memory[q.key];
          const correct = picked !== null && picked === q.actual;
          return (
            <section key={q.key} className={locked ? (correct ? "panel border-l-4 border-l-moss p-5" : "panel border-l-4 border-l-gold p-5") : "panel p-5"}>
              <h3>{q.ask}</h3>
              {q.kind === "month" ? (
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {MONTH_NAMES.map((n, i) => (
                    <Choice key={n} label={n.slice(0, 3)} pressed={picked === i + 1} disabled={locked} onClick={() => set({ [q.key]: i + 1 })} />
                  ))}
                </div>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {COMMITMENTS.map((c) => (
                    <Choice key={c} label={ACTIVITY_LABEL[c]} pressed={picked === c} disabled={locked} onClick={() => set({ commitment: c })} />
                  ))}
                </div>
              )}
              {locked && (
                <p className="mt-3" aria-live="polite">
                  <span className={correct ? "font-bold text-moss" : "font-bold text-gold"}>{correct ? "You had it." : picked === null ? "You skipped this one." : "Not what the records say."}</span>{" "}
                  The records say <span className="font-bold">{q.kind === "month" ? (name(q.actual as number) ?? "not enough data") : q.actual ? ACTIVITY_LABEL[q.actual as ActivityClass] : "not enough data"}</span>
                  <span className="text-dusk"> ({q.basis}).</span>
                </p>
              )}
            </section>
          );
        })}

        <section className="panel p-5">
          <h3>What was your key achievement?</h3>
          <p className="note mt-1">This one is in your own words. The app searches your records for any trace of it.</p>
          <input className="field mt-3" maxLength={200} disabled={locked} value={memory.achievement} onChange={(e) => set({ achievement: e.target.value })} placeholder="The thing you are proudest of" />
          {locked && found && (
            <p className="mt-3">
              {found.matched ? (
                <><span className="font-bold text-moss">Your records remember it too.</span><span className="mt-1 block"><Citations ids={found.records.map((r) => r.id)} /></span></>
              ) : (
                <span className="font-bold text-gold">Nothing in your records mentions this. That is the most interesting answer on this page.</span>
              )}
            </p>
          )}
        </section>
      </div>

      {!locked ? (
        <button type="button" className="btn btn-main mt-8" disabled={!answered} onClick={() => set({ revealed: true })}>Check against the records</button>
      ) : (
        <div className="panel-result mt-8 p-6" aria-live="polite">
          <p className="numeral">YOUR SCORE</p>
          <p className="mt-1 font-display text-5xl text-gold">{right} of {questions.length}</p>
          <p className="measure mt-2">
            {right === questions.length
              ? "Your memory of the year matches what you wrote down. The disagreements will have to come from somewhere else."
              : `You and your records disagree on ${questions.length - right} of ${questions.length}. That gap is what the next stage is for.`}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => set({ revealed: false })}>Change my answers</button>
            {found && !found.matched && memory.achievement.trim() && (
              <button type="button" className="btn" onClick={() => dispatch({ do: "apply", action: { type: "add_context", text: `Key achievement I remember: ${memory.achievement}` } })}>
                Add this achievement to the record
              </button>
            )}
          </div>
        </div>
      )}

      <StageFoot current="guess" go={go} ready={locked} hint={locked ? undefined : "Answer what you can, then check. You can change your answers afterwards."} />
    </>
  );
}
