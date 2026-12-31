import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { failureText, modeFor, upgradeCost } from "../costs.ts";

describe("what an upgrade costs", () => {
  it("follows the strategy while no mode is asked for", () => {
    assert.deepEqual(["enhance", "concise", "elaborate", "role", "cot", "fewshot", undefined].map((s) => modeFor(s)), ["quick", "quick", "advanced", "advanced", "advanced", "quick", "quick"]);
    assert.deepEqual(["enhance", "concise", "elaborate", "role"].map((s) => upgradeCost(s)), [1, 1, 5, 5]);
  });
  it("a mode that is asked for wins", () => {
    assert.equal(modeFor("elaborate", "quick"), "quick");
    assert.equal(upgradeCost("enhance", "max"), 10);
  });
});

describe("what went wrong", () => {
  it("repeats the server's own words about credits", () => {
    const message = "The model did not answer. Any deducted credits have been refunded.";
    assert.deepEqual(failureText(502, { code: "OPT_PROVIDER_ERROR", message }), { title: "This upgrade did not finish", text: message, retry: true });
    assert.equal(failureText(402, { code: "INSUFFICIENT_CREDITS", message: "Insufficient credits (0 remaining, 5 required)." }).text, "Insufficient credits (0 remaining, 5 required).");
  });
  it("says nothing about credits that no answer confirmed", () => {
    for (const lost of [failureText(null, null), failureText(504, null), failureText(502, {})]) {
      assert.equal(lost.title, "We don’t know yet whether this finished");
      assert.doesNotMatch(lost.text, /no credits|not been charged|refund|returned/i);
      assert.equal(lost.retry, true);
    }
  });
  it("offers another try only where it can help", () => {
    const retry = (status: number, code: string) => failureText(status, { code, message: "m" }).retry;
    assert.deepEqual([retry(401, "AUTH_REQUIRED"), retry(402, "INSUFFICIENT_CREDITS"), retry(403, "TIER_LOCKED"), retry(413, "PROMPT_TOO_LONG"), retry(409, "REQUEST_ALREADY_COMPLETED"), retry(400, "VALIDATION_FAILED")], [false, false, false, false, false, false]);
    assert.deepEqual([retry(429, "RATE_LIMITED"), retry(503, "DB_ERROR"), retry(500, "OPT_INTERNAL_ERROR")], [true, true, true]);
  });
});
