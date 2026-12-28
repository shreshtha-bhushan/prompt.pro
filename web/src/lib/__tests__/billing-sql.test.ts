/**
 * Runs the real billing migrations on an in-process Postgres (PGlite).
 *
 * PGlite has a single connection, so this covers the rules, not lock contention.
 */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createBillingDb } from "./billing-db.ts";

const USER = "user_test";
let db: PGlite;

type Row = Record<string, any>;

async function one(sql: string, params: unknown[] = []): Promise<Row> {
  return (await db.query<Row>(sql, params)).rows[0];
}

async function reserve(requestId: string, opts: Row = {}): Promise<Row> {
  const o = { user: USER, hash: "h1", mode: "quick", cost: 1, userLimit: 2, globalLimit: 100, ...opts };
  return (
    await one("select reserve_credits($1,$2,$3,$4,$5,$6,$7) r", [
      o.user, requestId, o.hash, o.mode, o.cost, o.userLimit, o.globalLimit,
    ])
  ).r;
}

const settle = async (id: string, result: unknown = { rewritten: "x" }) =>
  (await one("select settle_reservation($1,$2) r", [id, JSON.stringify(result)])).r;
const refund = async (id: string) => (await one("select refund_reservation($1) r", [id])).r;
const sweep = async () => (await one("select sweep_reservations() r")).r;
const profile = (user = USER) => one("select * from profiles where clerk_id=$1", [user]);
const balance = async (user = USER) => (await profile(user)).credits_balance;
const age = (id: string, interval: string) =>
  db.query(`update credit_reservations set created_at = now() - interval '${interval}' where id=$1`, [id]);

async function addProfile(user: string, fields: Row = {}) {
  const f = { plan_tier: "free", plan_status: "none", credits_balance: 50, ...fields };
  const cols = Object.keys(f);
  await db.query(
    `insert into profiles (id, clerk_id, ${cols.join(",")})
     values (gen_random_uuid(), $1, ${cols.map((_, i) => `$${i + 2}`).join(",")})`,
    [user, ...Object.values(f)]
  );
}

/** Opening balance plus every ledger row must equal the balance now. */
async function assertReconciles(opening: number, user = USER) {
  const { sum } = await one(
    "select coalesce(sum(delta),0)::int sum from credit_ledger where profile_clerk_id=$1",
    [user]
  );
  assert.equal(opening + sum, await balance(user), "ledger does not explain the balance");
}

before(async () => {
  db = await createBillingDb();
});

after(() => db.close());

beforeEach(async () => {
  await db.exec("truncate credit_reservations, credit_ledger, whop_webhook_events; delete from profiles;");
  await addProfile(USER);
});

describe("credit reservations", () => {
  it("charges once, and replays the result for a repeated request ID", async () => {
    const first = await reserve("req-00001");
    assert.equal(first.outcome, "reserved");
    assert.equal(first.balance, 49);
    assert.equal((await reserve("req-00001")).outcome, "in_progress");

    assert.equal(await settle(first.reservation_id, { rewritten: "hello" }), true);
    for (let i = 0; i < 5; i++) {
      const again = await reserve("req-00001");
      assert.equal(again.outcome, "replay");
      assert.deepEqual(again.result, { rewritten: "hello" });
    }
    assert.equal(await balance(), 49);
    await assertReconciles(50);
  });

  it("rejects a request ID reused for different content", async () => {
    await reserve("req-00001");
    assert.equal((await reserve("req-00001", { hash: "other" })).outcome, "request_id_reused");
    assert.equal(await balance(), 49);
  });

  it("keeps request IDs separate per user", async () => {
    await addProfile("user_b");
    const mine = await reserve("req-00001");
    await settle(mine.reservation_id, { rewritten: "private" });
    assert.equal((await reserve("req-00001", { user: "user_b" })).outcome, "reserved");
  });

  it("refunds exactly once, and never after settling", async () => {
    const a = await reserve("req-00001", { mode: "max", cost: 10 });
    assert.equal(await refund(a.reservation_id), true);
    assert.equal(await refund(a.reservation_id), false);
    assert.equal(await settle(a.reservation_id), false);
    assert.equal(await balance(), 50);

    const b = await reserve("req-00002");
    await settle(b.reservation_id);
    assert.equal(await refund(b.reservation_id), false);
    assert.equal(await balance(), 49);
    await assertReconciles(50);
  });

  it("lets a refunded request ID be tried again", async () => {
    const a = await reserve("req-00001");
    await refund(a.reservation_id);
    const b = await reserve("req-00001");
    assert.equal(b.outcome, "reserved");
    assert.notEqual(b.reservation_id, a.reservation_id);
    // The late first attempt must not be able to close the second one
    assert.equal(await settle(a.reservation_id), false);
    await assertReconciles(50);
  });

  it("caps active upgrades per user and overall", async () => {
    await addProfile("user_b");
    const a = await reserve("req-00001");
    await reserve("req-00002");
    assert.equal((await reserve("req-00003")).outcome, "user_busy");
    assert.equal((await reserve("req-00004", { user: "user_b", globalLimit: 2 })).outcome, "global_busy");
    assert.equal((await reserve("req-00005", { user: "user_b" })).outcome, "reserved");
    await settle(a.reservation_id);
    assert.equal((await reserve("req-00003")).outcome, "reserved");
    assert.equal(await balance(), 47);
  });

  it("never overdraws, and reports the balance", async () => {
    await db.query("update profiles set credits_balance=4");
    const res = await reserve("req-00001", { mode: "advanced", cost: 5 });
    assert.deepEqual(res, { outcome: "insufficient_credits", balance: 4 });
    assert.equal(await balance(), 4);
    assert.equal((await reserve("x", { user: "nobody" })).outcome, "profile_not_found");
  });

  it("records admin runs without charging", async () => {
    const res = await reserve("req-00001", { mode: "max", cost: 0 });
    assert.equal(res.outcome, "reserved");
    assert.equal(await refund(res.reservation_id), true);
    assert.equal(await balance(), 50);
    assert.equal((await one("select count(*)::int n from credit_ledger")).n, 0);
  });

  it("sweeps abandoned reservations and leaves running ones alone", async () => {
    const dead = await reserve("req-00001", { mode: "advanced", cost: 5 });
    const live = await reserve("req-00002");
    await age(dead.reservation_id, "6 minutes");
    assert.equal(await sweep(), 1);
    assert.equal(await sweep(), 0);
    assert.equal(await balance(), 49);
    assert.equal(await settle(live.reservation_id), true);
    await assertReconciles(50);
  });

  it("stops counting a dead run after a minute and refunds it on retry", async () => {
    const dead = await reserve("req-00001", { userLimit: 1 });
    await age(dead.reservation_id, "61 seconds");
    const retry = await reserve("req-00001", { userLimit: 1 });
    assert.equal(retry.outcome, "reserved");
    assert.equal(retry.balance, 49);
    await assertReconciles(50);
  });

  it("sweeps a reservation whose profile was deleted", async () => {
    const a = await reserve("req-00001");
    await age(a.reservation_id, "6 minutes");
    await db.query("delete from profiles");
    assert.equal(await sweep(), 1);
  });

  it("forgets stored results after ten minutes but still blocks a second charge", async () => {
    const a = await reserve("req-00001");
    await settle(a.reservation_id);
    await db.query("update credit_reservations set closed_at = now() - interval '11 minutes'");
    await sweep();
    const again = await reserve("req-00001");
    assert.equal(again.outcome, "replay");
    assert.equal(again.result, null);
    assert.equal(await balance(), 49);
  });

  it("is closed to browser clients", async () => {
    for (const role of ["anon", "authenticated"]) {
      const r = await one(
        `select has_table_privilege($1,'credit_reservations','select') t,
                has_function_privilege($1,'reserve_credits(text,text,text,text,int,int,int)','execute') a,
                has_function_privilege($1,'refund_reservation(uuid)','execute') b,
                has_function_privilege($1,'settle_reservation(uuid,jsonb)','execute') c,
                has_function_privilege($1,'sweep_reservations()','execute') d,
                has_function_privilege($1,'apply_whop_event(text,text,text,text,text,text,text,timestamptz)','execute') e`,
        [role]
      );
      assert.deepEqual(Object.values(r), [false, false, false, false, false, false], role);
    }
  });
});

describe("apply_whop_event", () => {
  let seq = 0;
  const T = (minutes: number) => new Date(Date.UTC(2026, 11, 26, 0, minutes)).toISOString();

  async function log(id: string) {
    await db.query(
      "insert into whop_webhook_events (event_id,event_type,payload) values ($1,'t','{}') on conflict do nothing",
      [id]
    );
  }

  async function event(kind: string, opts: Row = {}): Promise<Row> {
    const o = {
      id: `evt_${++seq}`, user: USER, tier: "plus", period: "monthly",
      customer: "cus_1", membership: "mem_1", at: T(0), ...opts,
    };
    await log(o.id);
    return (
      await one("select apply_whop_event($1,$2,$3,$4,$5,$6,$7,$8) r", [
        o.id, o.user, kind, kind === "activate" ? o.tier : null, o.period, o.customer, o.membership, o.at,
      ])
    ).r;
  }

  it("grants once for the payment and activation of one purchase, in either order", async () => {
    assert.equal((await event("activate", { at: T(1) })).granted, true);
    await reserve("req-00001", { mode: "advanced", cost: 5 });
    const second = await event("activate", { at: T(0) });
    assert.equal(second.granted, false);
    assert.equal(await balance(), 495);
    await assertReconciles(50);
  });

  it("applies a redelivered event once", async () => {
    await event("activate", { id: "evt_same" });
    await reserve("req-00001");
    assert.equal((await event("activate", { id: "evt_same" })).outcome, "duplicate");
    assert.equal(await balance(), 499);
  });

  it("refills on renewal, but not when the hourly job just did", async () => {
    await event("activate", { at: T(0) });
    await db.query("update profiles set credits_balance=3, credits_reset_at=now()+interval '1 hour'");
    assert.equal((await event("activate", { at: T(5) })).granted, true);
    assert.equal(await balance(), 500);

    await db.query("update profiles set credits_balance=7, credits_reset_at=now()+interval '29 days'");
    assert.equal((await event("activate", { at: T(9) })).granted, false);
    assert.equal(await balance(), 7);
  });

  it("grants on a plan change", async () => {
    await event("activate");
    const up = await event("activate", { tier: "max", membership: "mem_2", at: T(3) });
    assert.equal(up.previous_tier, "plus");
    assert.equal(await balance(), 2000);
    await assertReconciles(50);
  });

  it("ignores the end of an old membership after a newer one started", async () => {
    await event("activate", { membership: "mem_1", at: T(0) });
    await event("activate", { membership: "mem_2", tier: "max", at: T(2) });
    assert.equal((await event("deactivate", { membership: "mem_1", at: T(3) })).outcome, "ignored");
    assert.equal((await profile()).plan_tier, "max");
  });

  it("applies a new membership even if the old one's end was delivered first", async () => {
    await event("activate", { membership: "mem_1", at: T(0) });
    await event("deactivate", { membership: "mem_1", at: T(5) });
    assert.equal((await event("activate", { membership: "mem_2", tier: "max", at: T(4) })).outcome, "applied");
    assert.equal((await profile()).plan_tier, "max");
  });

  it("does not revive a membership from an activation older than its end", async () => {
    await event("activate", { at: T(0) });
    await event("deactivate", { at: T(5) });
    assert.equal((await event("activate", { at: T(1) })).outcome, "stale");
    assert.equal((await profile()).plan_tier, "free");
  });

  it("caps the balance on cancellation without topping it up", async () => {
    await event("activate", { at: T(0) });
    await event("deactivate", { at: T(1) });
    assert.equal(await balance(), 50);
    await db.query("update profiles set plan_tier='plus', plan_status='active', credits_balance=3");
    await event("deactivate", { at: T(2) });
    assert.equal(await balance(), 3);
  });

  it("still caps paid credits when the live Whop check downgraded first", async () => {
    await event("activate", { at: T(0) });
    await db.query("update profiles set plan_tier='free', plan_status='canceled'");
    await event("deactivate", { at: T(1) });
    assert.equal(await balance(), 50);
  });

  it("restores a plan once a failed payment succeeds", async () => {
    await event("activate", { at: T(0) });
    await event("payment_failed", { at: T(1) });
    assert.equal((await profile()).plan_status, "past_due");
    assert.equal((await event("activate", { at: T(2) })).granted, true);
    assert.equal(await balance(), 500);
    await assertReconciles(50);
  });

  it("leaves a free user alone when a first checkout is declined", async () => {
    await db.query("update profiles set credits_balance=300");
    assert.equal((await event("payment_failed")).outcome, "ignored");
    assert.equal(await balance(), 300);
    assert.equal((await profile()).plan_status, "none");
  });

  it("ends a plan whose stored membership is really a payment ID from older code", async () => {
    await db.query(
      "update profiles set plan_tier='plus', plan_status='active', credits_balance=400, whop_membership_id='pay_1'"
    );
    assert.equal((await event("deactivate", { membership: "mem_1" })).outcome, "applied");
    assert.equal((await profile()).plan_tier, "free");
  });

  it("rolls back and stays retryable when the profile is missing", async () => {
    await assert.rejects(event("activate", { id: "evt_x", user: "nobody" }), /profile_not_found/);
    assert.equal((await one("select processed_at p from whop_webhook_events where event_id='evt_x'")).p, null);
  });
});

describe("usage reporting", () => {
  it("isolates users, counts settled charges once, and excludes grants, pending and swept debits", async () => {
    await db.exec("alter table optimization_logs add column site text, add column score_before integer, add column score_after integer");
    const {readFileSync} = await import("node:fs");
    await db.exec(readFileSync(new URL("../../../../supabase/migrations/20261228085552_usage_summary.sql",import.meta.url),"utf8"));
    const read = async () => (await one("select usage_summary($1,7) as usage",[USER])).usage;
    await addProfile("another");
    await db.exec(`
      insert into optimization_logs(user_id,site,score_after)
        select 'user_test','Claude',80 from generate_series(1,1501);
      insert into optimization_logs(user_id) values ('another');
      insert into credit_ledger(profile_clerk_id,delta,reason)
        values ('another',-10,'max_optimize'), ('user_test',40,'admin_grant');
    `);
    const paid = await reserve("paid-0001",{mode:"advanced",cost:5});
    assert.deepEqual((await read()).charges,[]);
    assert.equal(await settle(paid.reservation_id,{}),true);
    assert.equal(await refund(paid.reservation_id),false);
    const abandoned = await reserve("lost-0001");
    await age(abandoned.reservation_id,"1 day");
    await sweep();
    await sweep();
    const result = await read();
    assert.equal(result.activity[0].operations,1501);
    assert.equal(result.charges.length,1);
    assert.equal(result.charges[0].credits,5);
    assert.equal(result.charges[0].mode,"advanced");
    assert.equal(await balance(),45);
    assert.equal((await one("select has_function_privilege('authenticated','usage_summary(text,integer)','EXECUTE') ok")).ok,false);
  });
});
