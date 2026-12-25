/**
 * PromptPro — Live Whop subscription check
 *
 * Catches cancellations whose webhook was missed or delayed. A lapsed subscriber
 * becomes a Free user; they are not locked out, because whop_customer_id stays on
 * the profile after a cancellation and Free users must never be checked.
 */

import type { PlanTier } from "./plans";

export interface WhopGateOptions {
  tier: PlanTier;
  isAdmin: boolean;
  whopCustomerId: string | null | undefined;
  checkAccess: (whopCustomerId: string) => Promise<boolean>;
  downgradeProfile: (whopCustomerId: string) => Promise<unknown>;
}

export async function resolveActiveTier(
  options: WhopGateOptions
): Promise<{ tier: PlanTier; lapsed: boolean }> {
  const { tier, isAdmin, whopCustomerId, checkAccess, downgradeProfile } = options;

  if (isAdmin || tier === "free" || !whopCustomerId) return { tier, lapsed: false };
  if (await checkAccess(whopCustomerId)) return { tier, lapsed: false };

  await downgradeProfile(whopCustomerId);
  return { tier: "free", lapsed: true };
}
