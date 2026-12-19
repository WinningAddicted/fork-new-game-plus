import type { ActivityClass, EvidenceRecord, Mirror, RecordType } from "@/lib/domain/types";

/** Ordered: the first matching rule wins, so specific classes come before broad ones. */
const RULES: [ActivityClass, RegExp][] = [
  ["milestone", /\b(milestone|shipped|launched|released|completed|delivered|published|won)\b/i],
  ["late_work", /\b(late[- ]?night|late work|after[- ]hours|overnight|overtime)\b/i],
  ["exercise", /\b(exercise|run|running|gym|yoga|swim(ming)?|cycling|workout|hike|football|badminton|walk)\b/i],
  ["learning", /\b(learn(ing)?|course|study|studying|class|lesson|workshop|reading|tutorial|certification)\b/i],
  ["focus", /\b(focus|deep work|coding|design work|writing block|build block|research block)\b/i],
  ["meeting", /\b(meeting|sync|stand-?up|1:1|one-on-one|review call|call|planning|steering|all-hands|interview)\b/i],
  ["personal", /\b(personal|family|friends?|dinner|holiday|vacation|birthday|wedding|travel|hobby)\b/i],
];

const TIMED: RecordType[] = ["calendar", "activity", "project"];

export function classify(type: RecordType, title: string, category: string | null, startHour: number | null): ActivityClass {
  if (!TIMED.includes(type)) return "other";
  // An explicit category column is a better signal than words inside a title.
  for (const text of [category ?? "", title]) {
    for (const [cls, rule] of RULES) if (rule.test(text)) return cls;
  }
  if (startHour !== null && (startHour >= 21 || startHour < 5)) return "late_work";
  return "other";
}

const MIRRORS: Record<RecordType, Mirror> = {
  goal: "intended",
  calendar: "recorded",
  expense: "recorded",
  activity: "recorded",
  project: "recorded",
  journal: "remembered",
  retrospective: "remembered",
  note: "remembered",
  correction: "remembered",
};

export const mirrorOf = (r: Pick<EvidenceRecord, "type">): Mirror => MIRRORS[r.type];
