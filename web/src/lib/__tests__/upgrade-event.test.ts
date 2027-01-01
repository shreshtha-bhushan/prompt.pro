import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { upgradeEvent } from "../upgrade-event.ts";

const asked = { userId: "user_1", requestId: "req-12345", mode: "advanced" as const, strategy: "enhance" };

describe("upgradeEvent", () => {
  it("tells of an upgrade in the dashboard without its text", () => {
    const event = upgradeEvent(asked, { status: 200, cost: 5, body: { rewritten: "SECRETTEXT", path: "llm" } });
    assert.deepEqual(event, {
      distinctId: "user_1",
      event: "optimization_run",
      properties: { source: "dashboard", is_local: false, mode: "advanced", strategy: "enhance", cost: 5, requestId: "req-12345" },
    });
  });
  it("tells why one failed, without the message", () => {
    const event = upgradeEvent(asked, { status: 402, cost: 5, body: { code: "INSUFFICIENT_CREDITS", message: "Insufficient credits (0 remaining, 5 required)." } });
    assert.deepEqual(event, {
      distinctId: "user_1",
      event: "optimization_failed",
      properties: { source: "dashboard", mode: "advanced", strategy: "enhance", error_type: "INSUFFICIENT_CREDITS", requestId: "req-12345" },
    });
  });
  it("counts an upgrade once, however often it is asked for", () => {
    assert.equal(upgradeEvent(asked, { status: 200, cost: 0, replayed: true, body: {} }), null);
    for (const code of ["REQUEST_IN_PROGRESS", "REQUEST_ALREADY_COMPLETED", "REQUEST_ID_REUSED"])
      assert.equal(upgradeEvent(asked, { status: 409, cost: 5, body: { code } }), null, code);
  });
  it("does not pass on a strategy that is not a plain name", () => {
    const event = upgradeEvent({ ...asked, strategy: "my secret words" }, { status: 200, cost: 5, body: {} });
    assert.equal(event?.properties.strategy, "other");
  });
});
