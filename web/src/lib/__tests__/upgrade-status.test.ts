/** GET /api/upgrade: what became of a request, against the real table. It reads and never charges. */
import { after, before, beforeEach, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import type { PGlite } from "@electric-sql/pglite";
import { createBillingDb } from "./billing-db.ts";
import { pgliteClient } from "./pglite-client.ts";

const world = globalThis as unknown as { upgradeStatus: { user: string | null; limits: string[]; allowed: boolean; db: unknown } };
world.upgradeStatus = { user: "user_a", limits: [], allowed: true, db: null };

const none = "export const";
const stubs: Record<string, string> = {
  "next/server": "export const after = null; export const NextResponse = { json: (body, init) => Response.json(body, init) };",
  "@clerk/nextjs/server": `${none} clerkClient = null;`,
  "@/lib/auth-resolver": `${none} resolveAuthUserId = async () => globalThis.upgradeStatus.user;`,
  "@/lib/ratelimit": `${none} rateLimit = async (type, id) => { globalThis.upgradeStatus.limits.push(type + ' ' + id); return { success: globalThis.upgradeStatus.allowed }; }; ${none} buildRateLimitResponse = (_r, headers) => Response.json({ code: 'RATE_LIMITED' }, { status: 429, headers });`,
  "@/lib/cors": `${none} getCorsHeaders = () => ({}); ${none} handleOptions = () => null;`,
  "@/lib/metered-upgrade": `${none} runMeteredUpgrade = null;`,
  "@/lib/run-upgrade": `${none} runUpgradeModel = null;`,
  "@/lib/upgrade-request": `${none} prepareUpgrade = null;`,
  "@/lib/dashboard/costs": `${none} modeFor = null;`,
  "@/lib/models": `${none} estimateTokens = null;`,
  "@/lib/posthog-server": `${none} posthogServer = null; ${none} flushPosthog = null;`,
  "@/lib/upgrade-event": `${none} upgradeEvent = null;`,
  "@/lib/engine": `${none} isEngineV4Enabled = null;`,
  "./entitlement": `${none} checkWhopAccess = null; ${none} ensureProfile = null;`,
  "./openrouter": `${none} callOpenRouter = null;`,
  "./models": `${none} getFallbackModel = null; ${none} slotCallLimits = null;`,
  "./roles": `${none} getRole = null;`,
  "./supabase/admin": `${none} getAdminClient = () => globalThis.upgradeStatus.db;`,
};
const files: Record<string, string> = {
  "@/lib/upgrade-deps": "../upgrade-deps.ts",
  "@/lib/validations/api": "../validations/api.ts",
  "@/lib/request-id": "../request-id.ts",
};
registerHooks({
  resolve(specifier, context, next) {
    if (files[specifier]) return next(new URL(files[specifier], import.meta.url).href, context);
    const stub = stubs[specifier];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(specifier, context);
  },
});
const { GET } = await import("../../app/api/upgrade/route.ts");

let db: PGlite;
before(async () => { db = await createBillingDb(); });
after(() => db.close());
beforeEach(async () => {
  await db.exec("truncate credit_reservations; delete from credit_ledger; delete from profiles;");
  for (const [n, user] of ["user_a", "user_b"].entries()) {
    await db.query("insert into profiles (id, clerk_id, plan_tier, credits_balance) values ($1, $2, 'plus', 100)", [`00000000-0000-4000-8000-00000000000${n}`, user]);
  }
  world.upgradeStatus = { user: "user_a", limits: [], allowed: true, db: pgliteClient(db) };
});

const ask = async (id: string | null) => {
  const res = await GET(new Request(`https://x.test/api/upgrade${id === null ? "" : `?requestId=${encodeURIComponent(id)}`}`) as never);
  return [res.status, await res.json()] as [number, Record<string, unknown>];
};
const reserve = (user: string, id: string) =>
  db.query<{ r: { reservation_id: string } }>("select reserve_credits($1, $2, 'hash', 'advanced', 5, 2, 50) r", [user, id]).then((r) => r.rows[0].r.reservation_id);
const totals = async () => JSON.stringify([
  (await db.query("select clerk_id, credits_balance from profiles order by clerk_id")).rows,
  (await db.query("select count(*) from credit_ledger")).rows,
  (await db.query("select status, count(*) from credit_reservations group by status order by status")).rows,
]);

it("follows a request from running to done, and changes nothing", async () => {
  assert.deepEqual(await ask("pp-request-1"), [200, { state: "unknown", creditsBalance: 100 }]);
  const reservation = await reserve("user_a", "pp-request-1");
  let before = await totals();
  assert.deepEqual(await ask("pp-request-1"), [200, { state: "running", creditsBalance: 95 }]);
  assert.equal(await totals(), before);
  await db.query("select settle_reservation($1, $2)", [reservation, JSON.stringify({ rewritten: "better", path: "v4" })]);
  before = await totals();
  assert.deepEqual(await ask("pp-request-1"), [200, { state: "done", result: { rewritten: "better", path: "v4" }, creditsBalance: 95 }]);
  assert.equal(await totals(), before);
  await db.exec("update credit_reservations set result = null");
  assert.deepEqual(await ask("pp-request-1"), [200, { state: "done", creditsBalance: 95 }]);
});

it("does not know a refunded request, so that it can be sent again", async () => {
  const reservation = await reserve("user_a", "pp-request-1");
  await db.query("select refund_reservation($1)", [reservation]);
  assert.deepEqual(await ask("pp-request-1"), [200, { state: "unknown", creditsBalance: 100 }]);
  await reserve("user_a", "pp-request-1");
  assert.equal((await ask("pp-request-1"))[1].state, "running");
});

it("tells nobody about another user's request", async () => {
  await reserve("user_b", "pp-request-1");
  assert.deepEqual(await ask("pp-request-1"), [200, { state: "unknown", creditsBalance: 100 }]);
});

it("needs a sign-in and a proper ID, and counts against the sync limit", async () => {
  await ask("pp-request-1");
  assert.deepEqual(world.upgradeStatus.limits, ["sync user_a"]);
  for (const id of [null, "", "short", "has spaces in it", "x".repeat(65)]) assert.equal((await ask(id))[0], 400, String(id));
  world.upgradeStatus.allowed = false;
  assert.equal((await ask("pp-request-1"))[0], 429);
  world.upgradeStatus.user = null;
  assert.equal((await ask("pp-request-1"))[0], 401);
});

it("answers 500 when the database does not", async (t) => {
  t.mock.method(console, "error", () => {});
  world.upgradeStatus.db = pgliteClient(db, { failTable: "credit_reservations" });
  assert.equal((await ask("pp-request-1"))[0], 500);
});
