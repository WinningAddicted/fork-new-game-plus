import type { EvidenceRecord, RecordType } from "@/lib/domain/types";
import { MONTH_NAMES } from "@/lib/analytics/stats";
import { monthOf } from "@/lib/ingest/dates";

const STOP = new Set(
  "a an and are as at be been but by did do does for from had has have how i in is it its me my of on or our so that the their them they this to us was we were what when where which who why will with you your year ka ki ke ko me mein mera meri mere maine main kya kyu kyun hai tha thi the aur se par kab kaun kaunsa sabse zyada का की के को में मेरा मेरी मेरे मैंने मैं क्या क्यों है था थी थे और से पर कब कौन सबसे ज़्यादा ज्यादा इस साल".split(/\s+/),
);

/** Hindi and Hinglish words mapped to English so questions can reach English records. */
const BRIDGE: Record<string, string> = {
  meetingon: "meeting", baithak: "meeting", बैठक: "meeting", मीटिंग: "meeting", बैठकें: "meeting",
  kharcha: "expense spend", kharch: "expense spend", paisa: "expense spend", paise: "expense spend", खर्च: "expense spend", खर्चा: "expense spend", पैसा: "expense spend", पैसे: "expense spend",
  thakan: "exhausted tired", thaka: "exhausted tired", थकान: "exhausted tired", थका: "exhausted tired",
  mushkil: "hard difficult struggling", मुश्किल: "hard difficult struggling", कठिन: "hard difficult struggling",
  kaam: "work project", काम: "work project", parivar: "family", परिवार: "family", dost: "friend", दोस्त: "friend",
  seekha: "learning course", sikha: "learning course", सीखा: "learning course", seekhna: "learning course", सीखना: "learning course",
  kasrat: "exercise run", vyayam: "exercise run", कसरत: "exercise run", व्यायाम: "exercise run",
  lakshya: "goal", लक्ष्य: "goal", uplabdhi: "milestone launched", उपलब्धि: "milestone launched", raat: "late night", रात: "late night",
  swasthya: "health exercise", स्वास्थ्य: "health exercise", sehat: "health exercise", सेहत: "health exercise",
  mahina: "month", महीना: "month",
};
const HINDI_MONTHS = ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];

const stem = (w: string) => (/^[a-z]+$/.test(w) && w.length > 4 ? w.replace(/(ings?|ed|es|s)$/, "") : w);

export function tokenize(text: string): string[] {
  const raw = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return raw.flatMap((w) => (BRIDGE[w] ? BRIDGE[w].split(" ") : [w])).filter((w) => !STOP.has(w) && w.length > 1).map(stem);
}

export interface QueryFilters {
  months: number[];
  types: RecordType[];
}

const TYPE_WORDS: [RecordType, RegExp][] = [
  ["journal", /\b(journal|diary)\b/i],
  ["calendar", /\bcalendar\b/i],
  ["expense", /\b(expenses?|spend(ing)?|spent|kharcha?)\b|खर्च/i],
  ["project", /\bproject log\b/i],
  ["retrospective", /\bretro(spective)?s?\b/i],
  ["goal", /\b(goals?|resolutions?)\b|लक्ष्य/i],
];

export function readFilters(question: string): QueryFilters {
  const q = question.toLowerCase();
  const months = MONTH_NAMES.flatMap((name, i) => {
    const full = name.toLowerCase();
    // "may" and "march" are also ordinary words; accept them only after a preposition or as a capitalised month.
    const pattern = full === "may" || full === "march" ? new RegExp(`\\b(in|during|since|of|by|last)\\s+${full}\\b`) : new RegExp(`\\b${full}\\b|\\b${full.slice(0, 3)}\\b`);
    const capitalised = (full === "may" || full === "march") && new RegExp(`(?<!^)\\b${name}\\b`).test(question);
    return pattern.test(q) || capitalised || question.includes(HINDI_MONTHS[i]) ? [i + 1] : [];
  });
  return { months, types: TYPE_WORDS.filter(([, rule]) => rule.test(question)).map(([t]) => t) };
}

export interface Retrieval {
  records: EvidenceRecord[];
  /** False when nothing matched the words and a spread of records was used instead. */
  matched: boolean;
}

/** TF-IDF with month and type filters. Expects authorised records only. */
export function retrieve(question: string, records: EvidenceRecord[], limit = 24): Retrieval {
  const { months, types } = readFilters(question);
  const inMonths = months.length ? records.filter((r) => months.includes(monthOf(r.date) ?? 0)) : records;
  const docs = inMonths.map((r) => {
    const counts = new Map<string, number>();
    for (const t of [...tokenize(r.title), ...tokenize(`${r.content} ${r.category ?? ""} ${r.type} ${r.activity.replace("_", " ")}`)]) counts.set(t, (counts.get(t) ?? 0) + 1);
    return { r, counts };
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.counts.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tokenize(question))];
  const scored = docs
    .map(({ r, counts }) => {
      let score = 0;
      for (const t of terms) {
        const tf = counts.get(t);
        if (tf) score += (1 + Math.log(tf)) * Math.log(1 + docs.length / df.get(t)!);
      }
      if (score > 0 && types.includes(r.type)) score *= 1.5;
      return { r, score: score || (types.includes(r.type) || months.length ? 0.01 : 0) };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id, undefined, { numeric: true }));
  if (scored.length) return { records: scored.slice(0, limit).map((s) => s.r), matched: true };
  return { records: spread(inMonths, limit), matched: false };
}

const WEIGHT: Record<RecordType, number> = { goal: 0, retrospective: 1, correction: 1, journal: 2, project: 3, note: 3, calendar: 5, activity: 5, expense: 6 };

/** A bounded, varied sample: goals and reflections first, then records round-robin across months. */
export function spread(records: EvidenceRecord[], limit: number): EvidenceRecord[] {
  const buckets = new Map<number, EvidenceRecord[]>();
  const rank = (r: EvidenceRecord) => (r.activity === "milestone" ? 1 : WEIGHT[r.type]);
  for (const r of records) {
    const key = r.type === "goal" ? 0 : (monthOf(r.date) ?? 0);
    buckets.set(key, [...(buckets.get(key) ?? []), r]);
  }
  const queues = [...buckets].sort((a, b) => a[0] - b[0]).map(([, list]) => list.sort((a, b) => rank(a) - rank(b) || (b.duration ?? 0) - (a.duration ?? 0)));
  const out: EvidenceRecord[] = [];
  for (let i = 0; out.length < limit && queues.some((q) => i < q.length); i++) for (const q of queues) if (i < q.length && out.length < limit) out.push(q[i]);
  return out;
}
