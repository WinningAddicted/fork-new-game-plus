import { z } from "zod";
import { JUDGE_CHECKS, PLAN_SECTIONS, STORY_SECTIONS } from "@/lib/domain/types";

/** Bump to invalidate cached AI results after a prompt or schema change. */
export const PROMPT_VERSION = "2026-12-a";

export const AI_LIMITS = { evidence: 90, facts: 160, excerpt: 600, ask: 1500, bodyBytes: 250_000, outputChars: 24_000 };

const id = z.string().regex(/^E\d{1,6}$/);
const factId = z.string().regex(/^S-[a-z0-9_-]{1,60}$/);
const short = z.string().trim().min(1).max(240);
const long = z.string().trim().min(1).max(1800);
const ids = z.array(z.string().max(70)).max(20);
const strength = z.enum(["strong", "moderate", "thin"]);

const claim = z.object({ text: z.string().trim().min(1).max(600), kind: z.enum(["observation", "interpretation", "unknown"]), evidenceIds: ids });
const claims = z.array(claim).min(1).max(8);
const caveats = z.array(z.string().trim().min(1).max(400)).max(5);

/* ---------- Requests ---------- */

export const evidenceInput = z.strictObject({
  id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  type: z.enum(["goal", "journal", "calendar", "expense", "activity", "project", "retrospective", "note", "correction"]),
  mirror: z.enum(["intended", "recorded", "remembered"]),
  source: z.string().max(200),
  title: z.string().max(200),
  content: z.string().max(AI_LIMITS.excerpt + 1),
  amount: z.number().nullable(),
  hours: z.number().nullable(),
  // EXCLUDED is not a legal value, so an excluded record fails the request outright.
  privacy: z.enum(["SHAREABLE", "PRIVATE_ANALYSIS_ONLY"]),
});
export type EvidenceInput = z.infer<typeof evidenceInput>;

export const factInput = z.strictObject({ id: factId, key: z.string().max(60), label: z.string().max(200), value: z.number(), unit: z.string().max(20), month: z.number().int().min(1).max(12).nullable() });

export const TASKS = ["insights", "oracle", "challenge", "plan", "story"] as const;
export type Task = (typeof TASKS)[number];

export const aiRequest = z
  .strictObject({
    task: z.enum(TASKS),
    consent: z.literal(true),
    language: z.enum(["auto", "en", "hi", "hinglish"]),
    mode: z.enum(["personal", "team"]),
    year: z.number().int().min(1990).max(2100),
    evidence: z.array(evidenceInput).max(AI_LIMITS.evidence),
    facts: z.array(factInput).max(AI_LIMITS.facts),
    ask: z.string().max(AI_LIMITS.ask),
    history: z.array(z.strictObject({ question: z.string().max(600), answer: z.string().max(1000) })).max(3),
    insight: z.strictObject({ id: z.string().max(40), title: z.string().max(240), explanation: z.string().max(1800) }).nullable(),
    insights: z.array(z.strictObject({ id: z.string().max(40), title: z.string().max(240) })).max(12),
    priorities: z.array(z.string().max(200)).max(8),
  })
  .superRefine((r, ctx) => {
    if (r.task === "story" && r.evidence.some((e) => e.privacy !== "SHAREABLE")) ctx.addIssue({ code: "custom", message: "Story requests accept SHAREABLE evidence only." });
    if (r.task === "challenge" && !r.insight) ctx.addIssue({ code: "custom", message: "A challenge needs an insight." });
    if (new Set(r.evidence.map((e) => e.id)).size !== r.evidence.length) ctx.addIssue({ code: "custom", message: "Duplicate evidence IDs." });
  });
export type AiRequest = z.infer<typeof aiRequest>;

/* ---------- Generator output ---------- */

const insight = z.object({
  title: short,
  category: z.enum(["reconciliation", "pattern", "turning_point", "blind_spot", "achievement", "blocker"]),
  explanation: long,
  claims,
  evidenceIds: ids.min(1),
  period: z.string().max(80),
  strength,
  caveats: caveats.min(1),
  alternativeExplanation: z.string().trim().min(1).max(600),
  contextQuestion: z.string().max(300).nullable(),
  mirrors: z.object({ intended: z.string().max(400).nullable(), recorded: z.string().max(400).nullable(), remembered: z.string().max(400).nullable() }),
  quest: z.object({ objective: short, firstAction: short, successIndicator: short }),
});

export const OUTPUTS = {
  insights: z.object({ insights: z.array(insight).min(1).max(8) }),
  oracle: z.object({
    answer: long,
    insufficient: z.boolean(),
    claims,
    evidenceIds: ids,
    strength,
    caveats,
    nextAction: z.string().max(300).nullable(),
    action: z
      .object({
        type: z.enum(["challenge_insight", "add_context", "exclude_record", "set_assumption", "select_branch", "generate_quest", "set_priority", "seal", "unseal"]),
        target: z.string().max(80),
        value: z.number().nullable(),
        text: z.string().max(1000).nullable(),
      })
      .nullable(),
  }),
  challenge: z.object({ title: short, explanation: long, whatChanged: long, claims, evidenceIds: ids.min(1), strength, caveats }),
  plan: z.object({
    items: z
      .array(
        z.object({
          section: z.enum(PLAN_SECTIONS),
          title: short,
          detail: z.string().trim().min(1).max(500),
          reason: z.string().trim().min(1).max(500),
          basis: z.enum(["evidence", "goal", "assumption"]),
          evidenceIds: ids,
          when: z.string().max(60).nullable(),
        }),
      )
      .min(8)
      .max(34),
    caveats: caveats.min(1),
  }),
  story: z.object({ sections: z.array(z.object({ kind: z.enum(STORY_SECTIONS), heading: short, text: long, evidenceIds: ids })).min(2).max(7) }),
} as const;
export type Outputs = { [T in Task]: z.infer<(typeof OUTPUTS)[T]> };
export type AnyOutput = Outputs[Task];

/* ---------- Judge output ---------- */

const check = z.object({ pass: z.boolean(), note: z.string().max(400) });
const list = z.array(z.string().max(500)).max(12);

export const judgeOutput = z.object({
  verdict: z.enum(["PASS", "REPAIR", "ABSTAIN"]),
  checks: z.object(Object.fromEntries(JUDGE_CHECKS.map((c) => [c, check])) as Record<(typeof JUDGE_CHECKS)[number], typeof check>),
  hardFailures: list,
  unsupportedClaims: list,
  invalidReferences: list,
  privacyViolations: list,
  missingCaveats: list,
  repairInstructions: z.string().max(1500),
  reason: z.string().max(800),
});
export type JudgeOutput = z.infer<typeof judgeOutput>;

/** Gemini accepts a subset of JSON Schema; length limits stay enforced by zod after the call. */
export function toGeminiSchema(schema: z.ZodType): object {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node)
        .filter(([k, v]) => !["$schema", "pattern", "minLength", "maxLength"].includes(k) || typeof v === "object")
        .map(([k, v]) => [k, strip(v)]),
    );
  };
  return strip(z.toJSONSchema(schema)) as object;
}

/* ---------- Response stream ---------- */

export interface CallMetrics {
  generatorMs: number[];
  judgeMs: number[];
  tokens: number;
}

/** The real exchange with Gemini, shown to the person on request. */
export interface CallTrace {
  role: "generator" | "judge";
  model: string;
  ms: number;
  system: string;
  prompt: string;
  /** Null when the response was not verified, so unverified text is never displayed. */
  response: string | null;
}

export type Stage = "generating" | "validating" | "judging" | "repairing";

export type AiOutcome<T extends Task = Task> =
  | { status: "delivered"; task: T; result: Outputs[T]; judge: JudgeOutput & { repaired: boolean }; metrics: CallMetrics; trace: CallTrace[] }
  | { status: "withheld"; reason: string; details: string[]; judge: JudgeOutput | null; repaired: boolean; metrics: CallMetrics; trace: CallTrace[] }
  | { status: "unavailable"; code: string; reason: string; metrics: CallMetrics; trace: CallTrace[] };

export type StreamEvent = { stage: Stage } | { outcome: AiOutcome };
