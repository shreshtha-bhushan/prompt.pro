/** Whop events, in the shapes Whop documents, applied to the real billing SQL. */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createBillingDb } from "./billing-db.ts";
import { applyWhopEvent, endSubscription } from "../whop-apply.ts";
import { buildPlanMap } from "../whop-plans.ts";

type Row = Record<string, unknown>;
const USER = "user_1";
const planMap = buildPlanMap({
  WHOP_PLUS_PRODUCT_ID: "prod_plus",
  WHOP_PLUS_PLAN_ID_MONTHLY: "plan_plus_m",
  WHOP_MAX_PLAN_ID_MONTHLY: "plan_max_m",
});

let db: PGlite;
let seq = 0;
let cancelled: string[] = [];
let cancelError: Error | null = null;
before(async () => { db = await createBillingDb(); });
after(() => db.close());
beforeEach(async () => {
  cancelled = [];
  cancelError = null;
  await db.exec("delete from credit_ledger; delete from whop_webhook_events; delete from profiles;");
  await db.query(
    "insert into profiles (id, clerk_id, plan_tier, plan_status, credits_balance) values (gen_random_uuid(), $1, 'free', 'none', 50)",
    [USER]
  );
});

const profile = async () => (await db.query<Row>("select * from profiles where clerk_id=$1", [USER])).rows[0];

async function send(type: string, data: Row, minute = 0, id = `evt_${++seq}`) {
  const event = { type, data, timestamp: new Date(Date.UTC(2026, 11, 26, 0, minute)).toISOString() };
  await db.query(
    "insert into whop_webhook_events (event_id,event_type,payload) values ($1,$2,$3) on conflict do nothing",
    [id, type, JSON.stringify(event)]
  );
  return applyWhopEvent(event, new Headers(), id, {
    planMap,
    ensureProfile: async () => true,
    findUserByMembership: async (membership) =>
      ((await db.query<Row>("select clerk_id from profiles where whop_membership_id=$1", [membership])).rows[0]
        ?.clerk_id as string | undefined) ?? null,
    apply: async (p) => {
      try {
        const { rows } = await db.query<Row>(
          "select apply_whop_event($1,$2,$3,$4,$5,$6,$7,$8) r",
          [p.p_event_id, p.p_clerk_id, p.p_kind, p.p_tier, p.p_period, p.p_customer_id, p.p_membership_id, p.p_event_at]
        );
        return { data: rows[0].r as Row, error: null };
      } catch (err) {
        return { data: null, error: err as Error };
      }
    },
    userEvents: async (clerkId) =>
      (await db.query<Row>("select event_type, payload, created_at from whop_webhook_events where profile_clerk_id=$1", [clerkId])).rows as never,
    cancelMembership: async (id) => {
      if (cancelError) throw cancelError;
      cancelled.push(id);
    },
    reopenEvent: async (id) => {
      await db.query("update whop_webhook_events set processed_at=null where event_id=$1", [id]);
    },
  });
}

const payment = (extra: Row = {}) => ({
  id: "pay_1", variant_id: "plan_plus_m", product_id: "prod_plus", membership_id: "mem_1",
  user: { id: "user_whop" }, metadata: { clerk_user_id: USER }, ...extra,
});
const membership = (status: string, extra: Row = {}) => ({
  id: "mem_1", status, variant_id: "plan_plus_m", product_id: "prod_plus", user_id: "user_whop",
  metadata: {}, cancel_at_period_end: false, ...extra,
});

describe("applyWhopEvent", () => {
  it("upgrades the buyer after a payment, using the variant ID Whop sends", async () => {
    const r = await send("payment.succeeded", payment({ variant_id: "plan_max_m", product_id: "prod_unknown" }));
    assert.equal(r.outcome, "handled");
    const p = await profile();
    assert.deepEqual(
      [p.plan_tier, p.plan_status, p.credits_balance, p.whop_membership_id, p.whop_customer_id],
      ["max", "active", 2000, "mem_1", "user_whop"]
    );
  });

  for (const status of ["canceled", "expired"]) {
    it(`moves the user to Free when the membership is ${status}, without metadata`, async () => {
      await send("payment.succeeded", payment(), 0);
      assert.equal((await send("membership.updated", membership(status), 5)).outcome, "handled");
      const p = await profile();
      assert.deepEqual([p.plan_tier, p.plan_status, p.credits_balance], ["free", "canceled", 50]);
    });
  }

  it("keeps the plan until the paid period ends when a cancellation is only scheduled", async () => {
    await send("payment.succeeded", payment(), 0);
    await db.query("update profiles set credits_balance=3, credits_reset_at=now()+interval '2 days'");
    await send("membership.updated", membership("active", { cancel_at_period_end: true }), 5);
    const p = await profile();
    assert.deepEqual([p.plan_tier, p.credits_balance], ["plus", 3]);
  });

  it("refills a renewal that arrives without metadata", async () => {
    await send("payment.succeeded", payment(), 0);
    await db.query("update profiles set credits_balance=3, credits_reset_at=now()+interval '1 hour'");
    await send("payment.succeeded", payment({ id: "pay_2", metadata: {} }), 5);
    assert.equal((await profile()).credits_balance, 500);
  });

  it("reports a paid plan it cannot match to a user, and leaves it unprocessed", async () => {
    const r = await send("payment.succeeded", payment({ metadata: {}, membership_id: "mem_unknown" }));
    assert.equal(r.outcome, "orphan");
    const { rows } = await db.query<Row>("select processed_at from whop_webhook_events order by created_at desc limit 1");
    assert.equal(rows[0].processed_at, null);
  });

  it("ignores a sale of something that is not a PromptPro plan", async () => {
    const r = await send("payment.succeeded", payment({ metadata: {}, membership_id: "mem_x", variant_id: "plan_x", product_id: "prod_x" }));
    assert.equal(r.outcome, "nothing_to_do");
  });

  it("asks for a retry when our own checkout sold an unknown plan", async () => {
    await assert.rejects(send("payment.succeeded", payment({ variant_id: "plan_x", product_id: "prod_x" })), /no matching plan/);
  });

  it("keeps a paying user's plan when a card is declined on another checkout", async () => {
    await send("payment.succeeded", payment(), 0);
    await send("payment.failed", payment({ id: "pay_9", variant_id: "plan_max_m", membership_id: null }), 5);
    await send("payment.failed", payment({ id: "pay_10", variant_id: "plan_max_m", membership_id: "mem_2" }), 6);
    assert.equal((await profile()).plan_tier, "plus");
  });

  it("still ends the plan when its own renewal fails", async () => {
    await send("payment.succeeded", payment(), 0);
    await send("payment.failed", payment({ id: "pay_2" }), 5);
    const p = await profile();
    assert.deepEqual([p.plan_tier, p.plan_status], ["free", "past_due"]);
  });

  // Layout of a test event the live v1 webhook delivered on 2026-12-26
  it("reads v1 events, where the plan and membership are nested objects", async () => {
    const paid = {
      id: "pay_1", status: "paid", metadata: { clerk_user_id: "user_1" },
      plan: { id: "plan_plus_m", metadata: {} }, product: { id: "prod_plus" },
      membership: { id: "mem_1", status: "active" }, user: { id: "user_whop" },
    };
    const r = await send("payment.succeeded", paid);
    assert.deepEqual([r.outcome, r.membershipId, r.plan?.tier, r.plan?.period], ["handled", "mem_1", "plus", "monthly"]);
    const ended = await send("membership.deactivated", { id: "mem_1", status: "canceled", metadata: {} }, 5);
    assert.deepEqual([ended.outcome, ended.kind, ended.clerkUserId], ["handled", "deactivate", "user_1"]);
  });

  it("does not fail when a deleted user's membership ends", async () => {
    const r = await send("membership.updated", membership("canceled", { metadata: { clerk_user_id: "gone" } }));
    assert.equal(r.outcome, "nothing_to_do");
  });
});

describe("buying another plan", () => {
  const ultra = (extra: Row = {}) =>
    payment({ id: "pay_2", variant_id: "plan_max_m", product_id: "prod_max", membership_id: "mem_2", ...extra });
  const unprocessed = async () =>
    (await db.query<Row>("select event_id from whop_webhook_events where processed_at is null")).rows.map((r) => r.event_id);

  it("cancels the old subscription once the new payment succeeds, not before", async () => {
    await send("membership.activated", membership("active"), 0);
    await send("payment.succeeded", payment(), 1);
    await send("membership.activated", membership("active", { id: "mem_2", variant_id: "plan_max_m" }), 10);
    assert.deepEqual(cancelled, []);
    await send("payment.succeeded", ultra(), 11);
    assert.deepEqual(cancelled, ["mem_1"]);
    const p = await profile();
    assert.deepEqual([p.plan_tier, p.plan_status, p.whop_membership_id], ["max", "active", "mem_2"]);
  });

  it("stays on the new plan when Whop reports that the old one ended", async () => {
    await send("payment.succeeded", payment(), 0);
    await send("payment.succeeded", ultra(), 10);
    await send("membership.deactivated", membership("canceled", { metadata: { clerk_user_id: USER } }), 11);
    assert.equal((await profile()).plan_tier, "max");
    // and a later renewal has nothing left to cancel
    await send("payment.succeeded", ultra({ id: "pay_3" }), 50);
    assert.deepEqual(cancelled, ["mem_1"]);
  });

  it("cancels nothing on a first purchase or a renewal", async () => {
    await send("payment.succeeded", payment(), 0);
    await send("payment.succeeded", payment({ id: "pay_2", metadata: {} }), 50);
    assert.deepEqual(cancelled, []);
  });

  it("never cancels a newer subscription because an old one renewed", async () => {
    await send("payment.succeeded", payment(), 0);
    await send("payment.succeeded", ultra(), 10);
    cancelled = [];
    await send("payment.succeeded", payment({ id: "pay_3" }), 50);
    assert.ok(!cancelled.includes("mem_2"));
  });

  it("does not try to cancel a checkout that was declined", async () => {
    await send("payment.succeeded", payment(), 0);
    await send("payment.failed", payment({ id: "pay_8", membership_id: "mem_declined" }), 5);
    await send("payment.succeeded", ultra(), 10);
    assert.deepEqual(cancelled, ["mem_1"]);
  });

  it("upgrades at once when Whop is unreachable, and cancels on the retry without new credits", async () => {
    await send("payment.succeeded", payment(), 0);
    cancelError = new Error("network");
    await assert.rejects(send("payment.succeeded", ultra(), 10, "evt_retry"), /network/);
    assert.equal((await profile()).plan_tier, "max");
    assert.deepEqual(await unprocessed(), ["evt_retry"]);

    cancelError = null;
    await db.exec("update profiles set credits_balance = 1200");
    await send("payment.succeeded", ultra(), 10, "evt_retry");
    assert.deepEqual(cancelled, ["mem_1"]);
    assert.equal((await profile()).credits_balance, 1200);
    assert.deepEqual(await unprocessed(), []);
  });

  it("reports a refusal that a retry cannot fix, and leaves the event open", async () => {
    await send("payment.succeeded", payment(), 0);
    cancelError = Object.assign(new Error("missing permission"), { status: 403 });
    const r = await send("payment.succeeded", ultra(), 10, "evt_refused");
    assert.deepEqual([r.outcome, r.stillActive], ["handled", ["mem_1"]]);
    assert.equal((await profile()).plan_tier, "max");
    assert.deepEqual(await unprocessed(), ["evt_refused"]);
  });
});

describe("endSubscription", () => {
  const refused = (status: number) => Object.assign(new Error("refused"), { status });
  const whop = (error: Error | null, status = "active") => ({
    cancel: async () => { if (error) throw error; },
    retrieve: async () => ({ status }),
  });

  it("accepts Whop's refusal when the subscription has already ended", async () => {
    // Sandbox, 2026-12-26: cancelling twice answers 400 "This membership has already been terminated."
    await endSubscription(whop(refused(400), "canceled"), "mem_1");
    await endSubscription(whop(refused(400), "expired"), "mem_1");
  });

  it("still fails when the subscription is active or Whop is unreachable", async () => {
    await assert.rejects(endSubscription(whop(refused(400), "active"), "mem_1"), /refused/);
    await assert.rejects(endSubscription(whop(refused(403), "canceled"), "mem_1"), /refused/);
    await assert.rejects(endSubscription(whop(new Error("network"), "canceled"), "mem_1"), /network/);
  });
});
