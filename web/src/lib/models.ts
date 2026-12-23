/**
 * PromptPro — Centralized OpenRouter Model Configuration
 *
 * Single source of truth for model selection across:
 *   - Non-V4 path (/api/optimize, /api/upgrade when ENGINE_V4 is off)
 *   - V4 engine (analyzer / Quick, compiler, ranker)
 *   - /api/autocomplete
 *
 * TEMPORARY OVERRIDE:
 *   Set `TEMP_SINGLE_MODEL_OVERRIDE = null` below to switch all 6 slots back
 *   to the paid model picks in one place.
 *
 * OPENROUTER_MODEL env var:
 *   - Does NOT override quick/advanced/max/analyzer/compiler/ranker.
 *   - Used only by /api/autocomplete (which is disabled in dev unless
 *     AUTOCOMPLETE_ENABLED=true).
 *
 * Pricing snapshot from https://openrouter.ai/api/v1/models (2026-12-23, USD per 1M tokens).
 * Verify catalog presence anytime with: node web/scripts/check-models.ts
 */

import type { OptimizationMode } from "./plans";

/**
 * Single switch for temporary free-model testing.
 * Set to `null` to restore PAID_MODE_MODELS and PAID_V4_MODELS immediately.
 */
export const TEMP_SINGLE_MODEL_OVERRIDE: string | null =
  "google/gemma-4-31b-it:free";

export const DEFAULT_AUTOCOMPLETE_MODEL = "openrouter/free";

/** Token caps applied across OpenRouter optimization requests */
export const DEFAULT_MAX_TOKENS = 1024;
export const HARD_MAX_TOKENS_CAP = 4096;

export function capMaxTokens(requested?: number): number {
  if (typeof requested !== "number" || !Number.isFinite(requested) || requested <= 0) {
    return DEFAULT_MAX_TOKENS;
  }
  return Math.min(Math.floor(requested), HARD_MAX_TOKENS_CAP);
}

/**
 * Size `max_tokens` proportionally to input character length so short prompts
 * stay tightly capped while long prompts (up to 10,000 chars ≈ ~2,850 tokens)
 * are not silently truncated at the 1024 default.
 */
export function sizeMaxTokensForInput(
  inputChars: number,
  options?: { extraBudget?: number; multiplier?: number; lowToken?: boolean }
): number {
  const chars = Math.max(0, Number.isFinite(inputChars) ? inputChars : 0);
  const multiplier = options?.multiplier ?? 1.25;
  const extraBudget = options?.extraBudget ?? 512;
  const estimatedInputTokens = Math.ceil(chars / 3.5);
  const desired = Math.ceil(estimatedInputTokens * multiplier) + extraBudget;
  const floor = options?.lowToken ? 768 : DEFAULT_MAX_TOKENS;
  return capMaxTokens(Math.max(floor, desired));
}

/** Approved paid picks (restored when TEMP_SINGLE_MODEL_OVERRIDE is null) */
export const PAID_MODE_MODELS: Record<OptimizationMode, string> = {
  quick: "anthropic/claude-haiku-5.5",
  advanced: "anthropic/claude-sonnet-5.6",
  max: "openai/gpt-4o",
};

export const PAID_V4_MODELS = {
  analyzer: "anthropic/claude-haiku-5.5",
  compiler: "anthropic/claude-sonnet-5.6",
  ranker: "openai/gpt-5.6-terra",
} as const;

/** Active non-V4 models per mode */
export const MODE_MODELS: Record<OptimizationMode, string> =
  TEMP_SINGLE_MODEL_OVERRIDE
    ? {
        quick: TEMP_SINGLE_MODEL_OVERRIDE,
        advanced: TEMP_SINGLE_MODEL_OVERRIDE,
        max: TEMP_SINGLE_MODEL_OVERRIDE,
      }
    : PAID_MODE_MODELS;

/** Active V4 engine models by pipeline role */
export const V4_MODELS: {
  readonly analyzer: string;
  readonly compiler: string;
  readonly ranker: string;
} = TEMP_SINGLE_MODEL_OVERRIDE
  ? {
      analyzer: TEMP_SINGLE_MODEL_OVERRIDE,
      compiler: TEMP_SINGLE_MODEL_OVERRIDE,
      ranker: TEMP_SINGLE_MODEL_OVERRIDE,
    }
  : PAID_V4_MODELS;

export const AUTOCOMPLETE_MODEL = DEFAULT_AUTOCOMPLETE_MODEL;

/** USD per 1M tokens (input / output) for cost estimation & logging */
export const MODEL_PRICING_PER_MILLION: Record<
  string,
  { input: number; output: number }
> = {
  "google/gemma-4-31b-it:free": { input: 0.0, output: 0.0 },
  "anthropic/claude-haiku-5.5": { input: 0.1, output: 0.5 },
  "anthropic/claude-sonnet-5.6": { input: 2.0, output: 10.0 },
  "openai/gpt-4o": { input: 2.5, output: 10.0 },
  "openai/gpt-5.6-terra": { input: 2.0, output: 12.0 },
  "openrouter/free": { input: 0.0, output: 0.0 },
};

/**
 * Resolve the non-V4 OpenRouter model ID for a given optimization mode.
 * Intentionally ignores `process.env.OPENROUTER_MODEL`.
 */
export function getModelForMode(mode: OptimizationMode): string {
  return MODE_MODELS[mode];
}

/**
 * Resolve the OpenRouter model ID for `/api/autocomplete`.
 */
export function getAutocompleteModel(): string {
  return process.env.OPENROUTER_MODEL || AUTOCOMPLETE_MODEL;
}

/**
 * Autocomplete shares free-tier quota, so it is disabled by default outside
 * production unless AUTOCOMPLETE_ENABLED=true. In production it stays enabled
 * unless AUTOCOMPLETE_ENABLED=false.
 */
export function isAutocompleteEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  const flag = env.AUTOCOMPLETE_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0") return false;
  if (flag === "true" || flag === "1") return true;
  return env.NODE_ENV === "production";
}

/**
 * All active configured model IDs that must exist on OpenRouter.
 */
export function getAllConfiguredModelIds(): string[] {
  return Array.from(
    new Set([
      ...Object.values(MODE_MODELS),
      ...Object.values(V4_MODELS),
      AUTOCOMPLETE_MODEL,
    ])
  );
}

/**
 * Estimate request cost in USD from token counts and known catalog pricing.
 * Returns null when the model is not in the static pricing table.
 */
export function estimateModelCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number | null {
  const pricing = MODEL_PRICING_PER_MILLION[model];
  if (!pricing) return null;
  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * pricing.input +
    (Math.max(0, outputTokens) / 1_000_000) * pricing.output;
  return Number(cost.toFixed(8));
}
