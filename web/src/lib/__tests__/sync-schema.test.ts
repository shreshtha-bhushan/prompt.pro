import { it } from "node:test";
import assert from "node:assert/strict";
import { syncActionSchema } from "../validations/api.ts";

const parse = (item: Record<string, unknown>) =>
  syncActionSchema.safeParse({ action: "bulkMerge", history: [{ text: "x", ...item }] });

it("accepts history items without scores", () => {
  for (const item of [{}, { score: null, scoreBefore: null }]) {
    const res = parse(item);
    assert.ok(res.success && res.data.action === "bulkMerge");
    assert.equal(res.data.history[0].score, 0);
    assert.equal(res.data.history[0].scoreBefore, 0);
  }
  assert.equal(parse({ score: "high" }).success, false);
});
