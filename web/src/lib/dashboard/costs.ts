/** What an upgrade costs, and what to say when it went wrong. The server and Studio both use it, so that the price on the button is the one that is charged. */
import { CREDIT_COSTS, PLAN_CONFIG, canUseMode, type OptimizationMode, type PlanTier } from "../plans.ts";

/** The mode an upgrade runs in. Without one it follows the strategy. */
export function modeFor(strategy?: string, requested?: OptimizationMode): OptimizationMode {
  if (requested && ["quick", "advanced", "max"].includes(requested)) return requested;
  if (strategy === "max") return "max";
  if (strategy === "cot" || strategy === "role" || strategy === "elaborate") return "advanced";
  return "quick";
}
export const upgradeCost = (strategy: string, requested?: OptimizationMode): number => CREDIT_COSTS[modeFor(strategy, requested)];

const TIERS = Object.keys(PLAN_CONFIG) as PlanTier[];
/** The name of the first plan with a mode */
export const planWith = (mode: OptimizationMode) => PLAN_CONFIG[TIERS.find((tier) => canUseMode(tier, mode)) ?? "max"].name;

export interface Failure { title: string; text: string; retry: boolean; code?: string }
const LOST: Failure = { title: "We don’t know yet whether this finished", text: "The connection broke off. Try again looks for this same upgrade, so you won’t pay for it twice.", retry: true };

/** Only the server knows about credits, so its own sentence is repeated. `retry`: the same upgrade can be sent once more. */
export function failureText(status: number | null, body: { code?: string; message?: string } | null): Failure {
  const text = body?.message;
  if (status === null || !body?.code) return LOST;
  if (status === 401) return { title: "Your session ended", text: "Sign in again. Your prompt stays here.", retry: false };
  if (status === 402) return { title: "Not enough credits", text: text ?? "This upgrade needs more credits than you have.", retry: false };
  if (status === 403) return { title: "Your plan does not include this", text: text ?? "Choose another strategy, or see the plans.", retry: false };
  if (status === 413) return { title: "This is too long", text: text ?? "Shorten the prompt or turn off a note.", retry: false };
  if (status === 409) return { title: "Its result is no longer stored", text: "This upgrade had finished. Upgrading once more is a new one and uses credits again.", retry: false };
  if (status === 400) return { title: "This could not be sent", text: "Reload the page and try again. Your prompt stays here.", retry: false };
  if (status === 429) return { title: "Please wait a moment", text: text ?? "There are too many upgrades right now.", retry: true };
  return { title: "This upgrade did not finish", text: text ?? "Your balance shows whether it used credits.", retry: true };
}
