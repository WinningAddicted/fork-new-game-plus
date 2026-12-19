"use client";

import { useEffect, useRef, useState } from "react";
import type { AiOutcome, Outputs } from "@/lib/ai/contract";
import { challengeRequest, oracleRequest } from "@/lib/client/requests";
import { reduce, uid } from "@/lib/client/state";
import type { OracleTurn, StateAction, Workspace } from "@/lib/domain/types";
import { analysable } from "@/lib/privacy/filter";
import { calculate, describeAction, parseCommand, validateAction } from "@/lib/retrieval/intent";
import { Citations } from "./Evidence";
import { Claims } from "./InsightItem";
import { JudgeBadge, TraceButton } from "./Judge";
import { useStore } from "./store";
import { formatFact, Progress, StrengthTag } from "./ui";

const turn = (question: string, over: Partial<OracleTurn>): OracleTurn => ({
  id: uid(), question, source: "ai", answer: "", claims: [], evidenceIds: [], facts: [], strength: null, caveats: [], nextAction: null, judge: null, action: null, actionState: "none", ...over,
});

const EXAMPLES = ["What did I lose track of this year?", "Which month had the most meetings?", "August mein itni thakan kyun thi?", "Reduce meeting load by 30%"];

function fromOutcome(question: string, outcome: AiOutcome, ws: Workspace): OracleTurn {
  if (outcome.status === "withheld") return turn(question, { source: "withheld", answer: outcome.reason });
  if (outcome.status === "unavailable") return turn(question, { source: "unavailable", answer: outcome.reason });
  const r = outcome.result as Outputs["oracle"];
  const action = validateAction(r.action, ws);
  return turn(question, {
    answer: r.answer, claims: r.claims, evidenceIds: r.evidenceIds, strength: r.insufficient ? "thin" : r.strength, caveats: r.caveats, nextAction: r.nextAction, judge: outcome.judge, action,
    actionState: action ? "proposed" : r.action ? "rejected" : "none",
  });
}

export function Oracle() {
  const { ws, dispatch, ask, busy, status } = useStore();
  const [question, setQuestion] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const count = useRef(ws.oracle.length);
  useEffect(() => {
    if (ws.oracle.length > count.current) end.current?.scrollIntoView({ block: "nearest" });
    count.current = ws.oracle.length;
  }, [ws.oracle.length]);

  const submit = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setQuestion("");
    const command = parseCommand(q);
    if (command) {
      const allowed = command.type === "exclude_record" ? ws.records.some((r) => r.id === command.recordId && r.privacy !== "EXCLUDED") : command.type !== "set_assumption" || Math.abs(command.value) <= (command.value < 0 ? 80 : 100);
      if (allowed) dispatch({ do: "apply", action: command });
      dispatch({ do: "oracle_add", turn: turn(q, { source: "action", answer: allowed ? `Done: ${describeAction(command, ws)}. Use Undo at the top to reverse a record or seal change.` : "That change is not possible. Check the record ID, or keep simulation changes between -80% and +100%." }) });
      return;
    }
    const records = analysable(ws.records);
    const sum = calculate(q, records, formatFact);
    if (sum) return dispatch({ do: "oracle_add", turn: turn(q, { source: "calculated", ...sum }) });
    const outcome = await ask(() => oracleRequest(ws, q));
    if (outcome) dispatch({ do: "oracle_add", turn: fromOutcome(q, outcome, ws) });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-5 py-3"><h2>The Oracle</h2><TraceButton task="oracle" /></div>
      <div className="flex-1 space-y-8 overflow-y-auto px-5 py-5" tabIndex={0} role="log" aria-label="Conversation with the Oracle">
        {!ws.oracle.length && (
          <div>
            <p>Ask about your year in English, Hindi or Hinglish. Counting is done by code. Everything else goes to Gemini and then to the Judge.</p>
            <ul className="mt-4 space-y-2">{EXAMPLES.map((e) => <li key={e}><button type="button" className="text-left text-lapis underline" onClick={() => setQuestion(e)}>{e}</button></li>)}</ul>
          </div>
        )}
        {ws.oracle.map((t) => <Turn key={t.id} turn={t} />)}
        {busy?.task === "oracle" && <Progress stage={busy.stage} />}
        <div ref={end} />
      </div>
      <form className="border-t border-rule p-4" onSubmit={(e) => { e.preventDefault(); void submit(question); }}>
        {status?.aiConfigured === false && <p className="mb-2 text-gold">AI is not set up here yet. Counting questions and direct commands still work.</p>}
        <label className="sr-only" htmlFor="oracle-question">Your question</label>
        <textarea id="oracle-question" className="field" rows={2} maxLength={1500} value={question} placeholder="Ask, challenge or change something" onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(question); } }} />
        <button className="btn btn-main mt-2 w-full" disabled={!question.trim() || busy !== null}>Ask the Oracle</button>
      </form>
    </div>
  );
}

function Turn({ turn: t }: { turn: OracleTurn }) {
  const { ws, dispatch, ask, busy } = useStore();
  const [note, setNote] = useState("");
  const act = async (action: StateAction) => {
    const next = reduce(ws, { do: "apply", action });
    const correctionId = `E${ws.nextEvidence}`;
    dispatch({ do: "apply", action });
    dispatch({ do: "oracle_action", id: t.id, state: "applied" });
    if (action.type !== "challenge_insight") return;
    const insight = next.insights.find((i) => i.id === action.insightId);
    if (!insight) return;
    const outcome = await ask(() => challengeRequest(next, insight, action.context));
    if (outcome?.status === "delivered") dispatch({ do: "add_revision", insightId: insight.id, context: action.context, correctionId, judge: outcome.judge, body: outcome.result as Outputs["challenge"] });
    setNote(outcome?.status === "delivered" ? "The insight has been revised. See it in Replay." : `Your context was saved, but the insight was not revised. ${outcome?.reason ?? ""}`);
  };
  return (
    <article>
      <p className="border-l-4 border-gold pl-3 font-bold">{t.question}</p>
      <div className="mt-3 space-y-3">
        <p className={`whitespace-pre-wrap ${t.source === "withheld" || t.source === "unavailable" ? "text-ember" : ""}`}>{t.answer}</p>
        {t.source === "calculated" && <p className="text-dusk">Calculated from your records. No AI was used.</p>}
        {t.strength && <StrengthTag strength={t.strength} />}
        <Citations ids={[...t.facts.map((f) => f.id), ...t.evidenceIds]} limit={5} />
        {t.claims.length > 0 && <details><summary>Claims and caveats</summary><div className="mt-2 space-y-3"><Claims claims={t.claims} />{t.caveats.length > 0 && <ul className="list-disc pl-5 text-dusk">{t.caveats.map((c) => <li key={c}>{c}</li>)}</ul>}</div></details>}
        {t.nextAction && <p><span className="text-gold">Next step:</span> {t.nextAction}</p>}
        {t.action && t.actionState === "proposed" && (
          <div className="border border-gold p-3"><p>{describeAction(t.action, ws)}?</p><div className="mt-2 flex gap-2"><button type="button" className="btn btn-main btn-small" disabled={busy !== null} onClick={() => act(t.action!)}>Apply</button><button type="button" className="btn btn-small" onClick={() => dispatch({ do: "oracle_action", id: t.id, state: "rejected" })}>Dismiss</button></div></div>
        )}
        {t.action && t.actionState === "applied" && <p className="text-moss">Applied: {describeAction(t.action, ws)}.</p>}
        {!t.action && t.actionState === "rejected" && <p className="text-dusk">The AI proposed a change the app does not allow, so it was ignored.</p>}
        {note && <p role="status" className="text-gold">{note}</p>}
        {t.judge && <JudgeBadge judge={t.judge} />}
      </div>
    </article>
  );
}
