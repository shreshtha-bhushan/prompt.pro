/**
 * PromptPro — Centralized OpenRouter Model Configuration
 *
 * Single source of truth for model selection across:
 *   - Non-V4 path (/api/optimize, /api/upgrade when ENGINE_V4 is off)
 *   - V4 engine (analyzer / Quick, compiler, ranker)
 *   - /api/autocomplete
 *
 * Pricing snapshot from https://openrouter.ai/api/v1/models (2026-12-23, USD per 1M tokens).
 * Verify catalog presence anytime with: node web/scripts/check-models.ts
 */

import type { OptimizationMode } from "./plans";

export const DEFAULT_AUTOCOMPLETE_MODEL = "openrouter/free";

/** Legacy (non-V4) models per mode */
export const MODE_MODELS: Record<OptimizationMode, string> = {
  quick: "anthropic/claude-haiku-5.5",
  advanced: "anthropic/claude-sonnet-5.6",
  max: "openai/gpt-4o",
};

/** V4 engine models by pipeline role */
export const V4_MODELS = {
  /** Also executes Quick mode (single combined analyze + compile call) */
  analyzer: "anthropic/claude-haiku-5.5",
  compiler: "anthropic/claude-sonnet-5.6",
  /** Distinct model family from compiler for Max-mode candidate ranking */
  ranker: "openai/gpt-5.6-terra",
} as const;

export const AUTOCOMPLETE_MODEL = DEFAULT_AUTOCOMPLETE_MODEL;

/** USD per 1M tokens (input / output) for cost estimation & logging */
export const MODEL_PRICING_PER_MILLION: Record<
  string,
  { input: number; output: number }
> = {
  "anthropic/claude-haiku-5.5": { input: 0.1, output: 0.5 },
  "anthropic/claude-sonnet-5.6": { input: 2.0, output: 10.0 },
  "openai/gpt-4o": { input: 2.5, output: 10.0 },
  "openai/gpt-5.6-terra": { input: 2.0, output: 12.0 },
  "openrouter/free": { input: 0.0, output: 0.0 },
};

/**
 * Resolve the non-V4 OpenRouter model ID for a given optimization mode.
 * NOTE: `process.env.OPENROUTER_MODEL` overrides `quick` mode when set.
 */
export function getModelForMode(mode: OptimizationMode): string {
  if (mode === "quick") {
    return process.env.OPENROUTER_MODEL || MODE_MODELS.quick;
  }
  return MODE_MODELS[mode];
}

/**
 * Resolve the OpenRouter model ID for `/api/autocomplete`.
 * Preserves existing behavior: honors `process.env.OPENROUTER_MODEL` override.
 */
export function getAutocompleteModel(): string {
  return process.env.OPENROUTER_MODEL || AUTOCOMPLETE_MODEL;
}

/**
 * All statically configured model IDs that must exist on OpenRouter.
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
