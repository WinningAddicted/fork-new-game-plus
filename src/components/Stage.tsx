"use client";

import { STAGES, type StageId, type StageMeta } from "./run";

/** The path, drawn as nodes on a line. Travelled nodes are filled; the line fills behind you. */
export function Rail({ current, done, go }: { current: StageId; done: Set<StageId>; go: (id: StageId) => void }) {
  const at = STAGES.findIndex((s) => s.id === current);
  return (
    <nav aria-label="Stages of the run" className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:px-0">
      <ol className="flex min-w-max items-start gap-0 lg:min-w-0">
        {STAGES.map((s, i) => {
          const isDone = done.has(s.id);
          const isHere = s.id === current;
          const passed = i < at;
          return (
            <li key={s.id} className="flex shrink-0 items-start lg:flex-1">
              {i > 0 && <span aria-hidden className={`mt-5 h-0.5 w-6 lg:w-full ${passed || isDone ? "bg-gold" : "bg-rule"}`} />}
              <button
                type="button"
                onClick={() => go(s.id)}
                aria-current={isHere ? "step" : undefined}
                className="group flex w-20 flex-col items-center gap-1 pb-1 lg:w-auto"
              >
                <span
                  aria-hidden
                  className={`flex size-10 rotate-45 items-center justify-center border-2 ${
                    isHere ? "border-gold bg-gold text-night" : isDone ? "border-gold bg-vault text-gold" : "border-rule bg-vault text-dusk group-hover:border-dusk"
                  }`}
                >
                  <span className="-rotate-45 font-display text-base leading-none">{s.numeral}</span>
                </span>
                <span className={`text-center text-sm leading-tight ${isHere ? "font-bold text-gold" : isDone ? "text-vellum" : "text-dusk"}`}>
                  {s.short}
                  <span className="sr-only">{isDone ? ", done" : isHere ? ", current stage" : ", not started"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function StageHead({ stage, children }: { stage: StageMeta; children?: React.ReactNode }) {
  return (
    <header className="mb-8">
      <p className="numeral">STAGE {stage.numeral}</p>
      <h1 className="mt-1">{stage.name}</h1>
      <p className="measure mt-3 text-xl text-dusk">{stage.tagline}</p>
      {children}
    </header>
  );
}

/**
 * The one way forward. Every stage ends here, so the player is never left
 * wondering what this screen wanted from them.
 */
export function StageFoot({ current, go, hint, ready = true }: { current: StageId; go: (id: StageId) => void; hint?: string; ready?: boolean }) {
  const at = STAGES.findIndex((s) => s.id === current);
  const prev = STAGES[at - 1];
  const next = STAGES[at + 1];
  return (
    <div className="mt-14 border-t border-rule pt-5">
      {hint && <p className={`mb-3 ${ready ? "text-dusk" : "text-gold"}`}>{hint}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {prev ? <button type="button" className="btn" onClick={() => go(prev.id)}>Back to {prev.name}</button> : <span />}
        {next && <button type="button" className="btn btn-main" onClick={() => go(next.id)}>Continue to {next.name}</button>}
      </div>
    </div>
  );
}

/** A finite answer the player clicks. Locked after reveal so a score cannot be edited into existence. */
export function Choice({ label, pressed, onClick, disabled, detail }: { label: string; pressed: boolean; onClick: () => void; disabled?: boolean; detail?: string }) {
  return (
    <button type="button" className="choice" aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      {label}
      {detail && <span className="block font-normal text-dusk">{detail}</span>}
    </button>
  );
}

export const Meter = ({ value, label }: { value: number; label: string }) => (
  <div className="meter" role="img" aria-label={label}>
    <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);
