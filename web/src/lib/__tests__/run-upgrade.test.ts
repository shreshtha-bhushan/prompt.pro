/** Which engine answers, and when the older one steps in for V4. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runUpgradeModel, type UpgradeModelParams } from "../run-upgrade.ts";
import { getModelSlot } from "../models.ts";
import type { OpenRouterRequest, OpenRouterResult } from "../openrouter.ts";

type Reply = string | { code: string; status: number };

function run(replies: Reply[], params: Partial<UpgradeModelParams> = {}) {
  const sent: OpenRouterRequest[] = [];
  const result = runUpgradeModel({
    request: { text: "Summarize this in 3 bullets" },
    mode: "quick",
    slot: getModelSlot("free", "quick", {}),
    requestId: "r",
    deadlineAt: Date.now() + 24_000,
    useV4: true,
    log: () => {},
    callModel: async (payload, requestId): Promise<OpenRouterResult> => {
      const reply = replies[sent.length];
      sent.push(payload);
      assert.ok(reply !== undefined, "one model call too many");
      return typeof reply === "string"
        ? { ok: true, content: reply, model: payload.model, requestId }
        : { ok: false, message: "x", model: payload.model, requestId, ...reply };
    },
    ...params,
  });
  return result.then((outcome) => ({ outcome, sent }));
}
const v4 = (compiledPrompt: string) =>
  JSON.stringify({ taskSpec: { taskType: "writing", complexity: "standard", constraints: ["in 3 bullets"] }, compiledPrompt });
const OLD = "**Role:** Editor. Summarize this in 3 bullets.";

describe("runUpgradeModel", () => {
  it("uses only the older engine while V4 is off", async () => {
    const { outcome, sent } = await run([OLD], { useV4: false });
    assert.ok(outcome.ok);
    assert.deepEqual([outcome.body.path, outcome.body.rewritten, sent.length], ["legacy", OLD, 1]);
    assert.match(sent[0].messages[0].content, /5-component decomposition/);
    assert.equal(sent[0].response_format, undefined);
  });

  it("returns V4's answer with one call when it is good", async () => {
    const { outcome, sent } = await run([v4("Condense the text into 3 bullets, one key point each.")]);
    assert.ok(outcome.ok);
    assert.deepEqual([outcome.body.path, outcome.charge, sent.length], ["v4", undefined, 1]);
  });

  for (const [name, first] of Object.entries<Reply>({
    "unreadable JSON": "Sure! Here it is",
    "a cut-off reply": { code: "OPT_TRUNCATED", status: 502 },
    "a timeout": { code: "OPT_TIMEOUT", status: 504 },
    "a request the provider refuses": { code: "OPT_PROVIDER_ERROR", status: 400 },
  })) {
    it(`lets the older engine answer after ${name}`, async () => {
      const { outcome, sent } = await run([first, OLD]);
      assert.ok(outcome.ok);
      assert.deepEqual([outcome.body.path, outcome.body.rewritten, sent.length], ["legacy", OLD, 2]);
    });
  }

  it("does not try again when the provider itself is unavailable or unpaid", async () => {
    for (const code of ["PROVIDER_RATE_LIMITED", "PROVIDER_CREDIT_LIMIT"]) {
      const { outcome, sent } = await run([{ code, status: 429 }]);
      assert.ok(!outcome.ok && outcome.code === code);
      assert.equal(sent.length, 1);
    }
  });

  it("does not add a call after a repair, which would break the agreed cost limit", async () => {
    const bad = "Condense the text into 7 bullets, one key point each.";
    const { outcome, sent } = await run([v4(bad), bad]);
    assert.ok(!outcome.ok && outcome.code === "OPT_VALIDATION_FAILED");
    assert.equal(sent.length, 2);
  });

  it("does not start the older engine without enough time", async () => {
    const { outcome, sent } = await run([{ code: "OPT_TIMEOUT", status: 504 }], { deadlineAt: Date.now() + 3_000 });
    assert.ok(!outcome.ok);
    assert.equal(sent.length, 1);
  });

  it("does not charge for a prompt V4 could not improve", async () => {
    const { outcome } = await run([v4("Summarize this in 3 bullets.")]);
    assert.ok(outcome.ok);
    assert.deepEqual([outcome.charge, outcome.body.unchanged], [false, true]);
  });
});
