import { PLAN_CONFIG } from "@/lib/plans";

/** What the chosen plan costs, and the way to the other billing period. */
export function BillingPeriod({ tier, period }: { tier: string; period: string }) {
  if (tier !== "plus" && tier !== "max") return null;
  const { price, priceYear } = PLAN_CONFIG[tier];
  const month = `$${price} a month`;
  const year = `$${priceYear} a year`;
  const yearly = period === "annual";
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 text-[13px] text-white/60">
      <span>{yearly ? year : month}</span>
      <a href={`/upgrade?tier=${tier}&period=${yearly ? "monthly" : "annual"}`} className="underline hover:text-white transition-colors">
        Pay {yearly ? month : year} instead
      </a>
    </p>
  );
}
