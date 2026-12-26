import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MAX_TOKENS,
  HARD_MAX_TOKENS_CAP,
  MODEL_SLOTS,
  capMaxTokens,
  getModelForMode,
  getModelOverride,
  getModelSlot,
  slotCallLimits,
  estimateTokens,
  isAutocompleteEnabled,
  shouldDisableReasoning,
  promptLengthForTokens,
  sizeMaxTokensForInput,
} from "../models.ts";
import { callOpenRouter } from "../openrouter.ts";
import { PLAN_CONFIG, type OptimizationMode, type PlanTier } from "../plans.ts";

describe("models configuration", () => {
  it("has a slot for exactly the modes each plan includes", () => {
    for (const [tier, plan] of Object.entries(PLAN_CONFIG)) {
      const enabled = Object.entries(plan.modes).filter(([, m]) => m.enabled).map(([mode]) => mode);
      assert.deepEqual(Object.keys(MODEL_SLOTS[tier as PlanTier]), enabled, tier);
    }
  });

  it("gives each plan its own limits, and an admin on Free the top plan's Max slot", () => {
    assert.equal(getModelSlot("free", "quick", {}).maxInputTokens, 500);
    assert.equal(getModelSlot("plus", "advanced", {}).maxInputTokens, 3000);
    assert.equal(getModelSlot("max", "advanced", {}).maxInputTokens, 4000);
    assert.deepEqual(getModelSlot("free", "max", {}), MODEL_SLOTS.max.max);
  });

  it("overrides the model in every slot with MODEL_OVERRIDE but keeps the token limits", () => {
    const env = { MODEL_OVERRIDE: "google/gemma-4-31b-it:free" };
    assert.equal(getModelOverride(env), env.MODEL_OVERRIDE);
    for (const mode of ["quick", "advanced", "max"] as OptimizationMode[]) {
      assert.equal(getModelForMode(mode, env), env.MODEL_OVERRIDE);
    }
    const slot = getModelSlot("plus", "quick", env);
    assert.equal(slot.maxInputTokens, 700);
    assert.deepEqual(slotCallLimits(slot, 9000, env), { max_tokens: 2000 });
  });

  it("does not let OPENROUTER_MODEL change a slot", () => {
    assert.equal(getModelForMode("quick", { OPENROUTER_MODEL: "x/y" }), MODEL_SLOTS.max.quick.model);
  });

  it("adds room for thinking but never goes over the slot's output limit", () => {
    const quick = getModelSlot("plus", "quick", {});
    assert.deepEqual(slotCallLimits(quick, 1024, {}), {
      max_tokens: 1024 + 512,
      reasoning: { effort: "minimal" },
    });
    assert.equal(slotCallLimits(quick, 8000, {}).max_tokens, 2000);
  });

  it("estimates tokens from the prompt and its context", () => {
    assert.equal(estimateTokens("a".repeat(350), "b".repeat(350)), 200);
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
