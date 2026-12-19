import type { z } from "zod";
import { capStrength, relabelCauses, validateOutput } from "./validate";
import { describeIssues, generatorPrompt, judgePrompt, repairPrompt, type Prompt } from "./prompts";
import { judgeOutput, OUTPUTS, toGeminiSchema, type AiOutcome, type AiRequest, type AnyOutput, type CallMetrics, type CallTrace, type JudgeOutput, type Outputs, type Stage } from "./contract";
import { ModelError, type ModelCall } from "./model";

export interface PipelineDeps {
  generator: ModelCall;
  judge: ModelCall;
  onStage?: (stage: Stage) => void;
  generatorTimeoutMs?: number;
  judgeTimeoutMs?: number;
  models?: { generator: string; judge: string };
}

export const MIN_EVIDENCE: Record<AiRequest["task"], number> = { insights: 5, oracle: 1, challenge: 1, plan: 5, story: 3 };

/** The checks that can stop an answer. The others are advice the person can read but that never block. */
const REQUIRED_CHECKS = ["evidence_support", "citation_validity", "numerical_consistency", "privacy_compliance"] as const;

const UNVERIFIED = "[Candidate withheld here because it did not pass verification]";

/** Rejected drafts travel inside judge and repair prompts; they are cut before anything is shown. */
function redactUnverified(trace: CallTrace[]): CallTrace[] {
  const accepted = trace.find((t) => t.role === "generator" && t.response !== null);
  const lastJudge = trace.findLast((t) => t.role === "judge");
  return trace.map((t) => ({
    ...t,
    prompt: t.prompt
      .replace(/<previous>[\s\S]*<\/previous>/, `<previous>${UNVERIFIED}</previous>`)
      .replace(/<candidate>[\s\S]*<\/candidate>/, (m) => (accepted && t === lastJudge ? m : `<candidate>${UNVERIFIED}</candidate>`)),
  }));
}

class JudgeFailure extends Error {}

/**
 * The Judge is lenient about style and nitpicks, never about fabrication. Only a failed core check, a hard
 * failure, a bad reference or a privacy problem blocks an answer; a PASS that contradicts those is not a pass,
 * and a REPAIR with none of them is only advice.
 */
export function settleVerdict(j: JudgeOutput): JudgeOutput {
  const blocked = REQUIRED_CHECKS.some((c) => !j.checks[c].pass) || j.hardFailures.length + j.invalidReferences.length + j.privacyViolations.length > 0;
  if (j.verdict === "PASS") return blocked ? { ...j, verdict: "REPAIR" } : j;
  if (j.verdict === "REPAIR" && !blocked) return { ...j, verdict: "PASS" };
  return j;
}

const judgeProblems = (j: JudgeOutput) =>
  [...j.hardFailures, ...j.unsupportedClaims.map((c) => `Unsupported: ${c}`), ...j.invalidReferences.map((c) => `Bad reference: ${c}`), ...j.missingCaveats.map((c) => `Missing caveat: ${c}`), j.repairInstructions || j.reason]
    .filter(Boolean)
    .slice(0, 14);

/** The model's own confidence is lowered, never raised, to fit the citations. */
function calibrate(req: AiRequest, output: AnyOutput): AnyOutput {
  if (req.task === "insights") {
    const { insights } = output as Outputs["insights"];
    return { insights: insights.map((i) => ({ ...i, claims: relabelCauses(i.claims, req), strength: capStrength(i.strength, i.evidenceIds, req) })) };
  }
  if (req.task === "oracle" || req.task === "challenge") {
    const o = output as Outputs["oracle"] | Outputs["challenge"];
    return { ...o, claims: relabelCauses(o.claims, req), strength: capStrength(o.strength, o.evidenceIds, req) };
  }
  return output;
}

/**
 * Generate, validate, judge, repair at most once, then deliver or withhold.
 * Every failure path withholds: nothing unverified leaves this function.
 */
export async function runPipeline(req: AiRequest, deps: PipelineDeps): Promise<AiOutcome> {
  const metrics: CallMetrics = { generatorMs: [], judgeMs: [], tokens: 0 };
  const trace: CallTrace[] = [];
  // A real year's worth of evidence (100+ records) takes Gemini well past 40s even with low thinking.
  // 90s gives it real room; a repair cycle (a second generate+judge pass) can then run past the route's
  // own maxDuration=120 on Vercel, so raise that too if repairs start timing out there in practice.
  const { onStage = () => {}, generatorTimeoutMs = 90_000, judgeTimeoutMs = 8_000, models = { generator: "", judge: "" } } = deps;

  if (req.evidence.length < MIN_EVIDENCE[req.task]) {
    return {
      status: "withheld", judge: null, repaired: false, metrics, trace, details: [],
      reason: `There is not enough evidence. This needs at least ${MIN_EVIDENCE[req.task]} usable records and ${req.evidence.length} ${req.evidence.length === 1 ? "is" : "are"} available.`,
    };
  }

  const schema = OUTPUTS[req.task];
  const ask = async (role: CallTrace["role"], prompt: Prompt, shape: z.ZodType, timeoutMs: number) => {
    const entry: CallTrace = { role, model: models[role], ms: 0, system: prompt.system, prompt: prompt.user, response: null };
    trace.push(entry);
    const start = performance.now();
    try {
      const reply = await deps[role](prompt, toGeminiSchema(shape), timeoutMs);
      metrics.tokens += reply.tokens;
      return { text: reply.text, entry };
    } finally {
      entry.ms = Math.round(performance.now() - start);
      (role === "generator" ? metrics.generatorMs : metrics.judgeMs).push(entry.ms);
    }
  };

  /** Returns a structurally and factually valid candidate, or the problems that rule it out. */
  const generate = async (prompt: Prompt) => {
    const { text, entry } = await ask("generator", prompt, schema, generatorTimeoutMs);
    onStage("validating");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { text, output: null, problems: ["The response was not valid JSON."], fatal: false, entry };
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) return { text, output: null, problems: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`), fatal: false, entry };
    const output = parsed.data as AnyOutput;
    const issues = validateOutput(req, output);
    return { text, output: issues.length ? null : calibrate(req, output), problems: describeIssues(issues), fatal: issues.some((i) => i.code === "privacy"), entry };
  };

  const review = async (candidate: AnyOutput): Promise<JudgeOutput> => {
    onStage("judging");
    const { text, entry } = await ask("judge", judgePrompt(req, candidate), judgeOutput, judgeTimeoutMs);
    try {
      const verdict = settleVerdict(judgeOutput.parse(JSON.parse(text)));
      entry.response = text;
      return verdict;
    } catch {
      throw new JudgeFailure();
    }
  };

  const withhold = (reason: string, details: string[], judge: JudgeOutput | null, repaired: boolean): AiOutcome => ({ status: "withheld", reason, details, judge, repaired, metrics, trace: redactUnverified(trace) });

  try {
    onStage("generating");
    let draft = await generate(generatorPrompt(req));
    let verdict = draft.output ? await review(draft.output) : null;
    let repaired = false;

    const privacyBreach = draft.fatal || (req.task === "story" && (verdict?.privacyViolations.length ?? 0) > 0);
    if (privacyBreach) return withhold("The story was withheld because private information appeared in it.", draft.problems, verdict, false);
    if (verdict?.verdict === "ABSTAIN") return withhold("The Judge found too little evidence for a trustworthy answer.", [verdict.reason], verdict, false);

    if (verdict?.verdict !== "PASS") {
      onStage("repairing");
      repaired = true;
      draft = await generate(repairPrompt(req, draft.text, verdict ? judgeProblems(verdict) : draft.problems));
      if (!draft.output) return withhold("The answer failed verification, even after one repair.", draft.problems, verdict, true);
      verdict = await review(draft.output);
      if (verdict.verdict !== "PASS") return withhold("The Judge rejected the answer, even after one repair.", [verdict.reason], verdict, true);
    }
    draft.entry.response = draft.text;
    return { status: "delivered", task: req.task, result: draft.output!, judge: { ...verdict!, repaired }, metrics, trace: redactUnverified(trace) };
  } catch (e) {
    if (e instanceof JudgeFailure) return { status: "unavailable", code: "judge", reason: "The Judge's verdict could not be read, so the answer was withheld.", metrics, trace: redactUnverified(trace) };
    if (e instanceof ModelError) {
      const duringJudge = metrics.judgeMs.length > 0 && metrics.judgeMs.length >= metrics.generatorMs.length;
      return { status: "unavailable", code: e.code, reason: duringJudge ? `Verification was unavailable, so the answer was withheld. ${e.message}` : e.message, metrics, trace: redactUnverified(trace) };
    }
    throw e;
  }
}
