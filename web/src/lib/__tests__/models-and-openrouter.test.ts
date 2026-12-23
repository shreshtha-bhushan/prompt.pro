import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MAX_TOKENS,
  HARD_MAX_TOKENS_CAP,
  MODE_MODELS,
  TEMP_SINGLE_MODEL_OVERRIDE,
  V4_MODELS,
  capMaxTokens,
  getModelForMode,
  isAutocompleteEnabled,
} from "../models.ts";
import { callOpenRouter } from "../openrouter.ts";

describe("models configuration", () => {
  it("routes all 6 model slots to google/gemma-4-31b-it:free temporarily", () => {
    assert.equal(TEMP_SINGLE_MODEL_OVERRIDE, "google/gemma-4-31b-it:free");
    assert.equal(MODE_MODELS.quick, "google/gemma-4-31b-it:free");
    assert.equal(MODE_MODELS.advanced, "google/gemma-4-31b-it:free");
    assert.equal(MODE_MODELS.max, "google/gemma-4-31b-it:free");
    assert.equal(V4_MODELS.analyzer, "google/gemma-4-31b-it:free");
    assert.equal(V4_MODELS.compiler, "google/gemma-4-31b-it:free");
    assert.equal(V4_MODELS.ranker, "google/gemma-4-31b-it:free");
  });

  it("does not allow OPENROUTER_MODEL to override quick/advanced/max", () => {
    const prev = process.env.OPENROUTER_MODEL;
    process.env.OPENROUTER_MODEL = "some-other/model";
    try {
      assert.equal(getModelForMode("quick"), "google/gemma-4-31b-it:free");
      assert.equal(getModelForMode("advanced"), "google/gemma-4-31b-it:free");
      assert.equal(getModelForMode("max"), "google/gemma-4-31b-it:free");
    } finally {
      if (prev === undefined) delete process.env.OPENROUTER_MODEL;
      else process.env.OPENROUTER_MODEL = prev;
    }
  });

  it("disables autocomplete in dev by default behind AUTOCOMPLETE_ENABLED", () => {
    assert.equal(isAutocompleteEnabled({ NODE_ENV: "development" }), false);
    assert.equal(
      isAutocompleteEnabled({ NODE_ENV: "development", AUTOCOMPLETE_ENABLED: "true" }),
      true
    );
    assert.equal(isAutocompleteEnabled({ NODE_ENV: "production" }), true);
    assert.equal(
      isAutocompleteEnabled({ NODE_ENV: "production", AUTOCOMPLETE_ENABLED: "false" }),
      false
    );
  });

  it("caps max_tokens to HARD_MAX_TOKENS_CAP and defaults missing/invalid values", () => {
    assert.equal(capMaxTokens(undefined), DEFAULT_MAX_TOKENS);
    assert.equal(capMaxTokens(0), DEFAULT_MAX_TOKENS);
    assert.equal(capMaxTokens(-10), DEFAULT_MAX_TOKENS);
    assert.equal(capMaxTokens(256), 256);
    assert.equal(capMaxTokens(99999), HARD_MAX_TOKENS_CAP);
  });
});

describe("callOpenRouter 429 & max_tokens behavior", () => {
  it("never retries HTTP 429 and sends capped max_tokens", async () => {
    const prevKey = process.env.OPENROUTER_API_KEY;
    const prevFetch = globalThis.fetch;
    process.env.OPENROUTER_API_KEY = "test-key";

    let calls = 0;
    let sentMaxTokens: number | undefined;

    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init?.body ?? "{}"));
      sentMaxTokens = body.max_tokens;
      return new Response(
        JSON.stringify({ error: { message: "rate-limited upstream" } }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const res = await callOpenRouter(
        {
          model: "google/gemma-4-31b-it:free",
          messages: [{ role: "user", content: "hi" }],
          max_tokens: 9999,
        },
        "req-test-429",
        { maxRetries: 2, timeoutMs: 5000 }
      );
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.status, 429);
        assert.equal(res.code, "PROVIDER_RATE_LIMITED");
      }
      assert.equal(calls, 1);
      assert.equal(sentMaxTokens, HARD_MAX_TOKENS_CAP);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevKey;
    }
  });
});
