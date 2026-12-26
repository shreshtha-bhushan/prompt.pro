import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLAN_CONFIG, planLabel } from "../plans.ts";

describe("plan names", () => {
  it("calls the top plan Ultra, and keeps Max as the name of a mode", () => {
    assert.equal(planLabel("max"), "Ultra");
    assert.equal(planLabel("plus"), "Plus");
    assert.equal(planLabel("free"), "Free");
    assert.equal(PLAN_CONFIG.max.modes.max.label, "Max");
  });

  it("shows Free when the plan is missing, and an unknown plan as it is", () => {
    assert.equal(planLabel(undefined), "Free");
    assert.equal(planLabel("team"), "team");
  });
});
