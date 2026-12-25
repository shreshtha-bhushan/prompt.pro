import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveActiveTier, type WhopGateOptions } from "../whop-gate.ts";

async function run(opts: Partial<WhopGateOptions>, access = false) {
  const events: string[] = [];
  const result = await resolveActiveTier({
    tier: "plus",
    isAdmin: false,
    whopCustomerId: "cus_1",
    checkAccess: async (id) => {
      events.push(`check:${id}`);
      return access;
    },
    downgradeProfile: async (id) => {
      events.push(`downgrade:${id}`);
    },
    ...opts,
  });
  return { ...result, events };
}

describe("resolveActiveTier", () => {
  it("never checks a Free user, even one with a past subscription", async () => {
    assert.deepEqual(await run({ tier: "free" }), { tier: "free", lapsed: false, events: [] });
  });
  it("does not check admins or profiles without a Whop customer", async () => {
    assert.deepEqual((await run({ isAdmin: true })).events, []);
    assert.deepEqual((await run({ whopCustomerId: null })).events, []);
  });
  it("keeps an active subscriber's plan", async () => {
    assert.deepEqual(await run({}, true), { tier: "plus", lapsed: false, events: ["check:cus_1"] });
  });
  it("moves a lapsed subscriber to Free", async () => {
    assert.deepEqual(await run({ tier: "max" }), {
      tier: "free",
      lapsed: true,
      events: ["check:cus_1", "downgrade:cus_1"],
    });
  });
});
