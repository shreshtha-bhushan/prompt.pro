import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPlanMap, checkoutPlanId } from "../whop-plans.ts";
import { contentSecurityPolicy } from "../csp.ts";

const env = {
  WHOP_PLUS_PRODUCT_ID: "prod_plus",
  WHOP_MAX_PRODUCT_ID: "prod_max",
  WHOP_PLUS_PLAN_ID_MONTHLY: "plan_plus_m",
  WHOP_MAX_PLAN_ID_ANNUAL: "plan_max_y",
};

describe("checkoutPlanId", () => {
  it("returns the plan ID for the chosen tier and period", () => {
    assert.equal(checkoutPlanId(env, "plus", "monthly"), "plan_plus_m");
    assert.equal(checkoutPlanId(env, "max", "annual"), "plan_max_y");
  });
  it("never offers a product ID, which Whop's checkout cannot open", () => {
    assert.equal(checkoutPlanId(env, "max", "monthly"), null);
    assert.equal(checkoutPlanId({ WHOP_PLUS_PLAN_ID_MONTHLY: "prod_plus" }, "plus", "monthly"), null);
  });
  it("returns null for a tier or period that is not sold", () => {
    assert.equal(checkoutPlanId(env, "free", "monthly"), null);
    assert.equal(checkoutPlanId(env, "plus", "weekly"), null);
  });
});

describe("buildPlanMap", () => {
  it("maps plan and product IDs, skipping the ones not set", () => {
    assert.deepEqual(buildPlanMap(env), {
      plan_plus_m: { tier: "plus", period: "monthly" },
      plan_max_y: { tier: "max", period: "annual" },
      prod_plus: { tier: "plus", period: "monthly" },
      prod_max: { tier: "max", period: "monthly" },
    });
  });
});

describe("content security policy", () => {
  const sources = (name: string) =>
    contentSecurityPolicy.split(";").map((d) => d.trim().split(" ")).find(([d]) => d === name) ?? [];

  it("lets Whop's checkout load its script and frames", () => {
    assert.ok(sources("script-src").includes("https://cdn.whop.com"));
    assert.ok(sources("frame-src").includes("https://cdn.whop.com"));
  });

  it("lets Clerk's background worker start", () => {
    assert.ok(sources("worker-src").includes("blob:"));
  });

  it("lets Clerk load with test keys and with live ones", () => {
    for (const name of ["script-src", "connect-src", "frame-src"]) {
      assert.ok(sources(name).includes("https://*.clerk.accounts.dev"), name);
      assert.ok(sources(name).includes("https://clerk.promptpro.one"), name);
    }
  });
});
