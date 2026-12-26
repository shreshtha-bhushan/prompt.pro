/**
 * Margin maths for model choice. Prices and credits come from PLAN_CONFIG.
 * Fee and infrastructure figures are assumptions; edit them when real bills exist.
 */
import { MODEL_PRICING_PER_MILLION, MODEL_SLOTS, type ModelSlot } from "../src/lib/models.ts";
import { CREDIT_COSTS, PLAN_CONFIG, type OptimizationMode } from "../src/lib/plans.ts";

/** Tokens of our own instructions in each step, rounded up from measured runs */
const INSTRUCTIONS = { quick: 900, analyze: 450, compile: 800, rank: 600 };
const RANK_OUTPUT_TOKENS = 512 + 1024;

/**
 * The most one upgrade can cost: full-size input, every call at its output limit, always a repair.
 * The older engine only steps in where no repair ran, and costs less than one.
 */
export function worstCaseRunCost(slot: ModelSlot, mode: OptimizationMode): number {
  const price = MODEL_PRICING_PER_MILLION[slot.model];
  if (!price) throw new Error(`No price for ${slot.model}`);
  const { maxInputTokens: input, maxOutputTokens: output } = slot;
  const call = (inTokens: number, outTokens: number) =>
    (inTokens * price.input + outTokens * price.output) / 1e6;

  if (mode === "quick") {
    return (
      call(INSTRUCTIONS.quick + input, output) +
      call(INSTRUCTIONS.compile + input + output, output)
    );
  }
  const analyze = call(INSTRUCTIONS.analyze + input, output);
  const compile = call(INSTRUCTIONS.compile + input + output, output);
  const repair = call(INSTRUCTIONS.compile + input + 2 * output, output);
  if (mode === "advanced") return analyze + compile + repair;
  const rank = call(INSTRUCTIONS.rank + input + 4 * output, Math.min(RANK_OUTPUT_TOKENS, output));
  return analyze + 3 * compile + Math.max(repair, rank);
}

/** The worst-case cost per mode for a plan, from its slots */
export function planRunCosts(plan: keyof typeof MODEL_SLOTS) {
  const costs: Partial<Record<OptimizationMode, number>> = {};
  for (const [mode, slot] of Object.entries(MODEL_SLOTS[plan]) as [OptimizationMode, ModelSlot][]) {
    costs[mode] = worstCaseRunCost(slot, mode);
  }
  return costs;
}

export const ASSUMPTIONS = {
  /** OpenRouter's fee on credit purchases */
  openRouterFee: 0.055,
  /** Whop 2.7% + 1.5% international card + 1% conversion + 0.5% billing (the last is unconfirmed) */
  paymentRate: 0.057,
  paymentFixedUsd: 0.3,
  infraUsd: { plus: 0.2, max: 0.5 },
};

export interface PlanMargin {
  plan: "plus" | "max";
  /** The mode that costs most per credit, so using it for everything is the worst case */
  worstMode: OptimizationMode;
  aiUsd: number;
  marginUsd: number;
  marginPct: number;
}

/** Worst case: the subscriber spends every credit on the mode that costs most per credit. */
export function worstCaseMargin(
  plan: "plus" | "max",
  costPerRunUsd: Partial<Record<OptimizationMode, number>>
): PlanMargin | null {
  const config = PLAN_CONFIG[plan];
  let worstMode: OptimizationMode | null = null;
  let perCredit = -1;
  for (const mode of ["quick", "advanced", "max"] as const) {
    if (!config.modes[mode].enabled) continue;
    const cost = costPerRunUsd[mode];
    if (cost === undefined) return null;
    if (cost / CREDIT_COSTS[mode] > perCredit) {
      perCredit = cost / CREDIT_COSTS[mode];
      worstMode = mode;
    }
  }
  if (worstMode === null) return null;
  const aiUsd = perCredit * config.monthlyCredits * (1 + ASSUMPTIONS.openRouterFee);
  const fees = config.price * ASSUMPTIONS.paymentRate + ASSUMPTIONS.paymentFixedUsd;
  const marginUsd = config.price - aiUsd - fees - ASSUMPTIONS.infraUsd[plan];
  return { plan, worstMode, aiUsd, marginUsd, marginPct: (marginUsd / config.price) * 100 };
}
