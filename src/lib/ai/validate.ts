import { findContactDetails } from "@/lib/privacy/scan";
import type { Claim, Strength } from "@/lib/domain/types";
import { AI_LIMITS, type AiRequest, type AnyOutput, type Outputs } from "./contract";

export interface ValidationIssue {
  code: "citation" | "number" | "causation" | "privacy" | "size" | "structure";
  message: string;
}

const DEVANAGARI = /[०-९]/g;

/** Numbers stated in prose, ignoring evidence IDs, "1:1" and quarter names. */
export function extractNumbers(text: string): number[] {
  const clean = text
    .replace(DEVANAGARI, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/\b(E\d+|S-[\w-]+|[QH][1-4]|1:1)\b/g, " ")
    .replace(/(\d),(?=\d{2,3}\b|\d{2},)/g, "$1");
  return (clean.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

const roundTo = (n: number, p: number) => Math.round(n * 10 ** p) / 10 ** p;

/** A stated number must equal an allowed one, or be that number rounded. Signs are ignored ("fell 20 percent"). */
export const numberAllowed = (n: number, allowed: number[]) => allowed.some((a) => [a, roundTo(a, 1), roundTo(a, 0)].some((v) => Math.abs(Math.abs(v) - n) < 1e-9));

const CAUSAL = /\b(caused|causing|led to|resulted in|because of|due to|as a result of)\b|की वजह से|के कारण|ki wajah se/i;

interface Part {
  where: string;
  /** Text whose numbers must be traceable. */
  text: string;
  ids: string[];
  /** Numbers must come from the cited items, not merely from anything sent. */
  strict: boolean;
  observation: boolean;
  needsCitation: boolean;
}

const claimParts = (claims: Claim[], where: string): Part[] =>
  claims.map((c) => ({ where, text: c.text, ids: c.evidenceIds, strict: true, observation: c.kind === "observation", needsCitation: c.kind !== "unknown" }));

const loose = (where: string, text: string, ids: string[] = [], needsCitation = false): Part => ({ where, text, ids, strict: false, observation: false, needsCitation });

function parts(req: AiRequest, output: AnyOutput): Part[] {
  switch (req.task) {
    case "insights":
      return (output as Outputs["insights"]).insights.flatMap((i) => [
        loose(i.title, [i.title, i.explanation, i.alternativeExplanation, ...i.caveats, ...Object.values(i.mirrors).filter((m) => m !== null)].join(" \n "), i.evidenceIds, true),
        ...claimParts(i.claims, i.title),
      ]);
    case "oracle": {
      const o = output as Outputs["oracle"];
      return [loose("Answer", [o.answer, ...o.caveats].join(" \n "), o.evidenceIds, !o.insufficient), ...claimParts(o.claims, "Answer")];
    }
    case "challenge": {
      const o = output as Outputs["challenge"];
      return [loose("Revision", [o.title, o.explanation, o.whatChanged, ...o.caveats].join(" \n "), o.evidenceIds, true), ...claimParts(o.claims, "Revision")];
    }
    case "plan": {
      const o = output as Outputs["plan"];
      // Titles and details hold proposed targets, which are new numbers by design. Reasons state facts.
      return [...o.items.map((i) => loose(i.title, i.reason, i.evidenceIds, i.basis === "evidence")), loose("Caveats", o.caveats.join(" \n "))];
    }
    case "story":
      return (output as Outputs["story"]).sections.map((s) => loose(s.heading, `${s.heading} \n ${s.text}`, s.evidenceIds, s.kind !== "opening" && s.kind !== "intentions"));
  }
}

/** Runs before the Judge, which cannot waive anything found here. */
export function validateOutput(req: AiRequest, output: AnyOutput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const evidence = new Map(req.evidence.map((e) => [e.id, e]));
  const facts = new Map(req.facts.map((f) => [f.id, f]));
  const numbersOf = (id: string): number[] => {
    const e = evidence.get(id);
    if (e) return [...extractNumbers(`${e.date ?? ""} ${e.title} ${e.content} ${e.amount ?? ""} ${e.hours ?? ""}`.replace(/(\d)-(?=\d)/g, "$1 "))];
    const f = facts.get(id);
    return f ? [f.value] : [];
  };
  const shared = [req.year, req.year + 1, ...extractNumbers([req.ask, ...req.priorities, ...req.history.map((h) => h.question)].join(" "))];
  const all = [...shared, ...[...evidence.keys(), ...facts.keys()].flatMap(numbersOf)];

  for (const p of parts(req, output)) {
    const unknownIds = p.ids.filter((id) => !evidence.has(id) && !facts.has(id));
    if (unknownIds.length) issues.push({ code: "citation", message: `"${p.where}" cites ${unknownIds.join(", ")}, which was not provided.` });
    if (p.needsCitation && p.ids.length === 0) issues.push({ code: "citation", message: `"${p.where}" has an uncited statement: "${p.text.slice(0, 120)}"` });
    const inline = [...p.text.matchAll(/\bE\d+\b/g)].map((m) => m[0]).filter((id) => !evidence.has(id));
    if (inline.length) issues.push({ code: "citation", message: `"${p.where}" mentions ${inline.join(", ")}, which was not provided.` });

    // A number may come from anything sent, not only the items cited beside it. Invented numbers are still caught.
    const wrong = extractNumbers(p.text).filter((n) => n !== p.ids.length && !numberAllowed(n, all));
    if (wrong.length) issues.push({ code: "number", message: `"${p.where}" states ${[...new Set(wrong)].join(", ")}, which is not in the evidence or calculated facts.` });
  }

  const raw = JSON.stringify(output);
  if (raw.length > AI_LIMITS.outputChars * (req.task === "oracle" ? 0.5 : 2)) issues.push({ code: "size", message: "The response is too long." });
  if (req.task === "story") {
    const details = findContactDetails((output as Outputs["story"]).sections.map((s) => `${s.heading} ${s.text}`).join("\n"));
    if (details.length) issues.push({ code: "privacy", message: `The story contains a ${details[0]}.` });
  }
  if (req.task === "plan") {
    const n = (output as Outputs["plan"]).items.filter((i) => i.section === "priority").length;
    if (n < 3 || n > 5) issues.push({ code: "structure", message: `The plan has ${n} priorities; it needs three to five.` });
  }
  return issues;
}

/** An observation that states a cause is relabelled an interpretation, unless a cited record says so itself. */
export function relabelCauses(claims: Claim[], req: Pick<AiRequest, "evidence">): Claim[] {
  const byId = new Map(req.evidence.map((e) => [e.id, e]));
  return claims.map((c) =>
    c.kind === "observation" && CAUSAL.test(c.text) && !c.evidenceIds.some((id) => CAUSAL.test(byId.get(id)?.content ?? "")) ? { ...c, kind: "interpretation" as const } : c,
  );
}

/** Code caps confidence by how much independent evidence is cited. */
export function capStrength(claimed: Strength, ids: string[], req: Pick<AiRequest, "evidence">): Strength {
  const cited = req.evidence.filter((e) => ids.includes(e.id));
  const sources = new Set(cited.map((e) => e.source)).size;
  const cap: Strength = cited.length >= 3 && sources >= 2 ? "strong" : cited.length >= 2 ? "moderate" : "thin";
  const order: Strength[] = ["thin", "moderate", "strong"];
  return order[Math.min(order.indexOf(claimed), order.indexOf(cap))];
}
