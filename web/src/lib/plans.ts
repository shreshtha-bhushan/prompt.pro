/**
 * PromptPro — Central Plan Configuration (Single Source of Truth)
 *
 * Defines the locked PromptPro tier, credit, mode, and workspace architecture.
 * Modes:
 *   - quick: 1 credit
 *   - advanced: 5 credits
 *   - max: 10 credits
 *
 * Tiers:
 *   - Free: 50 credits / mo — Quick & Advanced modes (Max locked)
 *   - Plus: 500 credits / mo — Quick & Advanced modes (Max locked)
 *   - Ultra: 2,000 credits / mo — Quick, Advanced & Max modes. Its internal code is still "max".
 */

export type PlanTier = "free" | "plus" | "max";
export type OptimizationMode = "quick" | "advanced" | "max";

/** Credit cost per optimization mode */
export const CREDIT_COSTS: Record<OptimizationMode, number> = {
  quick: 1,
  advanced: 5,
  max: 10,
};

/** Full locked product configuration */
export const PLAN_CONFIG = {
  free: {
    id: "free" as PlanTier,
    name: "Free",
    price: 0,
    priceYear: 0,
    period: "forever",
    monthlyCredits: 50,
    historyDays: 180,
    savedPrompts: 25,
    contextBlocks: 15,
    collections: "unlimited" as const,
    modes: {
      quick: { enabled: true, credits: CREDIT_COSTS.quick, label: "Quick", emoji: "⚡" },
      advanced: { enabled: true, credits: CREDIT_COSTS.advanced, label: "Advanced", emoji: "🚀" },
      max: { enabled: false, credits: CREDIT_COSTS.max, requiredTier: "max" as const, label: "Max", emoji: "👑" },
    },
  },
  plus: {
    id: "plus" as PlanTier,
    name: "Plus",
    price: 10,
    priceYear: 100,
    period: "per month",
    badge: "POPULAR",
    monthlyCredits: 500,
    historyDays: 180,
    savedPrompts: 250,
    contextBlocks: 100,
    collections: "unlimited" as const,
    modes: {
      quick: { enabled: true, credits: CREDIT_COSTS.quick, label: "Quick", emoji: "⚡" },
      advanced: { enabled: true, credits: CREDIT_COSTS.advanced, label: "Advanced", emoji: "🚀" },
      max: { enabled: false, credits: CREDIT_COSTS.max, requiredTier: "max" as const, label: "Max", emoji: "👑" },
    },
  },
  max: {
    id: "max" as PlanTier,
    name: "Ultra",
    price: 25,
    priceYear: 250,
    period: "per month",
    monthlyCredits: 2000,
    historyDays: 365,
    savedPrompts: "unlimited" as const,
    contextBlocks: "unlimited" as const,
    collections: "unlimited" as const,
    modes: {
      quick: { enabled: true, credits: CREDIT_COSTS.quick, label: "Quick", emoji: "⚡" },
      advanced: { enabled: true, credits: CREDIT_COSTS.advanced, label: "Advanced", emoji: "🚀" },
      max: { enabled: true, credits: CREDIT_COSTS.max, label: "Max", emoji: "👑" },
    },
  },
};

/** The plan name users see. The code for Ultra is "max". */
export function planLabel(tier: string | null | undefined): string {
  if (!tier) return PLAN_CONFIG.free.name;
  return PLAN_CONFIG[tier as PlanTier]?.name ?? tier;
}

/** Plan feature limits representation */
export const PLAN_LIMITS = {
  free: {
    monthlyCredits: PLAN_CONFIG.free.monthlyCredits,
    savedPrompts: PLAN_CONFIG.free.savedPrompts,
    contextBlocks: PLAN_CONFIG.free.contextBlocks,
    collections: PLAN_CONFIG.free.collections,
    historyDays: PLAN_CONFIG.free.historyDays,
    allowedModes: ["quick", "advanced"] as OptimizationMode[],
  },
  plus: {
    monthlyCredits: PLAN_CONFIG.plus.monthlyCredits,
    savedPrompts: PLAN_CONFIG.plus.savedPrompts,
    contextBlocks: PLAN_CONFIG.plus.contextBlocks,
    collections: PLAN_CONFIG.plus.collections,
    historyDays: PLAN_CONFIG.plus.historyDays,
    allowedModes: ["quick", "advanced"] as OptimizationMode[],
  },
  max: {
    monthlyCredits: PLAN_CONFIG.max.monthlyCredits,
    savedPrompts: PLAN_CONFIG.max.savedPrompts,
    contextBlocks: PLAN_CONFIG.max.contextBlocks,
    collections: PLAN_CONFIG.max.collections,
    historyDays: PLAN_CONFIG.max.historyDays,
    allowedModes: ["quick", "advanced", "max"] as OptimizationMode[],
  },
};

/** The limits the extension enforces. Admins have none. */
export function featureLimits(tier: string, isAdmin: boolean) {
  const { savedPrompts, contextBlocks } = isAdmin
    ? PLAN_LIMITS.max
    : PLAN_LIMITS[tier as PlanTier] ?? PLAN_LIMITS.free;
  return { savedPrompts, contextBlocks };
}

/**
 * Check whether a given plan tier is permitted to use an optimization mode.
 */
export function canUseMode(tier: PlanTier, mode: OptimizationMode | string): boolean {
  const normalizedMode = mode as OptimizationMode;
  return PLAN_CONFIG[tier]?.modes[normalizedMode]?.enabled ?? false;
}

/**
 * How long upgrades are kept before the nightly clean-up deletes them. The clean-up
 * itself is cleanup_old_optimization_logs() in supabase/migrations: change both together.
 */
export const HISTORY_KEPT_DAYS = 180;
const ULTRA_HISTORY_KEPT_DAYS = PLAN_CONFIG.max.historyDays;
const ULTRA_GRACE_DAYS = 30;

/** Until when someone who left Ultra keeps the upgrades older than 180 days. Null when that doesn't apply. */
export function olderHistoryUntil(
  tier: string,
  ultraEndedAt: string | Date | null | undefined,
  now: Date
): Date | null {
  if (tier === "max" || !ultraEndedAt) return null;
  const until = new Date(new Date(ultraEndedAt).getTime() + ULTRA_GRACE_DAYS * 24 * 60 * 60 * 1000);
  return until > now ? until : null;
}

/** The number of days of upgrades this account has. */
export function historyKeptDays(tier: string, ultraEndedAt: string | Date | null | undefined, now: Date): number {
  return tier === "max" || olderHistoryUntil(tier, ultraEndedAt, now) ? ULTRA_HISTORY_KEPT_DAYS : HISTORY_KEPT_DAYS;
}
