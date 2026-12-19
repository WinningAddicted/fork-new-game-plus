"use client";

import { useState } from "react";
import type { PrivacySetting, Workspace } from "@/lib/domain/types";
import { emptyWorkspace, reduce } from "@/lib/client/state";
import { DEMO_FILES, DEMO_YEAR, ingestDemo } from "@/lib/ingest/demo";

export async function fetchDemo(nextEvidence: number) {
  const files = await Promise.all(
    DEMO_FILES.map(async ({ name }) => {
      const res = await fetch(`/demo/${name}`);
      if (!res.ok) throw new Error(name);
      return { name, text: await res.text() };
    }),
  );
  return ingestDemo(files, nextEvidence);
}

export function Start({ open }: { open: (ws: Workspace) => void }) {
  const now = new Date();
  const [mode, setMode] = useState<Workspace["mode"]>("personal");
  const [year, setYear] = useState(now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1);
  const [title, setTitle] = useState("");
  const [objectives, setObjectives] = useState("");
  const [context, setContext] = useState("");
  const [defaultPrivacy, setDefaultPrivacy] = useState<PrivacySetting>("PRIVATE_ANALYSIS_ONLY");
  const [error, setError] = useState("");

  const begin = (e: React.FormEvent) => {
    e.preventDefault();
    open(emptyWorkspace({ mode, year, title: title.trim() || `${mode === "team" ? "Our" : "My"} ${year}`, objectives, context, defaultPrivacy }));
  };
  const demo = async () => {
    setError("");
    try {
      const ws = emptyWorkspace({ mode: "personal", year: DEMO_YEAR, title: `Demo year ${DEMO_YEAR}`, objectives: "", defaultPrivacy: "PRIVATE_ANALYSIS_ONLY" });
      open(reduce(ws, { do: "import_many", ...(await fetchDemo(1)) }));
    } catch {
      setError("The demo files could not be loaded. Check your connection and try again.");
    }
  };

  return (
    <main className="mx-auto grid max-w-6xl gap-12 px-5 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-20">
      <div>
        <p className="font-display text-2xl text-gold">Fork: New Game+</p>
        <h1 className="mt-6">Your year was a story. Now discover the choices that shape the next one.</h1>
        <p className="measure mt-6 text-xl">The year you intended, the year your records show and the year you remember may not agree. Bring the records. See where they part ways, argue with the AI about why, and plan from what holds up.</p>
        <ThreeRoads />
        <div className="mt-8">
          <button type="button" className="btn btn-main" onClick={demo}>Explore with demo data</button>
          <p className="note mt-2">Synthetic records for an invented person, read and analysed exactly like your own files.</p>
          {error && <p role="alert" className="mt-2 text-ember">{error}</p>}
        </div>
      </div>

      <form onSubmit={begin} className="space-y-5 self-start rounded border border-rule bg-vault p-6">
        <h2>Start your own review</h2>
        <fieldset>
          <legend className="font-bold">Whose year is it?</legend>
          <div className="mt-1 flex gap-6">
            {(["personal", "team"] as const).map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-2"><input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />{m === "personal" ? "Mine" : "My team’s"}</label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-[7rem_1fr] gap-4">
          <label className="font-bold">Year<input className="field mt-1 font-normal" type="number" min={1990} max={2100} required value={year} onChange={(e) => setYear(Number(e.target.value))} /></label>
          <label className="font-bold">Title<input className="field mt-1 font-normal" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" /></label>
        </div>
        <label className="block font-bold">What did you want from the year?
          <textarea className="field mt-1 font-normal" rows={3} maxLength={2000} value={objectives} onChange={(e) => setObjectives(e.target.value)} placeholder={"Optional. One per line:\n- Run a half marathon"} />
        </label>
        <label className="block font-bold">Anything the records won’t show?
          <textarea className="field mt-1 font-normal" rows={2} maxLength={2000} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Optional. For example: on parental leave March to May" />
        </label>
        <label className="block font-bold">Privacy for new records
          <select className="field mt-1 font-normal" value={defaultPrivacy} onChange={(e) => setDefaultPrivacy(e.target.value as PrivacySetting)}>
            <option value="PRIVATE_ANALYSIS_ONLY">Private analysis only, never in a shared story</option>
            <option value="SHAREABLE">Shareable</option>
          </select>
        </label>
        <button className="btn btn-main w-full">Begin</button>
        <p className="text-dusk">No account. Records stay in this browser, unencrypted, until you delete them or clear site data. Nothing goes to Google Gemini until you agree.</p>
      </form>
    </main>
  );
}

/** Three lines that start together and part: the product's one idea, drawn once. */
function ThreeRoads() {
  const roads = [
    { name: "Intended", color: "#e6b54d", d: "M0 60 C120 60 220 58 520 14", y: 18 },
    { name: "Recorded", color: "#9db8f5", d: "M0 60 C140 60 240 72 520 64", y: 68 },
    { name: "Remembered", color: "#f0e9d8", d: "M0 60 C110 62 220 92 520 114", y: 118 },
  ];
  return (
    <svg viewBox="0 0 640 130" className="mt-8 w-full max-w-2xl" role="img" aria-label="Three paths, intended, recorded and remembered, start together and separate">
      {roads.map((r) => (
        <g key={r.name}>
          <path d={r.d} fill="none" stroke={r.color} strokeWidth="3" />
          <text x="530" y={r.y} fill={r.color} fontSize="19" fontFamily="var(--font-body)">{r.name}</text>
        </g>
      ))}
      <circle cx="3" cy="60" r="6" fill="#f0e9d8" />
    </svg>
  );
}
