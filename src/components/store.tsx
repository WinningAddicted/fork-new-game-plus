"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { AiOutcome, AiRequest, CallTrace, Stage, Task } from "@/lib/ai/contract";
import type { Workspace } from "@/lib/domain/types";
import { callAi } from "@/lib/client/requests";
import { reduce, UNDOABLE, type Action } from "@/lib/client/state";
import { clearCache, deleteEverything, loadWorkspace, saveWorkspace } from "@/lib/client/storage";

interface History {
  ws: Workspace | null;
  past: Workspace[];
  ready: boolean;
}
type HistoryAction = Action | { do: "open"; ws: Workspace | null } | { do: "undo" };

function step(h: History, a: HistoryAction): History {
  if (a.do === "open") return { ws: a.ws, past: [], ready: true };
  if (a.do === "undo") return h.past.length ? { ...h, ws: h.past.at(-1)!, past: h.past.slice(0, -1) } : h;
  if (!h.ws) return h;
  const ws = reduce(h.ws, a);
  return { ...h, ws, past: UNDOABLE.has(a.do) ? [...h.past, h.ws].slice(-20) : h.past };
}

export interface AiStatus {
  aiConfigured: boolean;
  generatorModel: string;
  judgeModel: string;
  sharedRateLimit: boolean;
}

export interface TraceView {
  trace: CallTrace[];
  cached: boolean;
  /** How the run ended, in words, with the checks that failed. The rejected response itself is never included. */
  outcome: { status: string; reason: string; details: string[] };
}

interface Store {
  ws: Workspace;
  dispatch: (a: Action) => void;
  canUndo: boolean;
  undo: () => void;
  /** Runs one AI task at a time. Resolves to null when consent is declined or another task is running. */
  ask: (build: () => AiRequest, fresh?: boolean) => Promise<AiOutcome | null>;
  busy: { task: Task; stage: Stage | "sending" } | null;
  traces: Partial<Record<Task, TraceView>>;
  status: AiStatus | null;
  deleteAll: () => Promise<void>;
}

const Context = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}

/** One AI request at a time per tab, however quickly buttons are pressed. */
let inFlight = false;

interface ProviderProps {
  children: React.ReactNode;
  start: (open: (ws: Workspace) => void) => React.ReactNode;
  consent: (answer: (ok: boolean) => void) => React.ReactNode;
}

export function StoreProvider({ children, start, consent }: ProviderProps) {
  const [{ ws, past, ready }, dispatch] = useReducer(step, { ws: null, past: [], ready: false });
  const [busy, setBusy] = useState<Store["busy"]>(null);
  const [traces, setTraces] = useState<Store["traces"]>({});
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [pending, setPending] = useState<{ answer: (ok: boolean) => void } | null>(null);
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    loadWorkspace().then((saved) => dispatch({ do: "open", ws: saved }), () => { setStorageError(true); dispatch({ do: "open", ws: null }); });
    fetch("/api/status").then((r) => r.json()).then(setStatus, () => setStatus(null));
  }, []);

  useEffect(() => {
    if (!ws) return;
    const timer = setTimeout(() => saveWorkspace(ws).catch(() => setStorageError(true)), 250);
    return () => clearTimeout(timer);
  }, [ws]);

  // A cached answer may quote a record that has since been excluded or removed.
  const usable = ws ? ws.records.filter((r) => r.privacy !== "EXCLUDED").length : 0;
  const before = useRef(0);
  useEffect(() => {
    if (usable < before.current) {
      void clearCache().catch(() => {});
      setTraces({});
    }
    before.current = usable;
  }, [usable]);

  const consented = Boolean(ws?.consentAt);
  const ask = useCallback<Store["ask"]>(async (build, fresh = false) => {
    if (inFlight) return null;
    inFlight = true;
    try {
      if (!consented) {
        const ok = await new Promise<boolean>((answer) => setPending({ answer }));
        setPending(null);
        if (!ok) return null;
        dispatch({ do: "set", patch: { consentAt: new Date().toISOString() } });
      }
      const req = build();
      setBusy({ task: req.task, stage: "sending" });
      const { outcome, cached } = await callAi(req, { fresh, onStage: (stage) => setBusy({ task: req.task, stage }) });
      if (!cached) dispatch({ do: "metrics", outcome });
      setTraces((t) => ({
        ...t,
        [req.task]: {
          trace: outcome.trace,
          cached,
          outcome: {
            status: outcome.status,
            reason: outcome.status === "delivered" ? `Delivered. Judge verdict: ${outcome.judge.verdict}${outcome.judge.repaired ? ", after one repair" : ""}.` : outcome.reason,
            details: outcome.status === "withheld" ? outcome.details : [],
          },
        },
      }));
      return outcome;
    } finally {
      inFlight = false;
      setBusy(null);
    }
  }, [consented]);

  const deleteAll = useCallback(async () => {
    dispatch({ do: "open", ws: null });
    setTraces({});
    await deleteEverything();
  }, []);

  const store = useMemo<Store | null>(
    () => ws && { ws, dispatch, canUndo: past.length > 0, undo: () => dispatch({ do: "undo" }), ask, busy, traces, status, deleteAll },
    [ws, past.length, ask, busy, traces, status, deleteAll],
  );

  if (!ready) return <p className="p-8 text-dusk">Opening your saved year…</p>;
  return (
    <>
      {storageError && <p role="alert" className="bg-ember px-4 py-2 text-night">This browser is blocking local storage. Your work will be lost when you close this tab.</p>}
      {store ? <Context.Provider value={store}>{children}</Context.Provider> : start((next) => dispatch({ do: "open", ws: next }))}
      {pending && consent(pending.answer)}
    </>
  );
}
