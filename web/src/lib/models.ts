/**
 * PromptPro — Centralized OpenRouter Model Configuration
 *
 * Single source of truth for model selection across /api/optimize and /api/upgrade.
 * Verified against https://openrouter.ai/api/v1/models on 2026-12-23.
 *
 * STATUS:
 *   - quick:    "google/gemma-4-26b-a4b-it:free" — LIVE ($0.00/M in, $0.00/M out)
 *               (override via OPENROUTER_MODEL env var)
 *   - advanced: "anthropic/claude-3.5-sonnet" — DEAD/MISSING on OpenRouter;
 *               kept temporarily pending explicit replacement pick.
 *   - max:      "openai/gpt-4o" — LIVE ($2.50/M in, $10.00/M out)
 */

import type { OptimizationMode } from "./plans";

export const DEFAULT_QUICK_MODEL = "google/gemma-4-26b-a4b-it:free";

export const MODE_MODELS: Record<OptimizationMode, string> = {
  quick: DEFAULT_QUICK_MODEL,
  // TODO(PART-A-1): Replace dead model ID once replacement is approved.
  advanced: "anthropic/claude-3.5-sonnet",
  max: "openai/gpt-4o",
};

/**
 * Resolve the OpenRouter model ID for a given optimization mode.
 * Honors `process.env.OPENROUTER_MODEL` as an override for `quick` mode.
 */
export function getModelForMode(mode: OptimizationMode): string {
  if (mode === "quick") {
    return process.env.OPENROUTER_MODEL || MODE_MODELS.quick;
  }
  return MODE_MODELS[mode] || process.env.OPENROUTER_MODEL || MODE_MODELS.quick;
}
