import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { enforceWhopSubscription } from "../whop-gate.ts";

describe("enforceWhopSubscription", () => {
  it("allows admins without calling Whop or downgrading", async () => {
    let checked = false;
    let downgraded = false;
    const res = await enforceWhopSubscription({
      userId: "user_admin",
      isAdmin: true,
      whopCustomerId: "cust_123",
      checkAccess: async () => {
        checked = true;
        return false;
      },
      downgradeProfile: async () => {
        downgraded = true;
      },
    });

    assert.deepEqual(res, { allowed: true });
    assert.equal(checked, false);
    assert.equal(downgraded, false);
  });

  it("allows free users without whop_customer_id without calling Whop", async () => {
    let checked = false;
    const res = await enforceWhopSubscription({
      userId: "user_free",
      isAdmin: false,
      whopCustomerId: null,
      checkAccess: async () => {
        checked = true;
        return false;
      },
      downgradeProfile: async () => {},
    });

    assert.deepEqual(res, { allowed: true });
    assert.equal(checked, false);
  });

  it("allows active paid subscribers and does not downgrade", async () => {
    let downgraded = false;
    let inactiveCalled = false;
    const res = await enforceWhopSubscription({
      userId: "user_paid",
      isAdmin: false,
      whopCustomerId: "cust_active",
      checkAccess: async (id) => id === "cust_active",
      downgradeProfile: async () => {
        downgraded = true;
      },
      onInactive: () => {
        inactiveCalled = true;
      },
    });

    assert.deepEqual(res, { allowed: true });
    assert.equal(downgraded, false);
    assert.equal(inactiveCalled, false);
  });

  it("blocks canceled subscribers, downgrades profile, and triggers inactive callback", async () => {
    const events: string[] = [];
    const res = await enforceWhopSubscription({
      userId: "user_canceled",
      isAdmin: false,
      whopCustomerId: "cust_canceled",
      checkAccess: async () => {
        events.push("checkAccess");
        return false;
      },
      downgradeProfile: async (uid) => {
        events.push(`downgrade:${uid}`);
      },
      onInactive: async () => {
        events.push("onInactive");
      },
    });

    assert.deepEqual(res, { allowed: false, code: "SUBSCRIPTION_INACTIVE" });
    assert.deepEqual(events, [
      "checkAccess",
      "downgrade:user_canceled",
      "onInactive",
    ]);
  });
});
