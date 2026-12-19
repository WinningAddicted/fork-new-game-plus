"use client";

import { useState } from "react";
import { Spirit, type SpiritMood } from "./Spirit";

const SEEN_KEY = "fork-intro-seen";

export function hasSeenIntro(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* A private window or a full quota just means the intro shows again next time. */
  }
}

interface Beat {
  mood: SpiritMood;
  title: string;
  text: string;
}

const BEATS: Beat[] = [
  { mood: "happy", title: "Hi, I'm your Spirit.", text: "I'll walk your year with you. Everything you'll see here comes from records you bring in, not a story either of us makes up." },
  { mood: "idle", title: "Three versions of your year", text: "What you meant to do, what you recorded, and what you remember often disagree. That gap is the whole game." },
  { mood: "thinking", title: "You walk The Trail, month by month", text: "At each stop you see your real numbers, then choose what you'd do. Every choice shows its result straight away, like a trip you're steering yourself." },
  { mood: "idle", title: "Then an honest AI looks closer", text: "A second, independent model checks every claim the first one makes, against your own records. If it can't be backed up, you're told so, not shown a guess." },
];

/** Shown once, the first time anyone opens the game on this browser. Skippable at every step. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const beat = BEATS[i];
  const last = i === BEATS.length - 1;
  const finish = () => {
    markSeen();
    onDone();
  };
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-lg text-center">
        <div key={i} className="spirit-pop">
          <Spirit mood={beat.mood} size={92} />
        </div>
        <p className="numeral mt-6">{i + 1} OF {BEATS.length}</p>
        <h1 key={`t${i}`} className="stop-arrive mt-2 text-4xl">{beat.title}</h1>
        <p key={`b${i}`} className="stop-arrive measure mx-auto mt-4 text-xl text-dusk">{beat.text}</p>

        <div className="mt-8 flex justify-center gap-2" role="presentation">
          {BEATS.map((_, n) => (
            <span key={n} aria-hidden className={`h-1.5 w-6 rounded-full ${n === i ? "bg-gold" : "bg-rule"}`} />
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {i > 0 && <button type="button" className="btn" onClick={() => setI((n) => n - 1)}>Back</button>}
          <button type="button" className="btn btn-main" onClick={() => (last ? finish() : setI((n) => n + 1))}>{last ? "Let's begin" : "Go on"}</button>
          {!last && <button type="button" className="btn" onClick={finish}>Skip</button>}
        </div>
      </div>
    </main>
  );
}
