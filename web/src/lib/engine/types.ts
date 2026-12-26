/**
 * PromptPro V4 Engine — Core Types, Schemas & Configuration
 *
 * Pure module: no network calls, no database access, no side effects.
 */

import { z } from "zod";
import type { OptimizationMode } from "../plans.ts";
import { estimateModelCostUsd, getModelForMode } from "../models.ts";

// ── Feature Flag ─────────────────────────────────────────────────────────────

/**
 * V4 engine is disabled by default and enabled only when ENGINE_V4 is "true" or "1".
 */
export function isEngineV4Enabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  const raw = env.ENGINE_V4?.trim().toLowerCase();
  return raw === "true" || raw === "1";
}

// ── Input Size Caps ──────────────────────────────────────────────────────────

export const MAX_CONTEXT_BLOCKS = 10;
export const MAX_CONTEXT_BLOCK_TITLE_LENGTH = 200;
export const MAX_CONTEXT_BLOCK_CONTENT_LENGTH = 4000;
export const MAX_TOTAL_CONTEXT_LENGTH = 12000;
export const MAX_STYLE_LENGTH = 50;
export const MAX_TONE_LENGTH = 50;

export const SHARED_REQUEST_DEADLINE_MS = 25_000;

// ── Task Specification ───────────────────────────────────────────────────────

export const TASK_TYPES = [
  "coding",
  "research",
  "writing",
  "learning",
  "analysis",
  "general",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const COMPLEXITY_LEVELS = ["trivial", "standard", "complex"] as const;

export type ComplexityLevel = (typeof COMPLEXITY_LEVELS)[number];

/** The model sends only the user's words: writing each rule twice made long replies too big. */
export const ConstraintSchema = z.union([
  z.object({ text: z.string().min(1), sourceQuote: z.string().min(1) }),
  z
    .string()
    .min(1)
    .transform((quote) => ({ text: quote, sourceQuote: quote })),
]);

export const MissingItemSchema = z.object({
  item: z.string().min(1),
  essential: z.boolean(),
});

/** Smaller models often send null or omit an empty list; treat both as []. */
function looseArray<T extends z.ZodTypeAny>(item: T) {
  return z
    .array(item)
    .nullish()
    .transform((v) => v ?? []);
}

export const TaskSpecSchema = z.object({
  /** Not asked for in Quick mode */
  intent: z.string().default(""),
  taskType: z.enum(TASK_TYPES),
  complexity: z.enum(COMPLEXITY_LEVELS),
  constraints: z.array(ConstraintSchema),
  facts: looseArray(z.string()),
  outputExpectation: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  missing: looseArray(MissingItemSchema),
  conflicts: looseArray(z.string()),
});

export type TaskSpec = z.infer<typeof TaskSpecSchema>;

// ── Context Blocks & Host Site Adapters ──────────────────────────────────────

export const ContextBlockSchema = z.object({
  title: z.string().max(MAX_CONTEXT_BLOCK_TITLE_LENGTH).default("Context"),
  content: z.string().min(1).max(MAX_CONTEXT_BLOCK_CONTENT_LENGTH),
});

export type ContextBlock = z.infer<typeof ContextBlockSchema>;

export const TARGET_SITES = ["chatgpt", "claude", "gemini"] as const;
export type KnownTargetSite = (typeof TARGET_SITES)[number];
export type TargetSite = KnownTargetSite | "unknown";

export interface HostAdapter {
  site: TargetSite;
  /** Optional formatting notes injected into the compiler prompt (neutral by default). */
  compilerGuidance: string[];
}

const NEUTRAL_GUIDANCE: string[] = [];

export const HOST_ADAPTERS: Record<TargetSite, HostAdapter> = {
  chatgpt: { site: "chatgpt", compilerGuidance: NEUTRAL_GUIDANCE },
  claude: { site: "claude", compilerGuidance: NEUTRAL_GUIDANCE },
  gemini: { site: "gemini", compilerGuidance: NEUTRAL_GUIDANCE },
  unknown: { site: "unknown", compilerGuidance: NEUTRAL_GUIDANCE },
};

export function resolveHostAdapter(site?: string | null): HostAdapter {
  if (!site) return HOST_ADAPTERS.unknown;
  const s = site.toLowerCase().trim();
  if (s.includes("chatgpt") || s.includes("openai")) return HOST_ADAPTERS.chatgpt;
  if (s.includes("claude") || s.includes("anthropic")) return HOST_ADAPTERS.claude;
  if (s.includes("gemini") || s.includes("google")) return HOST_ADAPTERS.gemini;
  return HOST_ADAPTERS.unknown;
}

export interface EngineInput {
  prompt: string;
  mode: OptimizationMode;
  /** Used for every step; defaults to the mode's model */
  model?: string;
  tone?: string | null;
  style?: string | null;
  /** Extension strategy button: enhance | elaborate | cot | concise | role | max */
  strategy?: string | null;
  /** User setting: strip filler from the rewritten prompt */
  noFluff?: boolean;
  /** User setting: shortest prompt that keeps every requirement */
  lowToken?: boolean;
  contextBlocks?: ContextBlock[];
  site?: string | null;
  deadlineMs?: number;
  requestId: string;
}

export function engineModel(input: EngineInput): string {
  return input.model ?? getModelForMode(input.mode);
}

// ── Protect / Restore Types ──────────────────────────────────────────────────

export type PlaceholderType =
  | "code_block"
  | "inline_code"
  | "url"
  | "quoted_string"
  | "pasted_data";

export interface PlaceholderEntry {
  /** Exact placeholder token embedded in `protectedText` */
  token: string;
  id: number;
  type: PlaceholderType;
  language?: string;
  format?: string;
  lineCount: number;
  charCount: number;
  /** Fidelity description visible to the LLM (type, language/format, line count) */
  description: string;
  /** Exact original substring to restore byte-for-byte */
  original: string;
}

export interface ProtectedPrompt {
  protectedText: string;
  entries: PlaceholderEntry[];
  /** Collision-free prefix used for all tokens in this run */
  prefix: string;
}

export interface RestoreResult {
  restoredText: string;
  missingTokens: string[];
  duplicatedTokens: string[];
  leftoverTokens: string[];
}

// ── Validation Types ─────────────────────────────────────────────────────────

export type ValidationRuleCode =
  | "EMPTY_OUTPUT"
  | "INVALID_TASK_SPEC"
  | "INVALID_SOURCE_QUOTE"
  | "PLACEHOLDER_UNRESTORED"
  | "PLACEHOLDER_DUPLICATED"
  | "PLACEHOLDER_LEFTOVER"
  | "CONSTRAINT_NUMBER_DROPPED"
  | "CONSTRAINT_NAME_DROPPED"
  | "CONSTRAINT_NEGATION_DROPPED"
  | "INVENTED_NUMBER"
  | "INVENTED_TECHNOLOGY"
  | "LENGTH_CAP_EXCEEDED"
  | "FILLER_ADDED";

export interface ValidationFailure {
  rule: ValidationRuleCode;
  /** Safe diagnostic description — must NEVER contain user prompt text */
  detail: string;
  count?: number;
}

export interface ValidationResult {
  ok: boolean;
  failures: ValidationFailure[];
  lengthChars: number;
  maxLengthChars: number;
}

// ── Token & Cost Telemetry (no prompt text) ──────────────────────────────────

export interface UsageRecord {
  step: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
  latencyMs: number;
}

export interface EngineRequestTelemetry {
  requestId: string;
  mode: OptimizationMode;
  engine: "v4" | "legacy";
  steps: UsageRecord[];
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalEstimatedCostUsd: number | null;
  totalLatencyMs: number;
  validationFailures: ValidationRuleCode[];
}

export function createUsageRecord(params: {
  step: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}): UsageRecord {
  const inputTokens = Math.max(0, Math.floor(params.inputTokens || 0));
  const outputTokens = Math.max(0, Math.floor(params.outputTokens || 0));
  return {
    step: params.step,
    model: params.model,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd: estimateModelCostUsd(params.model, inputTokens, outputTokens),
    latencyMs: Math.max(0, Math.round(params.latencyMs || 0)),
  };
}

export function summarizeUsage(params: {
  requestId: string;
  mode: OptimizationMode;
  engine: "v4" | "legacy";
  steps: UsageRecord[];
  validationFailures?: ValidationRuleCode[];
}): EngineRequestTelemetry {
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalLatencyMs = 0;
  let allPriced = params.steps.length > 0;
  let costSum = 0;

  for (const s of params.steps) {
    totalInputTokens += s.inputTokens;
    totalOutputTokens += s.outputTokens;
    totalLatencyMs += s.latencyMs;
    if (s.estimatedCostUsd === null) {
      allPriced = false;
    } else {
      costSum += s.estimatedCostUsd;
    }
  }

  return {
    requestId: params.requestId,
    mode: params.mode,
    engine: params.engine,
    steps: params.steps,
    totalInputTokens,
    totalOutputTokens,
    totalTokens: totalInputTokens + totalOutputTokens,
    totalEstimatedCostUsd: allPriced ? Number(costSum.toFixed(8)) : null,
    totalLatencyMs,
    validationFailures: params.validationFailures ?? [],
  };
}

/**
 * Format telemetry as a safe single-line JSON log string.
 * Contains ONLY counts, cost, latency, model IDs, and rule codes — never prompt text.
 */
export function formatUsageLog(telemetry: EngineRequestTelemetry): string {
  return JSON.stringify({
    event: "engine_usage",
    requestId: telemetry.requestId,
    engine: telemetry.engine,
    path: telemetry.engine,
    mode: telemetry.mode,
    inputTokens: telemetry.totalInputTokens,
    outputTokens: telemetry.totalOutputTokens,
    totalTokens: telemetry.totalTokens,
    estimatedCostUsd: telemetry.totalEstimatedCostUsd,
    latencyMs: telemetry.totalLatencyMs,
    steps: telemetry.steps.map((s) => ({
      step: s.step,
      model: s.model,
      in: s.inputTokens,
      out: s.outputTokens,
      costUsd: s.estimatedCostUsd,
      ms: s.latencyMs,
    })),
    validationFailures: telemetry.validationFailures,
  });
}
