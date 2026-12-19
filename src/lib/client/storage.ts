import { openDB, type IDBPDatabase } from "idb";
import type { AiOutcome } from "@/lib/ai/contract";
import type { Workspace } from "@/lib/domain/types";

const NAME = "fork-new-game-plus";
let db: Promise<IDBPDatabase> | undefined;

const open = () =>
  (db ??= openDB(NAME, 1, {
    upgrade(d) {
      d.createObjectStore("workspace");
      d.createObjectStore("cache");
    },
  }));

export async function loadWorkspace(): Promise<Workspace | null> {
  const ws = (await (await open()).get("workspace", "current")) as Workspace | undefined;
  return ws?.version === 1 ? ws : null;
}

export const saveWorkspace = async (ws: Workspace) => void (await (await open()).put("workspace", ws, "current"));

export const readCache = async (key: string): Promise<AiOutcome | undefined> => (await open()).get("cache", key);
export const writeCache = async (key: string, outcome: AiOutcome) => void (await (await open()).put("cache", outcome, key));
export const clearCache = async () => (await open()).clear("cache");

export async function deleteEverything() {
  const d = await open();
  await Promise.all([d.clear("workspace"), d.clear("cache")]);
}
