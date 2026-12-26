/** Which Whop plan is which PromptPro tier. IDs come from the environment. */

export type Env = Record<string, string | undefined>;
export type PaidTier = "plus" | "max";
export type BillingPeriod = "monthly" | "annual";
export type PlanMap = Record<string, { tier: PaidTier; period: BillingPeriod }>;

const PLAN_ENV: { key: string; tier: PaidTier; period: BillingPeriod }[] = [
  { key: "WHOP_PLUS_PLAN_ID_MONTHLY", tier: "plus", period: "monthly" },
  { key: "WHOP_PLUS_PLAN_ID_ANNUAL", tier: "plus", period: "annual" },
  { key: "WHOP_MAX_PLAN_ID_MONTHLY", tier: "max", period: "monthly" },
  { key: "WHOP_MAX_PLAN_ID_ANNUAL", tier: "max", period: "annual" },
];

/** Plan and product IDs a webhook may carry. */
export function buildPlanMap(env: Env): PlanMap {
  const map: PlanMap = {};
  for (const { key, tier, period } of [
    ...PLAN_ENV,
    { key: "WHOP_PLUS_PRODUCT_ID", tier: "plus", period: "monthly" } as const,
    { key: "WHOP_MAX_PRODUCT_ID", tier: "max", period: "monthly" } as const,
  ]) {
    const id = env[key];
    if (id) map[id] = { tier, period };
  }
  return map;
}

/** The plan to sell, or null when it is not set up. Whop's checkout cannot open a product ID. */
export function checkoutPlanId(env: Env, tier: string, period: string): string | null {
  const plan = PLAN_ENV.find((p) => p.tier === tier && p.period === period);
  const id = plan && env[plan.key];
  return id?.startsWith("plan_") ? id : null;
}
