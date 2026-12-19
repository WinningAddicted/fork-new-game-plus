"use client";

import { useState } from "react";
import type { AnswerLanguage } from "@/lib/domain/types";
import { hasSeenIntro, Intro } from "./Intro";
import { Chronicle } from "./Story";
import { Trail } from "./Trail";
import { Memory } from "./Memory";
import { NewGame } from "./NewGame";
import { Oracle } from "./Oracle";
import { Reckoning } from "./Reckoning";
import { Records } from "./Records";
import { isDone, STAGES, type StageId } from "./run";
import { Rail } from "./Stage";
import { Start } from "./Start";
import { StoreProvider, useStore } from "./store";
import { Dialog } from "./ui";

const VIEW: Record<StageId, (p: { go: (id: StageId) => void }) => React.ReactNode> = {
  guess: ({ go }) => <Memory go={go} />,
  trail: ({ go }) => <Trail go={go} />,
  reckoning: ({ go }) => <Reckoning go={go} />,
  newgame: ({ go }) => <NewGame go={go} />,
  chronicle: ({ go }) => <Chronicle go={go} />,
};

export function App() {
  return (
    <StoreProvider start={(open) => <Gate><Start open={open} /></Gate>} consent={(answer) => <Consent answer={answer} />}>
      <Run />
    </StoreProvider>
  );
}

/** The introduction, shown once per browser before the very first Start screen. */
function Gate({ children }: { children: React.ReactNode }) {
  // Safe to read on first render: Gate only ever mounts after the workspace load effect elsewhere
  // in the tree has already run, so this is always client-side.
  const [show, setShow] = useState(() => !hasSeenIntro());
  return show ? <Intro onDone={() => setShow(false)} /> : <>{children}</>;
}

function Run() {
  const { ws, dispatch, undo, canUndo } = useStore();
  const [stage, setStage] = useState<StageId>("guess");
  const [panel, setPanel] = useState<null | "records" | "oracle" | "settings" | "intro">(null);
  const done = new Set(STAGES.filter((s) => isDone(s.id, ws)).map((s) => s.id));
  const finished = done.size;

  const go = (id: StageId) => {
    setStage(id);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-gold focus:p-3 focus:text-night">Skip to content</a>
      <header className="sticky top-0 z-20 border-b border-rule bg-night/95 backdrop-blur">
        <div className="mx-auto max-w-5xl px-5 pt-3 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-baseline gap-3">
              <p className="min-w-0 truncate font-display text-2xl"><span className="text-gold">Fork</span> {ws.title}</p>
              {ws.sources.some((s) => s.demo) && <span className="shrink-0 rounded-sm bg-gold px-1.5 text-sm font-bold text-night">DEMO</span>}
            </div>
            <div className="flex items-center gap-2">
              <span className="tabular text-dusk">{finished} of {STAGES.length} done</span>
              <button type="button" className="btn btn-small" disabled={!canUndo} onClick={undo}>Undo</button>
              <button type="button" className="btn btn-small" onClick={() => setPanel("records")}>Records</button>
              <button type="button" className="btn btn-small" onClick={() => setPanel("settings")}>Settings</button>
            </div>
          </div>
          <div className="mt-3 pb-2"><Rail current={stage} done={done} go={go} /></div>
        </div>
      </header>

      <main id="main" key={stage} className="mx-auto max-w-5xl px-5 pt-10 pb-32 lg:px-10">
        {VIEW[stage]({ go })}
      </main>

      <button type="button" className="btn btn-main fixed right-5 bottom-5 z-20 shadow-lg" onClick={() => setPanel("oracle")}>Ask the Oracle</button>

      {panel === "oracle" && (
        <div role="dialog" aria-label="Oracle" className="fixed inset-0 z-30 flex bg-night/70">
          <button type="button" aria-label="Close the Oracle" className="flex-1 cursor-default" onClick={() => setPanel(null)} />
          <div className="flex h-dvh w-full flex-col border-l border-rule bg-vault sm:w-[26rem]">
            <button type="button" className="btn m-3 mb-0" onClick={() => setPanel(null)}>Close the Oracle</button>
            <div className="min-h-0 flex-1"><Oracle /></div>
          </div>
        </div>
      )}
      {panel === "records" && <Dialog wide title="Records" onClose={() => setPanel(null)}><Records /></Dialog>}
      {panel === "settings" && <Settings close={() => setPanel(null)} replayIntro={() => setPanel("intro")} language={ws.language} setLanguage={(language) => dispatch({ do: "set", patch: { language } })} />}
      {panel === "intro" && <Intro onDone={() => setPanel(null)} />}
    </>
  );
}

const DISCLOSURE = [
  "Your records stay in this browser. There is no account, and this site keeps no copy of them on any server.",
  "When you use an AI feature, only the records it needs pass through this site’s server to Google Gemini, which does not store them here.",
  "Excluded records are never sent. Records marked Private analysis only are never used for a story.",
  "Google handles what it receives under its own terms. Delete my data erases everything held here, but not what Google has already received.",
  "Anyone who can use this browser profile can open this workspace, so finish on a shared or borrowed device by deleting your data.",
];

function Consent({ answer }: { answer: (ok: boolean) => void }) {
  return (
    <Dialog title="Send records to Google Gemini?" onClose={() => answer(false)}>
      <ul className="list-disc space-y-2 pl-5">{DISCLOSURE.map((d) => <li key={d}>{d}</li>)}</ul>
      <div className="mt-5 flex flex-wrap gap-3"><button type="button" className="btn btn-main" onClick={() => answer(true)}>Agree and continue</button><button type="button" className="btn" onClick={() => answer(false)}>Not now</button></div>
    </Dialog>
  );
}

const mean = (n: number[]) => (n.length ? `${(n.reduce((a, b) => a + b, 0) / n.length / 1000).toFixed(1)} s average` : "no calls yet");

function Settings({ close, replayIntro, language, setLanguage }: { close: () => void; replayIntro: () => void; language: AnswerLanguage; setLanguage: (l: AnswerLanguage) => void }) {
  const { ws, dispatch, status, deleteAll } = useStore();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const m = ws.metrics;
  return (
    <Dialog title="Settings" onClose={close}>
      <div className="space-y-7">
        <label className="block font-bold">AI answers in
          <select className="field mt-1 font-normal" value={language} onChange={(e) => setLanguage(e.target.value as AnswerLanguage)}>
            <option value="auto">The language I ask in</option><option value="en">English</option><option value="hi">हिन्दी</option><option value="hinglish">Hinglish</option>
          </select>
          <span className="font-normal text-dusk">Buttons stay in English, and evidence always keeps its original wording.</span>
        </label>
        <section><h3>How to play</h3><button type="button" className="btn btn-small mt-1" onClick={replayIntro}>Watch the introduction again</button></section>
        <section><h3>Your data</h3><ul className="mt-1 list-disc space-y-1 pl-5">{DISCLOSURE.map((d) => <li key={d}>{d}</li>)}</ul>
          {ws.consentAt && <button type="button" className="btn btn-small mt-3" onClick={() => dispatch({ do: "set", patch: { consentAt: null } })}>Withdraw AI consent</button>}
        </section>
        <section><h3>AI activity</h3>
          <p className="text-dusk">{status ? (status.aiConfigured ? `Generator ${status.generatorModel}, Judge ${status.judgeModel}` : "No Gemini key is set on this server") : "Server status is unknown"}</p>
          <p>{m.calls} requests: {m.pass} passed first time, {m.repaired} passed after a repair, {m.abstain} withheld, {m.failed} unavailable.</p>
          <p>Generator {mean(m.generatorMs)}. Judge {mean(m.judgeMs)}. About {m.tokens.toLocaleString("en-IN")} tokens.</p>
        </section>
        <section><h3>Delete my data</h3>
          <p>Erases this workspace, every record and saved AI answers from this browser. It cannot be undone.</p>
          {confirming ? <div className="mt-2 flex gap-3"><button type="button" className="btn border-ember text-ember" onClick={() => deleteAll().catch(() => setFailed(true))}>Delete everything</button><button type="button" className="btn" onClick={() => { setConfirming(false); setFailed(false); }}>Keep it</button></div> : <button type="button" className="btn mt-2" onClick={() => setConfirming(true)}>Delete my data</button>}
          {failed && <p role="alert" className="text-ember">Some data could not be erased. Clear this site’s data in your browser settings.</p>}
        </section>
      </div>
    </Dialog>
  );
}
