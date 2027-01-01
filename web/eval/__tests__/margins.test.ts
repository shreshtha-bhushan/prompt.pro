import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planRunCosts, worstCaseMargin } from "../margins.ts";
import { CREDIT_COSTS, PLAN_CONFIG } from "../../src/lib/plans.ts";

describe("worst-case margin", () => {
  it("assumes every credit goes to the mode that costs most per credit", () => {
    const m = worstCaseMargin("max", { quick: 0.0007, advanced: 0.012, max: 0.05 })!;
    assert.equal(m.worstMode, "max");
    assert.ok(Math.abs(m.aiUsd - 10.55) < 0.001, String(m.aiUsd));
    assert.ok(Math.abs(m.marginUsd - 12.225) < 0.001, String(m.marginUsd));
  });

  it("ignores modes the plan does not include", () => {
    const m = worstCaseMargin("plus", { quick: 0.0007, advanced: 0.012 })!;
    assert.equal(m.worstMode, "advanced");
    assert.ok(Math.abs(m.aiUsd - 1.266) < 0.001, String(m.aiUsd));
  });

  it("returns null when a cost is missing instead of guessing", () => {
    assert.equal(worstCaseMargin("max", { quick: 0.001 }), null);
  });
});

describe("margins with the configured slots and token limits", () => {
  it("stay above the agreed floors even when every credit goes to the costliest mode", () => {
    assert.ok(worstCaseMargin("plus", planRunCosts("plus"))!.marginPct >= 75);
    assert.ok(worstCaseMargin("max", planRunCosts("max"))!.marginPct >= 75);
  });

  it("keep a Free user under $0.20 a month", () => {
    const { quick, advanced } = planRunCosts("free");
    const perCredit = Math.max(quick! / CREDIT_COSTS.quick, advanced! / CREDIT_COSTS.advanced);
    assert.ok(perCredit * PLAN_CONFIG.free.monthlyCredits * 1.055 < 0.2);
  });
});
