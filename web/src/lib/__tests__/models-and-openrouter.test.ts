import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MAX_TOKENS,
  HARD_MAX_TOKENS_CAP,
  MODE_MODELS,
  V4_MODELS,
  capMaxTokens,
  getModelForMode,
  getModelOverride,
  getV4Model,
  isAutocompleteEnabled,
  shouldDisableReasoning,
  promptLengthForTokens,
  sizeMaxTokensForInput,
} from "../models.ts";
import { callOpenRouter } from "../openrouter.ts";

describe("models configuration", () => {
  it("uses paid picks when MODEL_OVERRIDE is unset", () => {
    const cleanEnv = { NODE_ENV: "production" };
    assert.equal(getModelOverride(cleanEnv), null);
    assert.equal(MODE_MODELS.quick, "anthropic/claude-haiku-5.5");
    assert.equal(MODE_MODELS.advanced, "anthropic/claude-sonnet-5.6");
    assert.equal(MODE_MODELS.max, "openai/gpt-4o");
    assert.equal(V4_MODELS.analyzer, "anthropic/claude-haiku-5.5");
    assert.equal(V4_MODELS.compiler, "anthropic/claude-sonnet-5.6");
    assert.equal(V4_MODELS.ranker, "openai/gpt-5.6-terra");

    assert.equal(getModelForMode("quick", cleanEnv), "anthropic/claude-haiku-5.5");
    assert.equal(getModelForMode("advanced", cleanEnv), "anthropic/claude-sonnet-5.6");
    assert.equal(getModelForMode("max", cleanEnv), "openai/gpt-4o");
    assert.equal(getV4Model("analyzer", cleanEnv), "anthropic/claude-haiku-5.5");
    assert.equal(getV4Model("compiler", cleanEnv), "anthropic/claude-sonnet-5.6");
    assert.equal(getV4Model("ranker", cleanEnv), "openai/gpt-5.6-terra");
  });

  it("overrides all 6 slots when MODEL_OVERRIDE is set", () => {
    const overrideEnv = { MODEL_OVERRIDE: "google/gemma-4-31b-it:free" };
    assert.equal(getModelOverride(overrideEnv), "google/gemma-4-31b-it:free");
    assert.equal(getModelForMode("quick", overrideEnv), "google/gemma-4-31b-it:free");
    assert.equal(getModelForMode("advanced", overrideEnv), "google/gemma-4-31b-it:free");
    assert.equal(getModelForMode("max", overrideEnv), "google/gemma-4-31b-it:free");
    assert.equal(getV4Model("analyzer", overrideEnv), "google/gemma-4-31b-it:free");
    assert.equal(getV4Model("compiler", overrideEnv), "google/gemma-4-31b-it:free");
    assert.equal(getV4Model("ranker", overrideEnv), "google/gemma-4-31b-it:free");
  });

  it("does not allow OPENROUTER_MODEL to override quick/advanced/max or V4 roles", () => {
    const env = { OPENROUTER_MODEL: "some-other/model" };
    assert.equal(getModelForMode("quick", env), "anthropic/claude-haiku-5.5");
    assert.equal(getModelForMode("advanced", env), "anthropic/claude-sonnet-5.6");
    assert.equal(getModelForMode("max", env), "openai/gpt-4o");
    assert.equal(getV4Model("analyzer", env), "anthropic/claude-haiku-5.5");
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

  it("sizes max_tokens upward for long 10,000-character prompts", () => {
    assert.equal(sizeMaxTokensForInput(100), DEFAULT_MAX_TOKENS);
    const sizedLong = sizeMaxTokensForInput(10_000);
    assert.ok(sizedLong > 3000, `Expected >3000 for 10k chars, got ${sizedLong}`);
    assert.ok(sizedLong <= HARD_MAX_TOKENS_CAP);
  });

  it("gives non-Latin prompts about one token per character", () => {
    const size = (text: string) => sizeMaxTokensForInput(promptLengthForTokens(text));
    assert.equal(promptLengthForTokens("plain — English’s text"), 22);
    for (const text of ["请帮我写一篇关于茶的文章".repeat(125), "चाय के बारे में लिखो ".repeat(75)]) {
      assert.ok(size(text) > text.length, `${text.length} chars got ${size(text)} tokens`);
    }
    assert.equal(size("a".repeat(1500)), sizeMaxTokensForInput(1500));
  });

  it("disables reasoning only for allowlisted models", () => {
    assert.equal(shouldDisableReasoning("nvidia/nemotron-3.5-super-vl:free"), true);
    assert.equal(shouldDisableReasoning("nvidia/nemotron-3.5-lightning:free"), true);
    assert.equal(shouldDisableReasoning("anthropic/claude-haiku-5.5"), false);
    assert.equal(shouldDisableReasoning("z-ai/glm-5.3:free"), false);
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

  it("treats finish_reason='length' as OPT_TRUNCATED failure without retrying", async () => {
    const prevKey = process.env.OPENROUTER_API_KEY;
    const prevFetch = globalThis.fetch;
    process.env.OPENROUTER_API_KEY = "test-key";

    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "length",
              message: { content: "Cut off mid-senten" },
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 1024, total_tokens: 1124 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const res = await callOpenRouter(
        {
          model: "google/gemma-4-31b-it:free",
          messages: [{ role: "user", content: "hi" }],
        },
        "req-test-trunc",
        { maxRetries: 2, timeoutMs: 5000 }
      );
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.status, 502);
        assert.equal(res.code, "OPT_TRUNCATED");
      }
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevKey;
    }
  });

  it("sends reasoning:{enabled:false} for allowlisted free models and omits it otherwise", async () => {
    const prevKey = process.env.OPENROUTER_API_KEY;
    const prevFetch = globalThis.fetch;
    process.env.OPENROUTER_API_KEY = "test-key";

    const sentBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content: "ok" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      await callOpenRouter(
        { model: "nvidia/nemotron-3.5-super-vl:free", messages: [{ role: "user", content: "hi" }] },
        "req-reason-off",
        { maxRetries: 0, timeoutMs: 5000 }
      );
      await callOpenRouter(
        { model: "anthropic/claude-haiku-5.5", messages: [{ role: "user", content: "hi" }] },
        "req-reason-default",
        { maxRetries: 0, timeoutMs: 5000 }
      );
      await callOpenRouter(
        {
          model: "z-ai/glm-5.3:free",
          messages: [{ role: "user", content: "hi" }],
        },
        "req-reason-mandatory",
        { maxRetries: 0, timeoutMs: 5000 }
      );
      assert.deepEqual(sentBodies[0].reasoning, { enabled: false });
      assert.equal("reasoning" in sentBodies[1], false);
      assert.equal("reasoning" in sentBodies[2], false);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevKey;
    }
  });
});
