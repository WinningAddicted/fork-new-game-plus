import type { CharacterStat, EvidenceRecord, StatKey, Workspace } from "@/lib/domain/types";
import { round, type YearStats } from "./stats";

const NAMES: Record<StatKey, string> = { energy: "Energy", focus: "Focus", wealth: "Wealth", health: "Health", relationships: "Relationships", craft: "Craft" };

const UNKNOWN_REASON: Record<StatKey, string> = {
  energy: "Records can show hours, not how you felt. Rate it yourself if you want it on the sheet.",
  focus: "No meeting or focused-work hours are recorded.",
  wealth: "Spending alone does not show wealth, so this stays unknown.",
  health: "Exercise entries do not measure health. Rate it yourself if you want it on the sheet.",
  relationships: "Meetings and dinners do not measure relationships. Rate it yourself if you want it on the sheet.",
  craft: "No milestones or learning hours are recorded.",
};

export function buildCharacter(records: EvidenceRecord[], stats: YearStats, selfReports: Workspace["selfReports"]): CharacterStat[] {
  const ids = (test: (r: EvidenceRecord) => boolean) => records.filter(test).map((r) => r.id);

  const observed = (key: StatKey): CharacterStat | null => {
    if (key === "focus") {
      const { focus, meeting, late_work } = stats.hours;
      const work = focus + meeting + late_work;
      if (!work) return null;
      const share = Math.round((focus / work) * 100);
      return {
        key, name: NAMES[key], basis: "OBSERVED", level: share, display: `${share}%`,
        explanation: `Focused work was ${round(focus)} of ${round(work)} recorded work hours. Unrecorded work is not counted.`,
        evidenceIds: ids((r) => r.activity === "focus" && r.duration !== null),
      };
    }
    if (key === "craft") {
      const xp = stats.milestones.length * 100 + Math.round(stats.hours.learning * 10);
      if (!xp) return null;
      return {
        key, name: NAMES[key], basis: "OBSERVED", level: Math.min(100, Math.round(xp / 20)), display: `${xp} XP`,
        explanation: `${stats.milestones.length} logged milestones at 100 XP each, plus ${round(stats.hours.learning)} learning hours at 10 XP each. The bar fills at 2,000 XP.`,
        evidenceIds: ids((r) => r.activity === "milestone" || r.activity === "learning"),
      };
    }
    return null;
  };

  return (Object.keys(NAMES) as StatKey[]).map((key) => {
    const fromRecords = observed(key);
    if (fromRecords) return fromRecords;
    const own = selfReports[key];
    if (own !== undefined) {
      return { key, name: NAMES[key], basis: "SELF-REPORTED", level: own * 10, display: `${own}/10`, explanation: "Your own rating. Not derived from records.", evidenceIds: [] };
    }
    return { key, name: NAMES[key], basis: "UNKNOWN", level: null, display: "Unknown", explanation: UNKNOWN_REASON[key], evidenceIds: [] };
  });
}
