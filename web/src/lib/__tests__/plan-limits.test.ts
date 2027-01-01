import { test } from "node:test";
import assert from "node:assert/strict";
import { featureLimits } from "../plans.ts";

test("the extension gets the limits of the plan the user pays for", () => {
  assert.deepEqual(featureLimits("free", false), { savedPrompts: 25, contextBlocks: 15 });
  assert.deepEqual(featureLimits("plus", false), { savedPrompts: 250, contextBlocks: 100 });
  assert.deepEqual(featureLimits("max", false), { savedPrompts: "unlimited", contextBlocks: "unlimited" });
});

test("admins have no limits, and an unknown plan gets the Free ones", () => {
  assert.deepEqual(featureLimits("free", true), { savedPrompts: "unlimited", contextBlocks: "unlimited" });
  assert.deepEqual(featureLimits("something", false), { savedPrompts: 25, contextBlocks: 15 });
});
