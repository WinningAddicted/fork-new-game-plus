"use client";

import { useState } from "react";
import type { AnswerLanguage } from "@/lib/domain/types";
import { Fork } from "./Fork";
import { NewGame } from "./NewGame";
import { Oracle } from "./Oracle";
import { Records } from "./Records";
import { Replay } from "./Replay";
import { Start } from "./Start";
import { StoreProvider, useStore } from "./store";
import { Story } from "./Story";
import { Dialog } from "./ui";

const VIEWS = { records: ["Records", Records], replay: ["Replay", Replay], fork: ["Fork", Fork], newgame: ["New Game+", NewGame], story: ["Story", Story] } as const;
type View = keyof typeof VIEWS;

export function App() {
  return (
    <StoreProvider start={(open) => <Start open={open} />} consent={(answer) => <Consent answer={answer} />}>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { ws, dispatch, undo, canUndo } = useStore();
  const [view, setView] = useState<View>(() => (ws.records.length > 5 ? "replay" : "records"));
  const [oracleOpen, setOracleOpen] = useState(false);
  const [about, setAbout] = useState(false);
  const Current = VIEWS[view][1];
  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_25rem] lg:overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-gold focus:p-3 focus:text-night">Skip to content</a>
      <div className="lg:overflow-y-auto">
        <header className="sticky top-0 z-20 border-b border-rule bg-night px-5 pt-3 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="min-w-0 truncate font-display text-2xl"><span className="text-gold">Fork</span> {ws.title}</p>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-small" disabled={!canUndo} onClick={undo}>Undo</button>
              <button type="button" className="btn btn-small" onClick={() => setAbout(true)}>Settings</button>
            </div>
          </div>
          <nav aria-label="Stages" className="-mx-5 mt-1 overflow-x-auto px-5">
            <ul className="flex gap-5">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <li key={v}><button type="button" aria-current={view === v ? "page" : undefined} onClick={() => setView(v)} className={`min-h-11 border-b-4 text-lg whitespace-nowrap ${view === v ? "border-gold font-bold" : "border-transparent text-dusk hover:text-vellum"}`}>{VIEWS[v][0]}</button></li>
              ))}
            </ul>
          </nav>
        </header>
        <main id="main" key={view} className="mx-auto max-w-5xl px-5 pt-8 pb-28 lg:px-10 lg:pb-16">
          <h1 className="sr-only">{VIEWS[view][0]}</h1>
          {ws.sources.some((s) => s.demo) && <p className="mb-6 text-gold"><span className="rounded-sm bg-gold px-1.5 font-bold text-night">DEMO DATA</span> These records describe an invented person.</p>}
          <Current />
        </main>
      </div>
      <aside aria-label="Oracle" className={`${oracleOpen ? "fixed inset-0 z-30" : "hidden"} border-l border-rule bg-vault lg:static lg:block lg:h-dvh`}>
        <div className="flex h-full flex-col">
          <button type="button" className="btn m-3 mb-0 lg:hidden" onClick={() => setOracleOpen(false)}>Back to {VIEWS[view][0]}</button>
          <div className="min-h-0 flex-1"><Oracle /></div>
        </div>
      </aside>
      {!oracleOpen && <button type="button" className="btn btn-main fixed inset-x-5 bottom-4 z-20 lg:hidden" onClick={() => setOracleOpen(true)}>Ask the Oracle</button>}
      {about && <Settings close={() => setAbout(false)} language={ws.language} setLanguage={(language) => dispatch({ do: "set", patch: { language } })} />}
    </div>
  );
}

const DISCLOSURE = [
  "Records are stored in this browser only. They are not encrypted, and clearing site data erases them. Avoid shared devices.",
  "When you use an AI feature, the records relevant to it are sent through this site’s server to Google Gemini. The server does not store them.",
  "Excluded records are never sent. Records marked Private analysis only are never used for a story.",
  "Google handles what it receives under its own terms. Deleting your data here does not delete anything Google has received.",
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

function Settings({ close, language, setLanguage }: { close: () => void; language: AnswerLanguage; setLanguage: (l: AnswerLanguage) => void }) {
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
