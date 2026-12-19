import type { Workspace } from "@/lib/domain/types";

export type StageId = "guess" | "trail" | "reckoning" | "newgame" | "chronicle";

export interface StageMeta {
  id: StageId;
  numeral: string;
  name: string;
  /** Short label for the rail. */
  short: string;
  tagline: string;
  /** True when this stage sends records to Gemini. */
  ai: boolean;
}

export const STAGES: StageMeta[] = [
  { id: "guess", numeral: "I", name: "The Guess", short: "Guess", tagline: "Before you set out, say how you think the year went.", ai: false },
  { id: "trail", numeral: "II", name: "The Trail", short: "Trail", tagline: "Walk the year month by month. At every stop, choose what you would have done.", ai: false },
  { id: "reckoning", numeral: "III", name: "The Reckoning", short: "Reckoning", tagline: "Where the year you intended, recorded and remember disagree.", ai: true },
  { id: "newgame", numeral: "IV", name: "New Game+", short: "New Game+", tagline: "Carry what held up into next year.", ai: true },
  { id: "chronicle", numeral: "V", name: "The Chronicle", short: "Chronicle", tagline: "The year, told so you can share it.", ai: true },
];

export const stageOf = (id: StageId) => STAGES.find((s) => s.id === id)!;

/** Done means the stage left something behind, never that the player may not return. */
export function isDone(id: StageId, ws: Workspace): boolean {
  switch (id) {
    case "guess": return ws.memory.revealed;
    case "trail": return ws.simulation.finished === true;
    case "reckoning": return ws.insights.length > 0;
    case "newgame": return ws.plan !== null || ws.quests.length > 0;
    case "chronicle": return ws.story !== null;
  }
}
