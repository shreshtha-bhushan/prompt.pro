import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { callOpenRouter } from "../openrouter.ts";
import { FALLBACK_MODELS, MODE_MODELS, V4_MODELS, getFallbackModel } from "../models.ts";

const realFetch = globalThis.fetch;
const realKey = process.env.OPENROUTER_API_KEY;
let calls: string[] = [];

const ok = () =>
  Response.json({ choices: [{ message: { content: "done" }, finish_reason: "stop" }] });
const err = (status: number, metadata: object = {}, headers: Record<string, string> = {}) =>
  Response.json({ error: { message: "x", metadata } }, { status, headers });

function script(...replies: Array<Response | "hang">) {
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)).model);
    const next = replies.shift();
    if (next === "hang") {
      return new Promise((_, reject) =>
        init.signal!.addEventListener("abort", () =>
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
        )
      );
    }
    return next ?? err(500);
  }) as typeof fetch;
}

const call = (config: object) =>
  callOpenRouter({ model: "a", messages: [] }, "req", { maxRetries: 0, timeoutMs: 5_000, ...config });

beforeEach(() => {
  calls = [];
  process.env.OPENROUTER_API_KEY = "test";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = realKey;
});

describe("OpenRouter fallback and deadline", () => {
  it("tries the fallback once after a 429 and reports the model that answered", async () => {
    script(err(429), ok());
    const res = await call({ fallbackModel: "b", deadlineAt: Date.now() + 20_000 });
    assert.equal(res.ok, true);
    assert.equal(res.model, "b");
    assert.deepEqual(calls, ["a", "b"]);
  });

  it("keeps the first error and its Retry-After if the fallback fails too", async () => {
    script(err(429, {}, { "Retry-After": "12" }), err(503));
    const res = await call({ fallbackModel: "b" });
    assert.ok(!res.ok);
    assert.equal(res.code, "PROVIDER_RATE_LIMITED");
    assert.equal(res.retryAfterSeconds, 12);
    assert.equal(calls.length, 2);
  });

  it("does not start a fallback that cannot finish, or one for our own account errors", async () => {
    script(err(429));
    await call({ fallbackModel: "b", deadlineAt: Date.now() + 2_000 });
    script(err(402));
    const res = await call({ fallbackModel: "b" });
    assert.ok(!res.ok && res.code === "PROVIDER_CREDIT_LIMIT" && res.status === 402);
    assert.deepEqual(calls, ["a", "a"]);
  });

  it("waits out a short in-flight budget 402, and reports a long one as busy", async () => {
    const budget = (seconds: string) =>
      err(402, { limit_source: "openrouter_in_flight_budget" }, { "Retry-After": seconds });
    script(budget("0"), ok());
    assert.equal((await call({ deadlineAt: Date.now() + 20_000 })).ok, true);
    script(budget("30"));
    const res = await call({ deadlineAt: Date.now() + 20_000 });
    assert.ok(!res.ok);
    assert.deepEqual([res.status, res.code, res.retryAfterSeconds], [429, "PROVIDER_BUDGET_BUSY", 30]);
  });

  it("stops at the deadline even when retries remain", async () => {
    script("hang", "hang", "hang");
    const start = Date.now();
    const res = await call({ maxRetries: 2, deadlineAt: start + 800 });
    assert.ok(!res.ok && res.code === "OPT_TIMEOUT");
    assert.ok(Date.now() - start < 1_500);
    assert.equal(calls.length, 1);
  });

  it("has a fallback from another provider for every paid model, and none under MODEL_OVERRIDE", () => {
    for (const model of [...Object.values(MODE_MODELS), ...Object.values(V4_MODELS)]) {
      const fallback = getFallbackModel(model, {});
      assert.ok(fallback, model);
      assert.notEqual(fallback.split("/")[0], model.split("/")[0]);
    }
    assert.equal(getFallbackModel(Object.keys(FALLBACK_MODELS)[0], { MODEL_OVERRIDE: "x" }), null);
  });
});
