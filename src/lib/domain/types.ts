/** Core domain model. Everything the product stores or reasons about is typed here. */

export type RecordType =
  | "goal"
  | "journal"
  | "calendar"
  | "expense"
  | "activity"
  | "project"
  | "retrospective"
  | "note"
  | "correction";

export type Mirror = "intended" | "recorded" | "remembered";

export type PrivacySetting = "SHAREABLE" | "PRIVATE_ANALYSIS_ONLY" | "EXCLUDED";

export type Confidence = "high" | "medium" | "low";

/**
 * ready          usable as evidence
 * needs_review   extraction was uncertain; unusable until the person confirms it
 * outside_year   dated outside the reviewed year; kept, but never analysed
 */
export type RecordStatus = "ready" | "needs_review" | "outside_year";

/** Deterministic activity class, assigned by keyword rules in ingest/classify.ts. */
export type ActivityClass =
  | "meeting"
  | "late_work"
  | "focus"
  | "exercise"
  | "learning"
  | "personal"
  | "milestone"
  | "other";

export interface EvidenceRecord {
  /** Stable and never reused: E1, E2, E3... */
  id: string;
  sourceId: string;
  sourceName: string;
  type: RecordType;
  activity: ActivityClass;
  /** ISO yyyy-mm-dd, or null when the source gave none. */
  date: string | null;
  endDate: string | null;
  title: string;
  /** Verbatim source content. Never rewritten by corrections or AI. */
  content: string;
  category: string | null;
  amount: number | null;
  /** Hours. */
  duration: number | null;
  privacy: PrivacySetting;
  confidence: Confidence;
  status: RecordStatus;
  /** Plain-language reasons behind a lowered confidence or status. */
  notes: string[];
  /** For corrections: the insight the person was challenging. */
  insightId?: string;
}

export interface RejectedRow {
  row: number;
  reason: string;
  raw: string;
}

export interface SourceFile {
  id: string;
  name: string;
  type: RecordType;
  demo: boolean;
  importedAt: string;
  recordCount: number;
  rejected: RejectedRow[];
  warnings: string[];
}

export type Strength = "strong" | "moderate" | "thin";

export interface Claim {
  text: string;
  kind: "observation" | "interpretation" | "unknown";
  evidenceIds: string[];
}

export type InsightCategory =
  | "reconciliation"
  | "pattern"
  | "turning_point"
  | "blind_spot"
  | "achievement"
  | "blocker";

export interface QuestSeed {
  objective: string;
  firstAction: string;
  successIndicator: string;
}

export interface InsightBody {
  title: string;
  category: InsightCategory;
  explanation: string;
  claims: Claim[];
  evidenceIds: string[];
  period: string;
  strength: Strength;
  caveats: string[];
  alternativeExplanation: string;
  contextQuestion: string | null;
  mirrors: Record<Mirror, string | null>;
  quest: QuestSeed;
}

export interface InsightRevision {
  title: string;
  explanation: string;
  whatChanged: string;
  claims: Claim[];
  evidenceIds: string[];
  strength: Strength;
  caveats: string[];
}

export interface Insight extends InsightBody {
  id: string;
  judge: JudgeReport;
  sealed: boolean;
  /** The original stays untouched above; revisions are appended. */
  revisions: { id: string; context: string; correctionId: string; judge: JudgeReport; body: InsightRevision }[];
}

export const JUDGE_CHECKS = [
  "evidence_support",
  "citation_validity",
  "numerical_consistency",
  "uncertainty_calibration",
  "privacy_compliance",
  "relevance",
  "internal_consistency",
  "usefulness",
] as const;
export type JudgeCheck = (typeof JUDGE_CHECKS)[number];

export interface JudgeReport {
  verdict: "PASS" | "REPAIR" | "ABSTAIN";
  checks: Record<JudgeCheck, { pass: boolean; note: string }>;
  hardFailures: string[];
  unsupportedClaims: string[];
  invalidReferences: string[];
  privacyViolations: string[];
  missingCaveats: string[];
  repairInstructions: string;
  reason: string;
  repaired: boolean;
}

/** A number computed by code. Citable by the AI as S1, S2... */
export interface Fact {
  id: string;
  key: string;
  label: string;
  value: number;
  unit: string;
  month: number | null;
}

export const CONTROLS = ["meeting", "late_work", "exercise", "spending", "learning", "personal"] as const;
export type Control = (typeof CONTROLS)[number];

/** One choice taken at one stop on the trail. The changes are percent, per control, for that month only. */
export interface TrailPick {
  id: string;
  label: string;
  changes: Partial<Record<Control, number>>;
}

export interface SimulationInput {
  /** Percent change per control, -80..100. */
  changes: Record<Control, number>;
  /** Percent of freed hours moved into focused work, 0..100. */
  reinvest: number;
  /** When on, the fork month's meeting hours are capped at the typical month. */
  branch: "recorded" | "alternative";
  /** Choices made on the trail, by month number. A month with no pick is lived as recorded. */
  picks?: Record<number, TrailPick>;
  /** True once the player has reached the end of the trail. */
  finished?: boolean;
}

export const STATS = ["energy", "focus", "wealth", "health", "relationships", "craft"] as const;
export type StatKey = (typeof STATS)[number];
export type StatBasis = "OBSERVED" | "SELF-REPORTED" | "INTERPRETED" | "SIMULATED" | "UNKNOWN";

export interface CharacterStat {
  key: StatKey;
  name: string;
  basis: StatBasis;
  /** 0..100 for the bar, or null when unknown. */
  level: number | null;
  display: string;
  explanation: string;
  evidenceIds: string[];
}

export interface Quest {
  id: string;
  objective: string;
  reason: string;
  priority: "high" | "medium" | "low";
  firstAction: string;
  targetDate: string;
  successIndicator: string;
  origin: { kind: "insight" | "plan"; id: string; label: string };
  evidenceIds: string[];
  done: boolean;
}

export const PLAN_SECTIONS = [
  "priority",
  "continue",
  "reduce",
  "skill",
  "goal",
  "risk",
  "milestone",
  "warning",
  "success",
  "thirty_day",
] as const;
export type PlanSection = (typeof PLAN_SECTIONS)[number];

export interface PlanItemBody {
  section: PlanSection;
  title: string;
  detail: string;
  /** Factual reason; numerically validated. */
  reason: string;
  basis: "evidence" | "goal" | "assumption";
  evidenceIds: string[];
  when: string | null;
}
export interface PlanItem extends PlanItemBody {
  id: string;
  state: "proposed" | "accepted";
  edited: boolean;
}
export interface NextYearPlan {
  items: PlanItem[];
  caveats: string[];
  judge: JudgeReport;
  stale: boolean;
}

export const STORY_SECTIONS = [
  "opening",
  "achievements",
  "turning_points",
  "patterns",
  "lessons",
  "milestones",
  "intentions",
] as const;
export type StorySectionKind = (typeof STORY_SECTIONS)[number];

export interface StorySectionBody {
  kind: StorySectionKind;
  heading: string;
  text: string;
  evidenceIds: string[];
}
export interface ShareableStory {
  sections: (StorySectionBody & { included: boolean; edited: boolean })[];
  judge: JudgeReport;
  receipt: { included: number; withheldPrivate: number; withheldSealed: number; neverSent: number };
  approved: boolean;
}

export type StateAction =
  | { type: "challenge_insight"; insightId: string; context: string }
  | { type: "add_context"; text: string }
  | { type: "exclude_record"; recordId: string }
  | { type: "set_assumption"; control: Control; value: number }
  | { type: "select_branch"; branch: SimulationInput["branch"] }
  | { type: "generate_quest"; insightId: string }
  | { type: "set_priority"; text: string }
  | { type: "seal"; target: string }
  | { type: "unseal"; target: string };

export interface OracleTurn {
  id: string;
  question: string;
  source: "calculated" | "ai" | "action" | "withheld" | "unavailable";
  answer: string;
  claims: Claim[];
  evidenceIds: string[];
  facts: Fact[];
  strength: Strength | null;
  caveats: string[];
  nextAction: string | null;
  judge: JudgeReport | null;
  action: StateAction | null;
  actionState: "none" | "proposed" | "applied" | "rejected";
}

export interface MemoryGuess {
  demanding: number | null;
  commitment: ActivityClass | null;
  spending: number | null;
  strongest: number | null;
  achievement: string;
  revealed: boolean;
}

export interface Metrics {
  calls: number;
  pass: number;
  repaired: number;
  abstain: number;
  failed: number;
  generatorMs: number[];
  judgeMs: number[];
  tokens: number;
}

export type AnswerLanguage = "auto" | "en" | "hi" | "hinglish";

export interface Workspace {
  version: 1;
  mode: "personal" | "team";
  year: number;
  title: string;
  priorities: string[];
  defaultPrivacy: PrivacySetting;
  consentAt: string | null;
  language: AnswerLanguage;
  nextEvidence: number;
  sources: SourceFile[];
  records: EvidenceRecord[];
  insights: Insight[];
  insightsStale: boolean;
  insightsNotice: string | null;
  selfReports: Partial<Record<StatKey, number>>;
  /** "stat:wealth", "month:3" */
  seals: string[];
  memory: MemoryGuess;
  simulation: SimulationInput;
  quests: Quest[];
  plan: NextYearPlan | null;
  story: ShareableStory | null;
  oracle: OracleTurn[];
  metrics: Metrics;
}
