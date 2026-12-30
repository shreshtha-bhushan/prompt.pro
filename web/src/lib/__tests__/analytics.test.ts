/** What the server sends to the analytics page. */
import { beforeEach, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

interface World { plan: Record<string, unknown> | null; rpc: () => Promise<unknown>; asked: unknown[][] }
const world = globalThis as unknown as { analytics: World };

const none = "export const";
const files: Record<string, string> = { "@/lib/plans": "../plans.ts", "@/lib/dashboard/facts": "../dashboard/facts.ts" };
const stubs: Record<string, string> = {
  "@/lib/entitlement": `${none} getEntitlement = async () => globalThis.analytics.plan;`,
  "@/lib/supabase/admin": `${none} getAdminClient = () => ({ rpc: (...args) => { globalThis.analytics.asked.push(args); return globalThis.analytics.rpc(); } });`,
  "@/lib/supabase/server": `const step = { select: (columns) => { globalThis.analytics.asked.push(['columns', columns]); return step; }, eq: () => step, gte: () => step, order: () => step, range: async (from) => ({ data: from ? [] : [{ created_at: '2026-12-29T10:00:00Z', site: 'claude', strategy: 'enhance', score_before: 40, score_after: 80 }], error: null }) };
    ${none} createClient = async () => ({ from: () => step });`,
};
registerHooks({
  resolve(specifier, context, next) {
    if (files[specifier]) return next(new URL(files[specifier], import.meta.url).href, context);
    const stub = stubs[specifier];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(specifier, context);
  },
});
const { getAnalytics } = await import("../analytics.ts");

const charges = [{ day: "2026-12-29", mode: "quick", credits: 1, runs: 1 }];
beforeEach(() => { world.analytics = { plan: { tier: "plus", isAdmin: false, found: true, ultraEndedAt: null }, rpc: async () => ({ data: { charges }, error: null }), asked: [] }; });

it("sends facts and the charges of the ledger, for this account only", async () => {
  const data = await getAnalytics("user_a");
  assert.deepEqual([data.facts.length, data.charges, data.tier, data.kept], [1, charges, "plus", 180]);
  assert.deepEqual(world.analytics.asked.find((a) => a[0] === "usage_summary"), ["usage_summary", { account_id: "user_a", window_days: 365 }]);
});
it("a ledger that can't be read is null, never an empty one", async () => {
  world.analytics.rpc = async () => ({ data: null, error: { message: "x" } });
  assert.equal((await getAnalytics("user_a")).charges, null);
  world.analytics.rpc = async () => { throw new Error("x"); };
  assert.equal((await getAnalytics("user_a")).charges, null);
});
it("on Free no score is read; an admin gets them", async () => {
  world.analytics.plan = { tier: "free", isAdmin: false, found: true };
  assert.equal((await getAnalytics("user_a")).facts[0].before, undefined);
  assert.ok(!JSON.stringify(world.analytics.asked).includes("score"));
  world.analytics.plan = { tier: "free", isAdmin: true, found: true };
  assert.equal((await getAnalytics("user_a")).facts[0].before, 40);
});
it("fails, and does not show a Free account, when the profile can't be read", async () => {
  world.analytics.plan = { tier: "free", isAdmin: false, found: false };
  await assert.rejects(getAnalytics("user_a"), /Analytics unavailable/);
});
