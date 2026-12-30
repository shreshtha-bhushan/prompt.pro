import { it } from "node:test";
import assert from "node:assert/strict";
import { modeFor as mapStrategyToMode } from "../dashboard/costs.ts";
import { CREDIT_COSTS, PLAN_CONFIG } from "../plans.ts";
it("keeps explicit modes, legacy defaults and plan prices consistent", () => {
  assert.equal(mapStrategyToMode("elaborate"), "advanced");
  assert.equal(mapStrategyToMode("elaborate", "quick"), "quick");
  assert.equal(mapStrategyToMode("enhance", "max"), "max");
  for (const plan of Object.values(PLAN_CONFIG)) {
    for (const mode of ["quick", "advanced", "max"] as const) {
      assert.equal(plan.modes[mode].credits, CREDIT_COSTS[mode]);
    }
  }
});
