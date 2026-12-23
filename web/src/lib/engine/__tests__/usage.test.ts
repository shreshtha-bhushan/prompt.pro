import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createUsageRecord,
  formatUsageLog,
  isEngineV4Enabled,
  resolveHostAdapter,
  summarizeUsage,
} from "../types.ts";

describe("isEngineV4Enabled", () => {
  it("defaults to false and turns on only for 'true' or '1'", () => {
    assert.equal(isEngineV4Enabled({}), false);
    assert.equal(isEngineV4Enabled({ ENGINE_V4: "" }), false);
    assert.equal(isEngineV4Enabled({ ENGINE_V4: "false" }), false);
    assert.equal(isEngineV4Enabled({ ENGINE_V4: "0" }), false);
    assert.equal(isEngineV4Enabled({ ENGINE_V4: "true" }), true);
    assert.equal(isEngineV4Enabled({ ENGINE_V4: "TRUE" }), true);
    assert.equal(isEngineV4Enabled({ ENGINE_V4: "1" }), true);
  });
});

describe("resolveHostAdapter", () => {
  it("maps chatgpt, claude, gemini, and falls back to neutral unknown", () => {
    assert.equal(resolveHostAdapter("chatgpt").site, "chatgpt");
    assert.equal(resolveHostAdapter("https://chat.openai.com").site, "chatgpt");
    assert.equal(resolveHostAdapter("claude").site, "claude");
    assert.equal(resolveHostAdapter("gemini.google.com").site, "gemini");
    assert.equal(resolveHostAdapter("perplexity").site, "unknown");
    assert.equal(resolveHostAdapter(null).site, "unknown");
    assert.deepEqual(resolveHostAdapter("claude").compilerGuidance, []);
  });
});

describe("usage & cost telemetry", () => {
  it("computes accurate token sums and estimated USD cost without logging prompt text", () => {
    const analyze = createUsageRecord({
      step: "analyze",
      model: "anthropic/claude-haiku-5.5",
      inputTokens: 2000,
      outputTokens: 400,
      latencyMs: 320,
    });
    const compile = createUsageRecord({
      step: "compile",
      model: "anthropic/claude-sonnet-5.6",
      inputTokens: 2000,
      outputTokens: 800,
      latencyMs: 1450,
    });

    // Haiku: (2000*0.1 + 400*0.5)/1e6 = 0.0004
    // Sonnet: (2000*2.0 + 800*10.0)/1e6 = 0.012
    assert.equal(analyze.estimatedCostUsd, 0.0004);
    assert.equal(compile.estimatedCostUsd, 0.012);

    const summary = summarizeUsage({
      requestId: "pp-test-1234",
      mode: "advanced",
      engine: "v4",
      steps: [analyze, compile],
      validationFailures: ["INVENTED_NUMBER"],
    });

    assert.equal(summary.totalInputTokens, 4000);
    assert.equal(summary.totalOutputTokens, 1200);
    assert.equal(summary.totalTokens, 5200);
    assert.equal(summary.totalEstimatedCostUsd, 0.0124);
    assert.equal(summary.totalLatencyMs, 1770);

    const logLine = formatUsageLog(summary);
    const parsed = JSON.parse(logLine);
    assert.equal(parsed.event, "engine_usage");
    assert.equal(parsed.estimatedCostUsd, 0.0124);
    assert.deepEqual(parsed.validationFailures, ["INVENTED_NUMBER"]);
    assert.ok(!("prompt" in parsed));
    assert.ok(!("output" in parsed));
  });
});
