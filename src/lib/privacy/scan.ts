import type { EvidenceRecord } from "@/lib/domain/types";

const PII: [string, RegExp][] = [
  ["email address", /[\w.+-]+@[\w-]+\.[\w.]+/g],
  ["link", /https?:\/\/\S+/g],
  ["phone number", /(?<![\d.])\+?\d[\d\s-]{8,14}\d(?![\d.])/g],
];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Masks contact details before story context leaves the browser. */
export function redact(text: string): string {
  return PII.reduce((t, [label, rule]) => t.replace(rule, (hit) => (ISO_DATE.test(hit.trim()) ? hit : `[${label} removed]`)), text);
}

export function findContactDetails(text: string): string[] {
  return PII.flatMap(([label, rule]) => [...text.matchAll(rule)].filter((m) => !ISO_DATE.test(m[0].trim())).map(() => label));
}

const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

function phrases(text: string, size: number): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + size <= w.length; i++) out.add(w.slice(i, i + size).join(" "));
  return out;
}

/** Capitalised words that are not merely starting a sentence. */
function properNames(text: string): string[] {
  return [...text.matchAll(/(?<=[\p{Ll}\p{N},;:]\s)\p{Lu}[\p{L}\p{M}]{2,}/gu)].map((m) => m[0].toLowerCase());
}

const COMMON = new Set(
  "january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday".split(" "),
);

export interface ScanFinding {
  kind: "contact" | "phrase" | "name" | "amount";
  text: string;
}

/**
 * Compares a story with every withheld record. Runs in the browser, so withheld text is never sent anywhere.
 * It catches copied phrases, names and amounts; it cannot catch every paraphrase.
 */
export function scanStory(story: string, withheld: EvidenceRecord[], allowed: EvidenceRecord[]): ScanFinding[] {
  const findings = new Map<string, ScanFinding>();
  const add = (kind: ScanFinding["kind"], text: string) => findings.set(`${kind}:${text}`, { kind, text });
  for (const label of findContactDetails(story)) add("contact", label);

  const allowedText = allowed.map((r) => `${r.title} ${r.content}`).join("\n");
  const allowedWords = new Set(words(allowedText));
  const allowedPhrases = phrases(allowedText, 4);
  const allowedAmounts = new Set(allowed.map((r) => r.amount).filter((a) => a !== null));
  const storyPhrases = phrases(story, 4);
  const storyWords = new Set(words(story));
  const storyNumbers = new Set((story.replace(/(\d),(?=\d)/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number));

  for (const r of withheld) {
    const text = `${r.title}. ${r.content}`;
    for (const p of phrases(text, 4)) if (storyPhrases.has(p) && !allowedPhrases.has(p)) add("phrase", p);
    for (const n of properNames(text)) if (storyWords.has(n) && !allowedWords.has(n) && !COMMON.has(n)) add("name", n);
    if (r.amount !== null && Math.abs(r.amount) >= 100 && storyNumbers.has(r.amount) && !allowedAmounts.has(r.amount)) add("amount", String(r.amount));
  }
  return [...findings.values()];
}
