import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectPrompt } from "../protect.ts";
import { runAdvancedV4 } from "../advanced.ts";
import { runMaxV4 } from "../max.ts";
import { formatUsageLog } from "../types.ts";
import type { EngineCallModelFn } from "../quick.ts";

const makeTaskSpecJson = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    intent: "Refactor TypeScript function under 20 lines",
    taskType: "coding",
    complexity: "standard",
    constraints: [
      { text: "Under 20 lines", sourceQuote: "under 20 lines" },
      { text: "Do not add dependencies", sourceQuote: "Do not add dependencies" },
    ],
    facts: [],
    outputExpectation: "Refactored snippet",
    missing: [],
    conflicts: [],
    ...overrides,
  });

it("uses the plan's model for every step of a Max run, ranking included", async () => {
  const seen: string[] = [];
  const res = await runMaxV4(
    { prompt: "Refactor this under 20 lines. Do not add dependencies.", mode: "max", model: "plan/model", requestId: "req-slot" },
    async (payload, requestId) => {
      const step = requestId.replace("req-slot-", "").replace(/_.*/, "");
      seen.push(`${step} ${payload.model}`);
      const content =
        step === "analyze"
          ? makeTaskSpecJson()
          : step === "rank"
            ? '{"winnerLabel":"A"}'
            : "Refactor the function to stay under 20 lines. Do not add dependencies.";
      return { ok: true, model: payload.model, requestId, content };
    }
  );
  assert.equal(res.ok, true);
  assert.deepEqual(seen, ["analyze", "compile", "compile", "compile", "rank"].map((s) => `${s} plan/model`));
});

describe("runAdvancedV4 (mocked)", () => {
  it("runs separate analyze + compile, restores placeholders byte-for-byte, and logs telemetry", async () => {
    const code = "```ts\nconst marker = '$&';\n```";
    const prompt = `Refactor this under 20 lines:\n${code}\nDo not add dependencies.`;
    const prot = protectPrompt(prompt);
    const token = prot.entries[0].token;

    const seenSteps: string[] = [];
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        seenSteps.push("analyze");
        return {
          ok: true,
          model: payload.model,
          requestId,
          usage: { inputTokens: 120, outputTokens: 80, totalTokens: 200 },
          latencyMs: 210,
          content: makeTaskSpecJson(),
        };
      }
      seenSteps.push("compile");
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 220, outputTokens: 90, totalTokens: 310 },
        latencyMs: 450,
        content: `\`\`\`\nRefactor ${token} to stay under 20 lines. Do not add dependencies.\n\`\`\``,
      };
    };

    const res = await runAdvancedV4(
      {
        prompt,
        mode: "advanced",
        tone: "direct",
        style: "technical",
        site: "claude",
        contextBlocks: [{ title: "Runtime", content: "Node 22" }],
        requestId: "req-adv-ok",
      },
      callModel
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.deepEqual(seenSteps, ["analyze", "compile"]);
    assert.equal(res.repaired, false);
    assert.ok(res.rewritten.includes(code));
    assert.equal(res.telemetry.totalInputTokens, 340);
    assert.equal(res.telemetry.totalOutputTokens, 170);
    assert.ok(!formatUsageLog(res.telemetry).includes("marker"));
  });

  it("performs exactly one repair call when first compile drops a placeholder", async () => {
    const prompt = "Review `criticalFn()` under 20 lines. Do not add dependencies.";
    const prot = protectPrompt(prompt);
    const token = prot.entries[0].token;

    const seen: string[] = [];
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        seen.push("analyze");
        return {
          ok: true,
          model: payload.model,
          requestId,
          usage: { inputTokens: 100, outputTokens: 60, totalTokens: 160 },
          latencyMs: 100,
          content: makeTaskSpecJson(),
        };
      }
      if (requestId.endsWith("-compile")) {
        seen.push("compile");
        return {
          ok: true,
          model: payload.model,
          requestId,
          usage: { inputTokens: 150, outputTokens: 50, totalTokens: 200 },
          latencyMs: 200,
          content: "Review the function under 20 lines. Do not add dependencies.",
        };
      }
      seen.push("repair");
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 200, outputTokens: 60, totalTokens: 260 },
        latencyMs: 180,
        content: `Review ${token} under 20 lines. Do not add dependencies.`,
      };
    };

    const res = await runAdvancedV4(
      { prompt, mode: "advanced", requestId: "req-adv-repair-ok" },
      callModel
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.deepEqual(seen, ["analyze", "compile", "repair"]);
    assert.equal(res.repaired, true);
    assert.ok(res.rewritten.includes("`criticalFn()`"));
  });

  it("fails cleanly without leaking prompt text when repair also fails validation", async () => {
    const secret = "SECRET_PROMPT_XYZ_99";
    const prompt = `Review \`${secret}\` under 20 lines. Do not add dependencies.`;

    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        return { ok: true, model: payload.model, requestId, content: makeTaskSpecJson() };
      }
      return {
        ok: true,
        model: payload.model,
        requestId,
        content: "Review the function under 20 lines. Do not add dependencies.",
      };
    };

    const res = await runAdvancedV4(
      { prompt, mode: "advanced", requestId: "req-adv-repair-fail" },
      callModel
    );

    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.repaired, true);
    assert.equal(res.code, "OPT_VALIDATION_FAILED");
    assert.ok(res.validationFailures.some((f) => f.rule === "PLACEHOLDER_UNRESTORED"));
    assert.ok(!JSON.stringify(res).includes(secret));
  });

  it("skips repair when shared request deadline is too short", async () => {
    const prompt = "Review `criticalFn()` under 20 lines. Do not add dependencies.";
    let calls = 0;

    const callModel: EngineCallModelFn = async (payload, requestId) => {
      calls += 1;
      if (requestId.endsWith("-analyze")) {
        return { ok: true, model: payload.model, requestId, content: makeTaskSpecJson() };
      }
      return {
        ok: true,
        model: payload.model,
        requestId,
        content: "Missing placeholder under 20 lines. Do not add dependencies.",
      };
    };

    const res = await runAdvancedV4(
      {
        prompt,
        mode: "advanced",
        deadlineMs: 2_000, // less than MIN_REPAIR_BUDGET_MS (4000)
        requestId: "req-adv-deadline",
      },
      callModel
    );

    assert.equal(calls, 2);
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.repaired, false);
    assert.equal(res.repairSkippedDueToDeadline, true);
  });

  it("propagates HTTP 429 from analyze without retrying", async () => {
    let calls = 0;
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      calls += 1;
      return {
        ok: false,
        status: 429,
        code: "PROVIDER_RATE_LIMITED",
        message: "Rate limited.",
        model: payload.model,
        requestId,
      };
    };

    const res = await runAdvancedV4(
      { prompt: "Optimize this.", mode: "advanced", requestId: "req-adv-429" },
      callModel
    );

    assert.equal(calls, 1);
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 429);
  });
});

describe("runMaxV4 (mocked)", () => {
  it("runs 3 compile candidates in parallel, sends shuffled raw-placeholder candidates to ranker, and restores winner", async () => {
    const prompt = "Refactor `authFn()` under 20 lines. Do not add dependencies.";
    const prot = protectPrompt(prompt);
    const token = prot.entries[0].token;

    let compileCalls = 0;
    let rankUserPrompt = "";
    let rankModel = "";

    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        return {
          ok: true,
          model: payload.model,
          requestId,
          usage: { inputTokens: 100, outputTokens: 70, totalTokens: 170 },
          latencyMs: 120,
          content: makeTaskSpecJson(),
        };
      }
      if (requestId.includes("-compile_")) {
        compileCalls += 1;
        const tag = requestId.includes("compile_1")
          ? "Direct"
          : requestId.includes("compile_2")
            ? "Structured"
            : "Strict";
        return {
          ok: true,
          model: payload.model,
          requestId,
          usage: { inputTokens: 180, outputTokens: 70, totalTokens: 250 },
          latencyMs: 300,
          content: `${tag}: Refactor ${token} under 20 lines. Do not add dependencies.`,
        };
      }
      rankModel = payload.model;
      rankUserPrompt = payload.messages[1].content;
      // Deterministic shuffle [2, 0, 1] means label "A" maps to Candidate-3
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 300, outputTokens: 20, totalTokens: 320 },
        latencyMs: 190,
        content: JSON.stringify({ winnerLabel: "A", reasonCode: "BEST_FIDELITY" }),
      };
    };

    const res = await runMaxV4(
      { prompt, mode: "max", requestId: "req-max-ok" },
      callModel,
      { shuffle: () => [2, 0, 1] }
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(compileCalls, 3);
    assert.equal(res.candidateCount, 3);
    assert.equal(res.validCandidateCount, 3);
    assert.equal(res.rankedBy, "ranker");
    assert.equal(res.rankerModel, rankModel);
    assert.ok(rankUserPrompt.includes(token));
    assert.ok(res.rewritten.startsWith("Strict:"));
    assert.ok(res.rewritten.includes("`authFn()`"));
    assert.equal(res.telemetry.steps.length, 5); // analyze + 3 compiles + rank
  });

  it("skips ranker call when only one candidate passes validation", async () => {
    const prompt = "Refactor `authFn()` under 20 lines. Do not add dependencies.";
    const prot = protectPrompt(prompt);
    const token = prot.entries[0].token;

    let rankCalled = false;
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        return { ok: true, model: payload.model, requestId, content: makeTaskSpecJson() };
      }
      if (requestId.endsWith("-rank")) {
        rankCalled = true;
        return { ok: true, model: payload.model, requestId, content: '{"winnerLabel":"A"}' };
      }
      // Only compile_2 keeps placeholder
      if (requestId.includes("compile_2")) {
        return {
          ok: true,
          model: payload.model,
          requestId,
          content: `Keep ${token} under 20 lines. Do not add dependencies.`,
        };
      }
      return {
        ok: true,
        model: payload.model,
        requestId,
        content: "Missing placeholder under 20 lines. Do not add dependencies.",
      };
    };

    const res = await runMaxV4(
      { prompt, mode: "max", requestId: "req-max-single" },
      callModel
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(rankCalled, false);
    assert.equal(res.validCandidateCount, 1);
    assert.equal(res.rankedBy, "single_valid");
  });

  it("repairs closest invalid candidate when all 3 fail validation", async () => {
    const prompt = "Refactor `authFn()` under 20 lines. Do not add dependencies.";
    const prot = protectPrompt(prompt);
    const token = prot.entries[0].token;

    let repairCalled = false;
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        return { ok: true, model: payload.model, requestId, content: makeTaskSpecJson() };
      }
      if (requestId.endsWith("-repair")) {
        repairCalled = true;
        return {
          ok: true,
          model: payload.model,
          requestId,
          content: `Repaired ${token} under 20 lines. Do not add dependencies.`,
        };
      }
      return {
        ok: true,
        model: payload.model,
        requestId,
        content: "Dropped placeholder under 20 lines. Do not add dependencies.",
      };
    };

    const res = await runMaxV4(
      { prompt, mode: "max", requestId: "req-max-repair" },
      callModel
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(repairCalled, true);
    assert.equal(res.repaired, true);
    assert.ok(res.rewritten.includes("`authFn()`"));
  });

  it("falls back to most concise valid candidate when ranker returns malformed JSON", async () => {
    const prompt = "Refactor `authFn()` under 20 lines. Do not add dependencies.";
    const prot = protectPrompt(prompt);
    const token = prot.entries[0].token;

    const callModel: EngineCallModelFn = async (payload, requestId) => {
      if (requestId.endsWith("-analyze")) {
        return { ok: true, model: payload.model, requestId, content: makeTaskSpecJson() };
      }
      if (requestId.endsWith("-rank")) {
        return { ok: true, model: payload.model, requestId, content: "not json" };
      }
      const extra = requestId.includes("compile_1") ? "" : " Additional verbose framing sentence.";
      return {
        ok: true,
        model: payload.model,
        requestId,
        content: `Refactor ${token} under 20 lines. Do not add dependencies.${extra}`,
      };
    };

    const res = await runMaxV4(
      { prompt, mode: "max", requestId: "req-max-rank-fallback" },
      callModel
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.rankedBy, "fallback_valid");
    assert.equal(res.rankerModel, null);
    assert.ok(!res.rewritten.includes("verbose"));
  });

  it("propagates HTTP 429 when all parallel candidates are rate-limited", async () => {
    let calls = 0;
    const callModel: EngineCallModelFn = async (payload, requestId) => {
      calls += 1;
      if (requestId.endsWith("-analyze")) {
        return { ok: true, model: payload.model, requestId, content: makeTaskSpecJson() };
      }
      return {
        ok: false,
        status: 429,
        code: "PROVIDER_RATE_LIMITED",
        message: "Rate limited.",
        model: payload.model,
        requestId,
      };
    };

    const res = await runMaxV4(
      { prompt: "Refactor `authFn()` under 20 lines. Do not add dependencies.", mode: "max", requestId: "req-max-429" },
      callModel
    );

    assert.equal(calls, 4); // 1 analyze + 3 parallel compiles, 0 retries, 0 repair, 0 rank
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 429);
    assert.equal(res.code, "PROVIDER_RATE_LIMITED");
  });
});
