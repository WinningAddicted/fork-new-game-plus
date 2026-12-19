"use client";

import { useMemo, useState } from "react";
import type { AiOutcome, Outputs } from "@/lib/ai/contract";
import { buildCharacter } from "@/lib/analytics/character";
import { computeStats } from "@/lib/analytics/stats";
import { storyRequest } from "@/lib/client/requests";
import { storyReceipt, storyRecords } from "@/lib/privacy/filter";
import { scanStory } from "@/lib/privacy/scan";
import { drawCard } from "./card";
import { download } from "./download";
import { Citations } from "./Evidence";
import { JudgeBadge, TraceButton } from "./Judge";
import { stageOf, type StageId } from "./run";
import { StageFoot, StageHead } from "./Stage";
import { useStore } from "./store";
import { Failure, Progress } from "./ui";

export function Chronicle({ go }: { go: (id: StageId) => void }) {
  const { ws, dispatch, ask, busy, status, deleteAll } = useStore();
  const [failure, setFailure] = useState<AiOutcome | null>(null);
  const [copied, setCopied] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);
  const receipt = storyReceipt(ws);
  const story = ws.story;
  const text = story ? story.sections.filter((s) => s.included).map((s) => `${s.heading}\n\n${s.text}`).join("\n\n") : "";
  const findings = useMemo(() => {
    if (!text) return [];
    const allowed = storyRecords(ws);
    const ids = new Set(allowed.map((r) => r.id));
    return scanStory(text, ws.records.filter((r) => !ids.has(r.id)), allowed);
  }, [text, ws]);

  const write = async () => {
    setFailure(null);
    const outcome = await ask(() => storyRequest(ws), story !== null);
    if (outcome?.status === "delivered") dispatch({ do: "set_story", sections: (outcome.result as Outputs["story"]).sections, judge: outcome.judge, receipt });
    else setFailure(outcome);
  };
  const ready = story?.approved === true && findings.length === 0 && text.length > 0;
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied("Story copied"), () => setCopied("Copying was blocked. Use Download text instead."));
  const card = async () => {
    const allowed = storyRecords(ws);
    const stats = computeStats(allowed);
    const observed = buildCharacter(allowed, stats, {}).filter((s) => s.basis === "OBSERVED" && !ws.seals.includes(`stat:${s.key}`));
    download("character-card.png", await drawCard(ws.year, observed, stats.milestones.length));
  };

  return (
    <>
      <StageHead stage={stageOf("chronicle")} />
      <div className="space-y-10">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="note">Written only from records marked Shareable. Totals are recalculated from those records too.</p></div>
          <div className="flex gap-2"><TraceButton task="story" /><button type="button" className="btn btn-main" disabled={busy !== null || receipt.included < 3 || status?.aiConfigured === false} onClick={write}>{story ? "Write it again" : "Write the story"}</button></div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-rule py-4 lg:grid-cols-4">
          {([["Available to the story", receipt.included], ["Withheld as private", receipt.withheldPrivate], ["Withheld by a seal", receipt.withheldSealed], ["Excluded or unusable", receipt.neverSent]] as const).map(([k, v]) => <div key={k} className="flex flex-col-reverse"><dt className="text-dusk">{k}</dt><dd className="text-3xl font-bold">{v}</dd></div>)}
        </dl>
        <div className="mt-4 space-y-3">
          {status?.aiConfigured === false && <p className="text-gold">AI is not set up on this server, so the story cannot be written yet.</p>}
          {receipt.included < 3 && <p className="text-gold">A story needs at least 3 shareable records. Mark some as Shareable under Records.</p>}
          {busy?.task === "story" && <Progress stage={busy.stage} />}
          <Failure outcome={failure} />
        </div>
      </section>
      {story && (
        <section>
          <JudgeBadge judge={story.judge} edited={story.sections.some((s) => s.edited)} />
          <div className="mt-6 space-y-8">
            {story.sections.map((s) => (
              <article key={s.kind} className={s.included ? "" : "opacity-60"}>
                <div className="flex flex-wrap items-center gap-3">
                  <input aria-label="Section heading" className="field w-auto min-w-0 flex-1 border-transparent px-0 font-display text-2xl" maxLength={240} value={s.heading} onChange={(e) => dispatch({ do: "story_section", kind: s.kind, patch: { heading: e.target.value } })} />
                  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={s.included} onChange={(e) => dispatch({ do: "story_section", kind: s.kind, patch: { included: e.target.checked } })} />Include</label>
                </div>
                <textarea aria-label={`Text for ${s.heading}`} className="field field-sizing-content mt-1 max-w-[70ch] text-lg" rows={4} value={s.text} onChange={(e) => dispatch({ do: "story_section", kind: s.kind, patch: { text: e.target.value } })} />
                <div className="mt-2"><Citations ids={s.evidenceIds} limit={4} /></div>
              </article>
            ))}
          </div>
          <div className="mt-8 border-t-4 border-gold bg-vault p-5">
            <h3>Before you share</h3>
            {findings.length ? (
              <div role="alert" className="mt-2 text-ember"><p className="font-bold">Sharing is blocked. This text matches something you withheld:</p><ul className="list-disc pl-5">{findings.slice(0, 12).map((f) => <li key={f.kind + f.text}>{{ contact: "Contact details", phrase: "Phrase", name: "Name", amount: "Amount" }[f.kind]}: {f.text}</li>)}</ul><p>Edit or leave out that section.</p></div>
            ) : <p className="mt-2">The privacy scan found no copied phrases, names, amounts or contact details from withheld records. It can miss a paraphrase, so read the story yourself.</p>}
            <label className="mt-3 flex min-h-11 items-center gap-2 font-bold"><input type="checkbox" disabled={findings.length > 0 || !text} checked={story.approved && findings.length === 0} onChange={(e) => dispatch({ do: "story_approve", approved: e.target.checked })} />I have read this and approve it for sharing</label>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" className="btn btn-main" disabled={!ready} onClick={copy}>Copy story</button>
              <button type="button" className="btn" disabled={!ready} onClick={() => download(`my-${ws.year}-story.txt`, text)}>Download text</button>
              <button type="button" className="btn" disabled={!ready} onClick={card}>Download character card</button>
            </div>
            <p role="status" className="mt-2 text-moss">{copied}</p>
          </div>
        </section>
      )}
      {ready && (
        <section className="panel border-rule p-5">
          <h3>Play again</h3>
          <p className="mt-1 text-dusk">This clears {ws.year}&apos;s records from this browser so you can start a new year from scratch. It cannot be undone.</p>
          {confirmNew ? (
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" className="btn border-ember text-ember" onClick={() => deleteAll()}>Yes, start a new year</button>
              <button type="button" className="btn" onClick={() => setConfirmNew(false)}>Keep this year</button>
            </div>
          ) : (
            <button type="button" className="btn mt-3" onClick={() => setConfirmNew(true)}>Start a new year</button>
          )}
        </section>
      )}
      </div>
      <StageFoot current="chronicle" go={go} ready={ready} hint={ready ? "Your run is complete. The story is yours to copy, download or keep." : "Write the story, read it, and approve it before sharing."} />
    </>
  );
}
