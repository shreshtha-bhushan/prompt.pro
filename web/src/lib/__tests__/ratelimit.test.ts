import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { rateLimit, buildRateLimitResponse, redisCredentials } from "../ratelimit.ts";

const realFetch = globalThis.fetch;
const realError = console.error;
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

describe("rate limiting while Upstash is down", () => {
  it("still blocks the 21st optimize request and stops calling Upstash after one failure", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://gone.upstash.invalid";
    process.env.UPSTASH_REDIS_REST_TOKEN = "t";
    let calls = 0;
    console.error = () => {};
    globalThis.fetch = (async () => { calls += 1; throw new TypeError("fetch failed"); }) as typeof fetch;

    const results = [];
    for (let i = 0; i < 21; i++) results.push(await rateLimit("optimize", "user_1"));
    assert.equal(results.filter((r) => r.success).length, 20);
    assert.equal(results[20].success, false);
    assert.ok(calls <= 2, `Upstash was called ${calls} times during an outage`);

    assert.equal((await rateLimit("optimize", "user_2")).success, true);
    const res = buildRateLimitResponse(results[20]);
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get("Retry-After")) >= 1);
  });
});

it("prefers the connected store over the archived one, and never mixes their settings", () => {
  const old = { KV_REST_API_URL: "old-url", KV_REST_API_TOKEN: "old-token" };
  const current = { STORAGE_KV_REST_API_URL: "new-url", STORAGE_KV_REST_API_TOKEN: "new-token" };
  assert.deepEqual(redisCredentials({ ...old, ...current }), { url: "new-url", token: "new-token" });
  assert.deepEqual(redisCredentials({ ...old, STORAGE_KV_REST_API_URL: "new-url" }), {
    url: "old-url",
    token: "old-token",
  });
  assert.deepEqual(redisCredentials({}), { url: undefined, token: undefined });
});
