"use client";

import { useState } from "react";
import { JUDGE_CHECKS, type JudgeCheck, type JudgeReport } from "@/lib/domain/types";
import type { Task } from "@/lib/ai/contract";
import { useStore } from "./store";
import { Dialog } from "./ui";

const CHECK_LABEL: Record<JudgeCheck, string> = {
  evidence_support: "Evidence supports the claims", citation_validity: "Citations are valid", numerical_consistency: "Numbers match", uncertainty_calibration: "Uncertainty is stated",
  privacy_compliance: "Privacy is respected", relevance: "It answers the request", internal_consistency: "It does not contradict itself", usefulness: "It is useful",
};

export function JudgeBadge({ judge, edited }: { judge: JudgeReport; edited?: boolean }) {
  const passed = JUDGE_CHECKS.filter((c) => judge.checks[c].pass).length;
  return (
    <details className="group">
      <summary className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-moss px-2.5 font-medium text-moss">
        Judge: {judge.verdict} — {passed}/{JUDGE_CHECKS.length} checks{judge.repaired ? ", after one repair" : ""}
      </summary>
      <div className="measure mt-2 border-l-2 border-moss pl-4">
        <ul className="space-y-1">
          {JUDGE_CHECKS.map((c) => (
            <li key={c}><span className={judge.checks[c].pass ? "text-moss" : "text-ember"}>{judge.checks[c].pass ? "Pass" : "Fail"}</span> {CHECK_LABEL[c]}. <span className="text-dusk">{judge.checks[c].note}</span></li>
          ))}
        </ul>
        {judge.reason && <p className="mt-2">{judge.reason}</p>}
        <p className="mt-2 text-dusk">{edited ? "You have edited this since the review. " : ""}A second Gemini model made this review. It is quality control, not proof.</p>
      </div>
    </details>
  );
}

/** Shows the literal prompt and responses from the most recent call of this kind. */
export function TraceButton({ task }: { task: Task }) {
  const { traces } = useStore();
  const [open, setOpen] = useState(false);
  const view = traces[task];
  if (!view || !view.trace.length) return null;
  return (
    <>
      <button type="button" className="btn btn-small" onClick={() => setOpen(true)}>See the AI call</button>
      {open && (
        <Dialog wide title="The AI call" onClose={() => setOpen(false)}>
          <p className="note mb-4">This is the real exchange with Gemini{view.cached ? ", reused because your input has not changed" : ""}. A response that failed verification is hidden. The failed checks are listed at the end and may quote a short excerpt.</p>
          <ol className="space-y-6">
            {view.trace.map((t, i) => {
              // A missing response means one of two different things: the call never came back at all
              // (the last entry, when the whole run ended "unavailable"), or it came back and was hidden
              // because the Judge did not pass it. Each needs its own words, not one blanket excuse.
              const isLast = i === view.trace.length - 1;
              const noReplyArrived = isLast && view.outcome.status === "unavailable";
              const missing = noReplyArrived ? `No response arrived. ${view.outcome.reason}` : "Hidden here because this response did not pass verification.";
              return (
              <li key={i}>
                <h3>{t.role === "generator" ? "Generator" : "Judge"}</h3>
                <p className="text-dusk">{t.model}, {(t.ms / 1000).toFixed(1)} seconds</p>
                {([["Instructions", t.system], ["Input sent", t.prompt], ["Response received", t.response ?? missing]] as const).map(([name, text]) => (
                  <details key={name} open={name === "Response received"} className="mt-2">
                    <summary>{name}</summary>
                    <pre tabIndex={0} className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-sm bg-night p-3 text-sm">{text}</pre>
                  </details>
                ))}
              </li>
              );
            })}
          </ol>
          <h3 className="mt-6">How it ended</h3>
          <p className="text-dusk">{view.outcome.status === "delivered" ? "Delivered" : view.outcome.status === "withheld" ? "Withheld" : "Unavailable"}</p>
          <p>{view.outcome.reason}</p>
          {view.outcome.details.length > 0 && <ul className="mt-1 list-disc pl-5 text-dusk">{view.outcome.details.map((d) => <li key={d}>{d}</li>)}</ul>}
        </Dialog>
      )}
    </>
  );
}
