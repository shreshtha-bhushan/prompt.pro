/** What the analytics page counts from. The counting itself is done in the browser, by lib/dashboard/periods.ts. */
import { getUpgradeFacts } from "@/lib/dashboard/facts";
import type { Charge, Fact } from "@/lib/dashboard/periods";
import { getEntitlement } from "@/lib/entitlement";
import { historyKeptDays, type PlanTier } from "@/lib/plans";
import { getAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface AnalyticsData {
  facts: Fact[];
  /** False when there are more than the newest 10,000 */
  complete: boolean;
  /** From the credit ledger, for the last 365 UTC days. Null when it could not be read. */
  charges: Charge[] | null;
  tier: PlanTier;
  isAdmin: boolean;
  /** For how many days upgrades are kept */
  kept: number;
}

/** Throws when the upgrades or the plan could not be read. */
export async function getAnalytics(userId: string): Promise<AnalyticsData> {
  const plan = await getEntitlement();
  if (!plan || !(plan.found || plan.isAdmin)) throw new Error("Analytics unavailable");
  const [facts, charges] = await Promise.all([
    createClient().then((client) => getUpgradeFacts(client, userId, plan.isAdmin ? "max" : plan.tier)),
    Promise.resolve(getAdminClient().rpc("usage_summary", { account_id: userId, window_days: 365 })).then(({ data, error }) => (error || !data ? null : (data.charges as Charge[])), () => null),
  ]);
  return { ...facts, charges, tier: plan.tier, isAdmin: plan.isAdmin, kept: historyKeptDays(plan.tier, plan.ultraEndedAt, new Date()) };
}
