import type { Mode, Tier } from './chrome';

export type PlanId = 'free' | 'plus' | 'max';
export interface PlanFacts { name: string; price: number; priceYear: number; credits: number; modes: Mode[]; prompts: number | null; notes: number | null; days: number }

/** What each plan has. The source is web/src/lib/plans.ts; `null` is unlimited. */
export const PLANS: Record<PlanId, PlanFacts> = {
  free: { name: 'Free', price: 0, priceYear: 0, credits: 50, modes: ['quick', 'advanced'], prompts: 25, notes: 15, days: 180 },
  plus: { name: 'Plus', price: 10, priceYear: 100, credits: 500, modes: ['quick', 'advanced'], prompts: 250, notes: 100, days: 180 },
  max: { name: 'Ultra', price: 25, priceYear: 250, credits: 2000, modes: ['quick', 'advanced', 'max'], prompts: null, notes: null, days: 365 }
};
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

export const planName = (tier: Tier) => (tier === 'admin' ? 'Admin' : PLANS[tier].name);
/** The first plan that has this mode */
export const planWith = (mode: Mode) => PLAN_IDS.find((id) => PLANS[id].modes.includes(mode))!;
export const planAfter = (tier: Tier): PlanId | null => (tier === 'free' ? 'plus' : tier === 'plus' ? 'max' : null);
