/** How long upgrades are kept: the real migrations on an in-process Postgres, and the same rule in plans.ts. */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createBillingDb } from "./billing-db.ts";
import { historyKeptDays, olderHistoryUntil } from "../plans.ts";

const USER = "user_test";
const DAY = 24 * 60 * 60 * 1000;
let db: PGlite;

const profile = async () =>
  (await db.query<Record<string, any>>("select * from profiles where clerk_id = $1", [USER])).rows[0];
const setPlan = (tier: string) => db.query("update profiles set plan_tier = $2 where clerk_id = $1", [USER, tier]);
/** Moves the day Ultra ended into the past, as time would. */
const leftDaysAgo = (days: number) =>
  db.query("update profiles set ultra_ended_at = now() - make_interval(days => $2) where clerk_id = $1", [USER, days]);
const cleanUp = async () =>
  (await db.query<{ n: number }>("select cleanup_old_optimization_logs(180) n")).rows[0].n;
/** Ages in days of the upgrades that are left */
const kept = async (user = USER) =>
  (
    await db.query<{ age: number }>(
      "select round(extract(epoch from now() - created_at) / 86400)::int age from optimization_logs where user_id = $1 order by 1",
      [user]
    )
  ).rows.map((r) => r.age);
const addUpgrades = async (ages: number[], user = USER) => {
  for (const age of ages)
    await db.query("insert into optimization_logs (user_id, created_at) values ($1, now() - make_interval(days => $2))", [user, age]);
};

before(async () => {
  db = await createBillingDb();
});
after(() => db.close());

describe("the nightly clean-up", () => {
  beforeEach(async () => {
    await db.exec("delete from optimization_logs; delete from profiles;");
    await db.query("insert into profiles (id, clerk_id, plan_tier) values (gen_random_uuid(), $1, 'free')", [USER]);
    await addUpgrades([1, 179, 181, 364, 366]);
  });

  it("deletes Free and Plus upgrades after 180 days", async () => {
    for (const tier of ["free", "plus"]) {
      await db.exec("delete from optimization_logs");
      await addUpgrades([1, 179, 181, 364, 366]);
      await setPlan(tier);
      assert.equal(await cleanUp(), 3);
      assert.deepEqual(await kept(), [1, 179]);
    }
  });

  it("keeps Ultra upgrades for 365 days", async () => {
    await setPlan("max");
    assert.equal(await cleanUp(), 1);
    assert.deepEqual(await kept(), [1, 179, 181, 364]);
  });

  it("deletes upgrades without a profile after 180 days, beside an Ultra account", async () => {
    await setPlan("max");
    await addUpgrades([100, 181], "user_gone");
    await cleanUp();
    assert.deepEqual(await kept("user_gone"), [100]);
  });

  it("keeps the older upgrades for 30 days after Ultra ends", async () => {
    await setPlan("max");
    await setPlan("free");
    await cleanUp();
    assert.deepEqual(await kept(), [1, 179, 181, 364]);
    await leftDaysAgo(29);
    await cleanUp();
    assert.deepEqual(await kept(), [1, 179, 181, 364]);
    await leftDaysAgo(31);
    await cleanUp();
    assert.deepEqual(await kept(), [1, 179]);
  });

  it("gives Ultra to Plus the same 30 days", async () => {
    await setPlan("max");
    await setPlan("plus");
    await cleanUp();
    assert.deepEqual(await kept(), [1, 179, 181, 364]);
  });

  it("follows the same rule as historyKeptDays", async () => {
    const cases: [string, number | null][] = [["free", null], ["plus", null], ["max", null], ["free", 1], ["free", 29], ["plus", 29], ["free", 31]];
    for (const [tier, days] of cases) {
      await db.exec("delete from optimization_logs");
      await addUpgrades([179, 181, 364, 366]);
      await setPlan("max");
      await setPlan(tier);
      if (tier !== "max") await db.query("update profiles set ultra_ended_at = null where clerk_id = $1", [USER]);
      if (days !== null) await leftDaysAgo(days);
      await cleanUp();
      const promised = historyKeptDays(tier, (await profile()).ultra_ended_at, new Date());
      assert.equal(Math.max(...(await kept())), promised - 1, `${tier}, left ${days} days ago`);
    }
  });
});

describe("the day Ultra ended", () => {
  beforeEach(async () => {
    await db.exec("delete from optimization_logs; delete from profiles;");
    await db.query("insert into profiles (id, clerk_id, plan_tier, credits_balance) values (gen_random_uuid(), $1, 'free', 50)", [USER]);
  });

  const whop = async (id: string, kind: string, at: string) => {
    await db.query("insert into whop_webhook_events (event_id, event_type, payload) values ($1, $2, '{}')", [id, kind]);
    await db.query("select apply_whop_event($1, $2, $3, 'max', 'monthly', 'cus_1', 'mem_1', $4::timestamptz)", [id, USER, kind, at]);
  };

  it("is set by a failed payment and cleared by the next one that works", async () => {
    await whop("e1", "activate", "2026-12-01");
    assert.equal((await profile()).ultra_ended_at, null);
    await whop("e2", "payment_failed", "2026-12-02");
    assert.equal((await profile()).plan_tier, "free");
    assert.ok(Date.now() - (await profile()).ultra_ended_at.getTime() < 60_000);
    await whop("e3", "activate", "2026-12-03");
    assert.equal((await profile()).plan_tier, "max");
    assert.equal((await profile()).ultra_ended_at, null);
  });

  it("starts again when someone leaves a second time", async () => {
    await setPlan("max");
    await setPlan("free");
    await leftDaysAgo(20);
    await setPlan("max");
    await setPlan("free");
    assert.ok(Date.now() - (await profile()).ultra_ended_at.getTime() < 60_000);
  });

  it("stays as it is when credits are used or the plan moves between Free and Plus", async () => {
    await setPlan("plus");
    assert.equal((await profile()).ultra_ended_at, null);
    await setPlan("max");
    await setPlan("free");
    await leftDaysAgo(10);
    const before = (await profile()).ultra_ended_at.getTime();
    await db.query("select reserve_credits($1, 'request-1', 'h', 'quick', 1, 2, 100)", [USER]);
    await setPlan("plus");
    await setPlan("free");
    assert.equal((await profile()).credits_balance, 49);
    assert.equal((await profile()).ultra_ended_at.getTime(), before);
  });

  it("can't be changed by a signed-in user, who can't run the clean-up either", async () => {
    await db.exec("set role authenticated");
    try {
      await assert.rejects(db.exec("update profiles set ultra_ended_at = now()"), /permission denied/);
      await assert.rejects(db.exec("select cleanup_old_optimization_logs(1)"), /permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("olderHistoryUntil", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();

  it("names the last day only during the 30 days after Ultra", () => {
    assert.equal(olderHistoryUntil("free", ago(10), now)?.toISOString(), "2027-01-17T12:00:00.000Z");
    assert.equal(olderHistoryUntil("free", ago(31), now), null);
    assert.equal(olderHistoryUntil("free", null, now), null);
    assert.equal(olderHistoryUntil("max", ago(10), now), null);
  });
});
