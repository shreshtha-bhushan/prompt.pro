/** The analytics page's figures for an account that has no profile row yet, or whose row can't be read. */
import { beforeEach, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

type Row = { plan_tier: string; credits_balance: number };
const world = globalThis as unknown as { analytics: { row: Row | null; created: Row | null; asked: string[] } };

const files: Record<string, string> = { "@/lib/plans": "../plans.ts", "./usage": "../usage.ts" };
const stubs: Record<string, string> = {
  "@/lib/current-user": "export const getCurrentUser = async () => ({ id: 'user_a' });",
  "@/lib/roles": "export const getRole = () => 'user';",
  "@/lib/entitlement": `export const ensureProfile = async (id) => {
    globalThis.analytics.asked.push(id);
    return globalThis.analytics.row ?? globalThis.analytics.created;
  };`,
  "@/lib/supabase/admin": `const empty = { today: '2026-12-30', activity: [], sites: [], charges: [] };
    const { analytics } = globalThis;
    const single = async () => ({ data: analytics.row, error: analytics.row ? null : { code: 'PGRST116' } });
    export const getAdminClient = () => ({
      from: () => ({ select: () => ({ eq: () => ({ single }) }) }),
      rpc: async () => ({ data: empty, error: null }),
    });`,
};
world.analytics = { row: null, created: null, asked: [] };
registerHooks({
  resolve(specifier, context, next) {
    if (files[specifier]) return next(new URL(files[specifier], import.meta.url).href, context);
    const stub = stubs[specifier];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(specifier, context);
  },
});
const { getAnalytics } = await import("../analytics.ts");

beforeEach(() => Object.assign(world.analytics, { row: null, created: null, asked: [] }));

it("shows a new user, whose profile this visit creates, an empty page and not an error", async () => {
  world.analytics.created = { plan_tier: "free", credits_balance: 50 };
  const page = await getAnalytics("user_a", "30d");
  assert.deepEqual([page.tier, page.credits.creditsRemaining, page.totalLogsCount], ["free", 50, 0]);
  assert.deepEqual(world.analytics.asked, ["user_a"]);
});

it("fails, and does not show a Free account, when the profile can't be read", async () => {
  await assert.rejects(getAnalytics("user_a", "30d"), /Analytics unavailable/);
});
