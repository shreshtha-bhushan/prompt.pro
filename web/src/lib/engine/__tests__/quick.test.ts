import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectPrompt } from "../protect.ts";
import { runQuickV4, type EngineCallModelFn } from "../quick.ts";
import { formatUsageLog } from "../types.ts";

describe("runQuickV4 (mocked)", () => {
  it("optimizes, keeps contextBlocks separate, restores placeholders byte-for-byte, and logs telemetry", async () => {
    const code = "```ts\nconst price = '$&';\n```";
    const prompt = `Refactor this under 20 lines:\n${code}\nDo not add dependencies.`;
    const protectedInfo = protectPrompt(prompt);
    const token = protectedInfo.entries[0].token;

    let capturedUserMessage = "";
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      capturedUserMessage = payload.messages[1].content;
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 150, outputTokens: 120, totalTokens: 270 },
        latencyMs: 420,
        content: JSON.stringify({
          taskSpec: {
            intent: "Refactor TypeScript snippet under 20 lines",
            taskType: "coding",
            complexity: "standard",
            constraints: [
              { text: "Under 20 lines", sourceQuote: "under 20 lines" },
              {
                text: "Do not add dependencies",
                sourceQuote: "Do not add dependencies",
              },
            ],
            facts: [],
            outputExpectation: "Refactored snippet",
            missing: [],
            conflicts: [],
          },
          compiledPrompt: `Refactor ${token} to stay under 20 lines. Do not add dependencies.`,
        }),
      };
    };

    const res = await runQuickV4(
      {
        prompt,
        mode: "quick",
        tone: "direct",
        site: "claude",
        contextBlocks: [{ title: "Stack", content: "Node 22 only." }],
        requestId: "req-quick-ok",
      },
      callModel
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.path, "v4");
    assert.ok(res.rewritten.includes(code));
    assert.ok(capturedUserMessage.includes("<user_context_blocks>"));
    assert.ok(
      capturedUserMessage.indexOf("</user_context_blocks>") <
        capturedUserMessage.indexOf("<user_input_prompt>")
    );
    assert.equal(res.telemetry.totalInputTokens, 150);
    assert.equal(res.telemetry.totalOutputTokens, 120);

    const logLine = formatUsageLog(res.telemetry);
    const parsedLog = JSON.parse(logLine);
    assert.equal(parsedLog.path, "v4");
    assert.ok(!logLine.includes("const price"));
  });

  it("handles a long 10,000-character prompt by sizing max_tokens above 1024", async () => {
    const body = "requirement line item for payroll audit.\n".repeat(250);
    const prompt = `Summarize this document clearly:\n${body}`.slice(0, 10_000);
    assert.equal(prompt.length, 10_000);

    let sentMaxTokens = 0;
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      sentMaxTokens = payload.max_tokens ?? 0;
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 2900, outputTokens: 220, totalTokens: 3120 },
        latencyMs: 900,
        content:
          "```json\n" +
          JSON.stringify({
            taskSpec: {
              intent: "Summarize payroll audit document",
              taskType: "writing",
              complexity: "standard",
              constraints: [],
              facts: [],
              outputExpectation: "Clear summary",
              missing: [],
              conflicts: [],
            },
            compiledPrompt:
              "Summarize the provided payroll audit document clearly, highlighting key requirements.",
          }) +
          "\n```",
      };
    };

    const res = await runQuickV4(
      { prompt, mode: "quick", requestId: "req-quick-long" },
      callModel
    );

    assert.equal(res.ok, true);
    assert.ok(
      sentMaxTokens > 3000,
      `Expected max_tokens > 3000 for 10k char prompt, got ${sentMaxTokens}`
    );
  });

  it("fails cleanly on invalid JSON without leaking prompt text", async () => {
    const secret = "UNIQUE_PRIVATE_PROMPT_XYZ_77";
    const callModel: EngineCallModelFn = async (payload, requestId) => ({
      ok: true,
      model: payload.model,
      requestId,
      content: `Sorry, I cannot do JSON for ${secret}`,
    });

    const res = await runQuickV4(
      { prompt: secret, mode: "quick", requestId: "req-quick-badjson" },
      callModel
    );

    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.code, "OPT_INVALID_JSON");
    assert.equal(res.validationFailures[0].rule, "INVALID_TASK_SPEC");
    assert.ok(!JSON.stringify(res).includes(secret));
  });

  it("fails with PLACEHOLDER_UNRESTORED when compiled output drops a placeholder", async () => {
    const prompt = "Review `criticalFn()` for edge cases.";
    const callModel: EngineCallModelFn = async (payload, requestId) => ({
      ok: true,
      model: payload.model,
      requestId,
      content: JSON.stringify({
        taskSpec: {
          intent: "Review function for edge cases",
          taskType: "coding",
          complexity: "standard",
          constraints: [],
          facts: [],
          outputExpectation: "Edge case list",
          missing: [],
          conflicts: [],
        },
        compiledPrompt: "Review the function for edge cases.",
      }),
    });

    const res = await runQuickV4(
      { prompt, mode: "quick", requestId: "req-quick-missing-ph" },
      callModel
    );

    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.code, "OPT_VALIDATION_FAILED");
    assert.ok(
      res.validationFailures.some((f) => f.rule === "PLACEHOLDER_UNRESTORED")
    );
  });

  it("passes through HTTP 429 immediately with strictly one model call", async () => {
    let calls = 0;
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      calls += 1;
      return {
        ok: false,
        status: 429,
        code: "PROVIDER_RATE_LIMITED",
        message: "Rate limited upstream.",
        model: payload.model,
        requestId,
      };
    };

    const res = await runQuickV4(
      { prompt: "List 3 colors.", mode: "quick", requestId: "req-quick-429" },
      callModel
    );

    assert.equal(calls, 1);
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 429);
    assert.equal(res.code, "PROVIDER_RATE_LIMITED");
  });

  it("propagates OPT_TRUNCATED when model output is cut off", async () => {
    const callModel: EngineCallModelFn = async (payload, requestId) => ({
      ok: false,
      status: 502,
      code: "OPT_TRUNCATED",
      message: "AI provider output was cut off before completion.",
      model: payload.model,
      requestId,
    });

    const res = await runQuickV4(
      { prompt: "Explain DNS.", mode: "quick", requestId: "req-quick-trunc" },
      callModel
    );

    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 502);
    assert.equal(res.code, "OPT_TRUNCATED");
  });

  it("rejects fabricated sourceQuote not present in input", async () => {
    const prompt = "Summarize this in 3 bullets.";
    const callModel: EngineCallModelFn = async (payload, requestId) => ({
      ok: true,
      model: payload.model,
      requestId,
      content: JSON.stringify({
        taskSpec: {
          intent: "Summarize text",
          taskType: "writing",
          complexity: "standard",
          constraints: [
            { text: "Use 5 bullets", sourceQuote: "in 5 bullets" },
          ],
          facts: [],
          outputExpectation: "bullets",
          missing: [],
          conflicts: [],
        },
        compiledPrompt: "Summarize this in 3 bullets.",
      }),
    });

    const res = await runQuickV4(
      { prompt, mode: "quick", requestId: "req-quick-badquote" },
      callModel
    );

    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.ok(
      res.validationFailures.some((f) => f.rule === "INVALID_SOURCE_QUOTE")
    );
  });
});
