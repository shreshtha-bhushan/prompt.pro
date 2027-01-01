/**
 * PromptPro — Centralized OpenRouter Model Configuration
 *
 * Single source of truth for model selection across:
 *   - /api/upgrade and /api/optimize, with ENGINE_V4 on or off (MODEL_SLOTS)
 *   - /api/autocomplete
 *
 * MODEL_OVERRIDE env var:
 *   - When unset/empty: uses MODEL_SLOTS below.
 *   - When set (e.g. `MODEL_OVERRIDE=google/gemma-4-31b-it:free` in .env.local):
 *     overrides the model in every slot. The token limits still apply.
 *
 * OPENROUTER_MODEL env var:
 *   - Does NOT override any slot.
 *   - Used only by /api/autocomplete (which is disabled in dev unless
 *     AUTOCOMPLETE_ENABLED=true).
 *
 * Pricing snapshot from https://openrouter.ai/api/v1/models (2026-12-23, USD per 1M tokens).
 * Verify catalog presence anytime with: node web/scripts/check-models.ts
 */

import type { OptimizationMode, PlanTier } from "./plans";

export const DEFAULT_AUTOCOMPLETE_MODEL = "openrouter/free";

/** Token caps applied across OpenRouter optimization requests */
export const DEFAULT_MAX_TOKENS = 1024;
export const HARD_MAX_TOKENS_CAP = 8192;

export function capMaxTokens(requested?: number): number {
  if (typeof requested !== "number" || !Number.isFinite(requested) || requested <= 0) {
    return DEFAULT_MAX_TOKENS;
  }
  return Math.min(Math.floor(requested), HARD_MAX_TOKENS_CAP);
}

/**
 * Prompt length for sizeMaxTokensForInput(). English has about 3.5 characters per
 * token, but Chinese, Japanese, Hindi and other non-Latin scripts have about one, so
 * those characters count 3.5 times.
 */
export function promptLengthForTokens(...texts: string[]): number {
  let length = 0;
  for (const text of texts) {
    const nonLatin = text.match(/[^\u0000-\u024F\u2000-\u206F]/g)?.length ?? 0;
    length += text.length + nonLatin * 2.5;
  }
  return Math.ceil(length);
}

export function estimateTokens(...texts: string[]): number {
  return Math.ceil(promptLengthForTokens(...texts) / 3.5);
}

/**
 * Size `max_tokens` proportionally to input character length so short prompts
 * stay tightly capped while long prompts (up to 10,000 chars ≈ ~2,850 tokens)
 * are not silently truncated at the 1024 default. Measure with promptLengthForTokens().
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

/** How much a model thinks before it answers. OpenRouter bills thinking as output. */
export type ThinkingEffort = "none" | "minimal" | "low";

/** Output tokens to add for thinking, on top of what the answer needs */
const THINKING_ROOM: Record<ThinkingEffort, number> = { none: 0, minimal: 512, low: 1024 };

export interface ModelSlot {
  model: string;
  effort: ThinkingEffort;
  /** Prompt plus context, estimated. A larger request is refused before credits are taken. */
  maxInputTokens: number;
  /** Limit for each model call, thinking included */
  maxOutputTokens: number;
}

const EMBER = "meta/muse-ember";

/**
 * One slot per plan and mode. `max` is the plan shown to users as Ultra.
 *
 * The limits set the worst-case margin, checked in eval/__tests__/margins.test.ts:
 * change a model or a limit here and run the tests before shipping it.
 */
export const MODEL_SLOTS = {
  free: {
    quick: { model: EMBER, effort: "minimal", maxInputTokens: 700, maxOutputTokens: 1400 },
    advanced: { model: EMBER, effort: "low", maxInputTokens: 3000, maxOutputTokens: 5000 },
  },
  plus: {
    quick: { model: EMBER, effort: "minimal", maxInputTokens: 700, maxOutputTokens: 2000 },
    advanced: { model: EMBER, effort: "low", maxInputTokens: 3000, maxOutputTokens: 5000 },
  },
  max: {
    quick: { model: EMBER, effort: "minimal", maxInputTokens: 700, maxOutputTokens: 1400 },
    advanced: { model: EMBER, effort: "low", maxInputTokens: 4000, maxOutputTokens: 4400 },
    max: { model: EMBER, effort: "low", maxInputTokens: 5000, maxOutputTokens: 5300 },
  },
} satisfies Record<PlanTier, Partial<Record<OptimizationMode, ModelSlot>>>;

/** A mode the plan does not include (an admin's request) uses the top plan's slot. */
export function getModelSlot(
  tier: PlanTier,
  mode: OptimizationMode,
  env: Record<string, string | undefined> = process.env
): ModelSlot {
  const slots: Partial<Record<OptimizationMode, ModelSlot>> = MODEL_SLOTS[tier];
  const slot = slots[mode] ?? MODEL_SLOTS.max[mode];
  return { ...slot, model: getModelOverride(env) ?? slot.model };
}

/** The request limits for one call: thinking level, and room for it within the slot's cap. */
export function slotCallLimits(
  slot: ModelSlot,
  requestedTokens?: number,
  env: Record<string, string | undefined> = process.env
): { max_tokens: number; reasoning?: { effort: ThinkingEffort } } {
  const wanted = capMaxTokens(requestedTokens);
  // An override model may not accept this slot's thinking level
  if (getModelOverride(env)) return { max_tokens: Math.min(wanted, slot.maxOutputTokens) };
  return {
    max_tokens: Math.min(wanted + THINKING_ROOM[slot.effort], slot.maxOutputTokens),
    reasoning: { effort: slot.effort },
  };
}

/** Scores eval results. Not used by the app. */
export const EVAL_JUDGE_MODEL = "openai/gpt-5.6-terra";

/**
 * Tried once when a model's provider is rate-limited or down. Each one is from a
 * different provider at a similar or lower price. Their reasoning is set in
 * REASONING_SETTINGS.
 */
export const FALLBACK_MODELS: Record<string, string> = {
  [EMBER]: "openai/gpt-6-luna",
};

/** No fallback under MODEL_OVERRIDE: it asks for one specific model. */
export function getFallbackModel(
  model: string,
  env: Record<string, string | undefined> = process.env
): string | null {
  return getModelOverride(env) ? null : (FALLBACK_MODELS[model] ?? null);
}

export const AUTOCOMPLETE_MODEL = DEFAULT_AUTOCOMPLETE_MODEL;

/** USD per 1M tokens (input / output) for cost estimation & logging */
export const MODEL_PRICING_PER_MILLION: Record<
  string,
  { input: number; output: number }
> = {
  "google/gemma-4-31b-it:free": { input: 0.0, output: 0.0 },
  "nvidia/nemotron-3.5-super-vl:free": { input: 0.0, output: 0.0 },
  "nvidia/nemotron-3.5-lightning:free": { input: 0.0, output: 0.0 },
  "meta/muse-ember": { input: 0.1, output: 0.5 },
  "openai/gpt-6-luna": { input: 0.1, output: 0.5 },
  "anthropic/claude-haiku-5.5": { input: 0.1, output: 0.5 },
  "anthropic/claude-sonnet-5.6": { input: 2.0, output: 10.0 },
  "openai/gpt-4o": { input: 2.5, output: 10.0 },
  "openai/gpt-4o-mini": { input: 0.15, output: 0.6 },
  "openai/gpt-5.6-terra": { input: 2.0, output: 12.0 },
  "openrouter/free": { input: 0.0, output: 0.0 },
};

/**
 * Models verified to accept `reasoning: { enabled: false }` on OpenRouter.
 * Restricting this allowlist avoids HTTP 400 on mandatory-reasoning endpoints
 * and avoids changing behavior on paid picks.
 */
export const MODELS_WITH_REASONING_DISABLED: ReadonlySet<string> = new Set([
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3.5-lightning:free",
]);

export function shouldDisableReasoning(model: string): boolean {
  return MODELS_WITH_REASONING_DISABLED.has(model);
}

/** Models whose providers accept a JSON schema (checked 2026-12-26). Others may refuse the request. */
const STRICT_JSON_MODELS: ReadonlySet<string> = new Set([EMBER, "openai/gpt-6-luna"]);

export function supportsStrictJson(model: string): boolean {
  return STRICT_JSON_MODELS.has(model);
}

/**
 * How much a model may reason, and how many tokens that needs on top of the answer.
 * OpenRouter counts reasoning against `max_tokens`, so without this a short limit is
 * used up before the answer is finished. Requests that set `reasoning` ignore this.
 */
const REASONING_SETTINGS: Record<
  string,
  { effort: ThinkingEffort; extraTokens: number }
> = {
  // Reasoning cannot be turned off for this model, and its default is the highest level
  [EMBER]: { effort: "low", extraTokens: 1024 },
  "openai/gpt-6-luna": { effort: "none", extraTokens: 0 },
  // Reasoning cannot be turned off for this model
  "anthropic/claude-sonnet-5.6": { effort: "low", extraTokens: 2048 },
  // Ranks and judges with a very short answer, and reasons by default
  "openai/gpt-5.6-terra": { effort: "none", extraTokens: 0 },
};

export function getReasoningSettings(
  model: string
): { effort: ThinkingEffort; extraTokens: number } | null {
  return REASONING_SETTINGS[model] ?? null;
}

/**
 * Optional single-model override via `MODEL_OVERRIDE` env var.
 * Returns null when unset/blank so paid picks are used.
 */
export function getModelOverride(
  env: Record<string, string | undefined> = process.env
): string | null {
  const raw = env.MODEL_OVERRIDE?.trim();
  return raw ? raw : null;
}

/**
 * The model for a mode when no plan is known (evals, and the engine's default).
 * Honors `MODEL_OVERRIDE` when set; intentionally ignores `OPENROUTER_MODEL`.
 */
export function getModelForMode(
  mode: OptimizationMode,
  env: Record<string, string | undefined> = process.env
): string {
  return getModelSlot("max", mode, env).model;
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
 * All configured model IDs (paid picks, autocomplete, plus MODEL_OVERRIDE if set)
 * that must exist on OpenRouter.
 */
export function getAllConfiguredModelIds(
  env: Record<string, string | undefined> = process.env
): string[] {
  const override = getModelOverride(env);
  return Array.from(
    new Set([
      ...Object.values(MODEL_SLOTS).flatMap((slots) =>
        Object.values(slots).map((slot: ModelSlot) => slot.model)
      ),
      EVAL_JUDGE_MODEL,
      ...Object.values(FALLBACK_MODELS),
      AUTOCOMPLETE_MODEL,
      ...(override ? [override] : []),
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
