import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { EngineCallModelFn } from "../../src/lib/engine/quick.ts";
import {
  runCompareSuite,
  summarizeCompareRecords,
  type CompareRecord,
  type EvalCaseInput,
  type QuotaState,
} from "../compare.ts";

const makeCase = (id: string): EvalCaseInput => ({
  id,
  taskType: "coding",
  tags: ["code", "constraints"],
  site: "claude",
  tone: null,
  style: null,
  contextBlocks: [{ title: "Runtime", content: "Node 22 only." }],
  prompt: `Fix \`fn_${id}()\` under 10 lines. Do not use Axios.`,
  mustKeep: [`fn_${id}()`, "10 lines", "Axios"],
  mustNotAdd: ["Python", "Docker"],
});

function createMockCompareCallModel(options: {
  judgeWinner: "A" | "B" | "tie";
  dropLegacyConstraint?: boolean;
  rateLimitOnCall?: number;
}): { callModel: EngineCallModelFn; getCalls: () => number } {
  let calls = 0;

  const callModel: EngineCallModelFn = async (payload, requestId) => {
    calls += 1;
    if (options.rateLimitOnCall && calls === options.rateLimitOnCall) {
      return {
        ok: false,
        status: 429,
        code: "PROVIDER_RATE_LIMITED",
        message: "Rate limited",
        model: payload.model,
        requestId,
      };
    }

    const sys = payload.messages[0]?.content ?? "";
    const usr = payload.messages[1]?.content ?? "";

    // 1. Legacy Quick optimizer
    if (sys.includes("Strategy [ENHANCE]")) {
      const content = options.dropLegacyConstraint
        ? "**Role:** Engineer\n**Task:** Fix the function clearly."
        : `**Role:** Engineer\n**Task:** Fix ${usr.match(/fn_[a-z0-9-]+/)?.[0] ?? "fn"}() under 10 lines. Do not use Axios.`;
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 100, outputTokens: 80, totalTokens: 180 },
        latencyMs: 500,
        content,
      };
    }

    // 2. V4 Quick optimizer
    if (sys.includes("PromptPro V4 (Quick mode)")) {
      const rawPrompt =
        usr.split("<user_input_prompt>\n")[1]?.replace(/\n<\/user_input_prompt>$/, "") ?? "";
      const token = rawPrompt.match(/\[\[PP_\d+[^\]]*\]\]/)?.[0] ?? "fn()";
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 120, outputTokens: 90, totalTokens: 210 },
        latencyMs: 400,
        content: JSON.stringify({
          taskSpec: {
            intent: "Fix function under 10 lines",
            taskType: "coding",
            complexity: "standard",
            constraints: [
              { text: "Under 10 lines", sourceQuote: "under 10 lines" },
              { text: "Do not use Axios", sourceQuote: "Do not use Axios" },
            ],
            facts: [],
            outputExpectation: "Fixed function",
            missing: [],
            conflicts: [],
          },
          compiledPrompt: `Fix ${token} under 10 lines. Do not use Axios (use Node 22).`,
        }),
      };
    }

    // 3. Blind Judge
    if (sys.includes("blind evaluator")) {
      return {
        ok: true,
        model: payload.model,
        requestId,
        usage: { inputTokens: 200, outputTokens: 30, totalTokens: 230 },
        latencyMs: 250,
        content: JSON.stringify({
          winner: options.judgeWinner,
          reason: "Clearer constraints.",
        }),
      };
    }

    // 4. Target model answer
    return {
      ok: true,
      model: payload.model,
      requestId,
      usage: { inputTokens: 80, outputTokens: 100, totalTokens: 180 },
      latencyMs: 300,
      content: `Answer for: ${payload.messages[0].content.slice(0, 40)}`,
    };
  };

  return { callModel, getCalls: () => calls };
}

describe("runCompareSuite (mocked)", () => {
  it("maps blind judge A/B accurately under both v4-first and legacy-first orderings", async () => {
    const c1 = makeCase("c-01");

    // Case 1: rng < 0.5 => v4-first; judge picks "A" => winner must be "v4"
    const m1 = createMockCompareCallModel({
      judgeWinner: "A",
      dropLegacyConstraint: true,
    });
    const q1: QuotaState = { dateUtc: "2026-12-24", requestsUsed: 0 };
    const r1 = await runCompareSuite({
      cases: [c1],
      completedIds: new Set(),
      quota: q1,
      dailyCap: 45,
      optimizerModel: "google/gemma-4-31b-it:free",
      targetModel: "google/gemma-4-31b-it:free",
      judgeModel: "google/gemma-4-31b-it:free",
      callModel: m1.callModel,
      rng: () => 0.1,
      onQuotaUpdate: () => {},
      onRecord: () => {},
    });

    assert.equal(r1.stoppedReason, "done");
    assert.equal(r1.records.length, 1);
    assert.equal(r1.records[0].orderShown, "v4-first");
    assert.equal(r1.records[0].winner, "v4");
    assert.equal(r1.records[0].v4DroppedConstraints.length, 0);
    assert.ok(r1.records[0].legacyDroppedConstraints.length > 0);
    assert.equal(q1.requestsUsed, 5);

    // Case 2: rng >= 0.5 => legacy-first; judge picks "B" => winner must still be "v4"
    const m2 = createMockCompareCallModel({ judgeWinner: "B" });
    const q2: QuotaState = { dateUtc: "2026-12-24", requestsUsed: 0 };
    const r2 = await runCompareSuite({
      cases: [c1],
      completedIds: new Set(),
      quota: q2,
      dailyCap: 45,
      optimizerModel: "google/gemma-4-31b-it:free",
      targetModel: "google/gemma-4-31b-it:free",
      judgeModel: "google/gemma-4-31b-it:free",
      callModel: m2.callModel,
      rng: () => 0.9,
      onQuotaUpdate: () => {},
      onRecord: () => {},
    });

    assert.equal(r2.records[0].orderShown, "legacy-first");
    assert.equal(r2.records[0].winner, "v4");
  });

  it("supports resume (skipping completedIds) and stops cleanly at dailyCap", async () => {
    const cases = [makeCase("c-01"), makeCase("c-02"), makeCase("c-03")];
    const mock = createMockCompareCallModel({ judgeWinner: "tie" });
    const quota: QuotaState = { dateUtc: "2026-12-24", requestsUsed: 0 };
    const saved: CompareRecord[] = [];

    const res = await runCompareSuite({
      cases,
      completedIds: new Set(["c-01"]),
      quota,
      dailyCap: 5, // allows c-02 (5 requests), stops before c-03
      optimizerModel: "google/gemma-4-31b-it:free",
      targetModel: "google/gemma-4-31b-it:free",
      judgeModel: "google/gemma-4-31b-it:free",
      callModel: mock.callModel,
      onQuotaUpdate: () => {},
      onRecord: (r) => saved.push(r),
    });

    assert.equal(res.stoppedReason, "daily_cap");
    assert.equal(saved.length, 1);
    assert.equal(saved[0].caseId, "c-02");
    assert.equal(saved[0].winner, "tie");
    assert.equal(quota.requestsUsed, 5);
  });

  it("stops immediately on HTTP 429 without retrying and records error for resume", async () => {
    const cases = [makeCase("c-01"), makeCase("c-02")];
    const mock = createMockCompareCallModel({
      judgeWinner: "A",
      rateLimitOnCall: 2, // V4 call hits 429
    });
    const quota: QuotaState = { dateUtc: "2026-12-24", requestsUsed: 0 };

    const res = await runCompareSuite({
      cases,
      completedIds: new Set(),
      quota,
      dailyCap: 45,
      optimizerModel: "google/gemma-4-31b-it:free",
      targetModel: "google/gemma-4-31b-it:free",
      judgeModel: "google/gemma-4-31b-it:free",
      callModel: mock.callModel,
      onQuotaUpdate: () => {},
      onRecord: () => {},
    });

    assert.equal(res.stoppedReason, "rate_limited");
    assert.equal(res.records.length, 1);
    assert.equal(res.records[0].winner, "error");
    assert.equal(res.records[0].httpStatus, 429);
    assert.equal(mock.getCalls(), 2);
  });

  it("marks a V4 failure, but not a rate limit, as V4's own", async () => {
    const run = async (rateLimit: boolean) => {
      const mock = createMockCompareCallModel({
        judgeWinner: "A",
        ...(rateLimit ? { rateLimitOnCall: 2 } : {}),
      });
      let calls = 0;
      const res = await runCompareSuite({
        cases: [makeCase("c-01")],
        completedIds: new Set(),
        quota: { dateUtc: "2026-12-24", requestsUsed: 0 },
        dailyCap: 45,
        optimizerModel: "m",
        targetModel: "m",
        judgeModel: "m",
        callModel: async (...args: Parameters<typeof mock.callModel>) => {
          const reply = await mock.callModel(...args);
          calls += 1;
          return calls >= 2 && reply.ok ? { ...reply, content: "not json" } : reply;
        },
        onQuotaUpdate: () => {},
        onRecord: () => {},
      });
      return res.records[0];
    };
    const failed = await run(false);
    assert.equal(failed.winner, "error");
    assert.equal(failed.failedSide, "v4");
    assert.equal((await run(true)).failedSide, undefined);
  });

  it("does not pass the ship gate when V4 fails or too few cases ran", () => {
    const row = (caseId: string, over: Partial<CompareRecord> = {}): CompareRecord => ({
      caseId,
      taskType: "coding",
      tags: [],
      optimizerModel: "m",
      targetModel: "m",
      judgeModel: "m",
      orderShown: "v4-first",
      winner: "v4",
      legacyDroppedConstraints: [],
      v4DroppedConstraints: [],
      legacyInventedItems: [],
      v4InventedItems: [],
      legacyLatencyMs: 500,
      v4LatencyMs: 400,
      legacyTokens: 1,
      v4Tokens: 1,
      legacyCostUsd: 0,
      v4CostUsd: 0,
      timestamp: "2026-12-24T00:00:00Z",
      ...over,
    });
    const rows = (n: number, prefix: string, over?: Partial<CompareRecord>) =>
      Array.from({ length: n }, (_, i) => row(`${prefix}-${i}`, over));
    const v4Error = { winner: "error", failedSide: "v4" } as const;

    const mostlyFailed = summarizeCompareRecords([...rows(1, "ok"), ...rows(9, "bad", v4Error)]);
    assert.equal(mostlyFailed.v4Failures, 9);
    assert.equal(mostlyFailed.shipGate.moreWinsThanLosses, false);
    assert.equal(mostlyFailed.shipGate.fewV4Failures, false);
    assert.equal(mostlyFailed.shipGate.enoughCases, false);

    // One failure, retried with success, and an error that is not V4's
    const good = summarizeCompareRecords([
      row("ok-0", v4Error),
      row("other", { winner: "error" }),
      ...rows(40, "ok"),
    ]);
    assert.equal(good.v4Failures, 1);
    assert.ok(Object.values(good.shipGate).every(Boolean));
  });

  it("summarizes wins, ties, losses, latencies, tokens, cost, and ship gate", () => {
    const summary = summarizeCompareRecords([
      {
        caseId: "c-1",
        taskType: "coding",
        tags: [],
        optimizerModel: "m",
        targetModel: "m",
        judgeModel: "m",
        orderShown: "v4-first",
        winner: "v4",
        legacyDroppedConstraints: ["x"],
        v4DroppedConstraints: [],
        legacyInventedItems: [],
        v4InventedItems: [],
        legacyLatencyMs: 600,
        v4LatencyMs: 400,
        legacyTokens: 180,
        v4Tokens: 210,
        legacyCostUsd: 0,
        v4CostUsd: 0,
        timestamp: "2026-12-24T00:00:00Z",
      },
      {
        caseId: "c-2",
        taskType: "writing",
        tags: [],
        optimizerModel: "m",
        targetModel: "m",
        judgeModel: "m",
        orderShown: "legacy-first",
        winner: "tie",
        legacyDroppedConstraints: [],
        v4DroppedConstraints: [],
        legacyInventedItems: ["React"],
        v4InventedItems: [],
        legacyLatencyMs: 800,
        v4LatencyMs: 500,
        legacyTokens: 200,
        v4Tokens: 220,
        legacyCostUsd: 0,
        v4CostUsd: 0,
        timestamp: "2026-12-24T00:00:01Z",
      },
    ]);

    assert.equal(summary.wins, 1);
    assert.equal(summary.ties, 1);
    assert.equal(summary.losses, 0);
    assert.equal(summary.legacyDroppedTotal, 1);
    assert.equal(summary.v4DroppedTotal, 0);
    assert.equal(summary.legacyInventedTotal, 1);
    assert.equal(summary.v4InventedTotal, 0);
    assert.equal(summary.legacyLatencyP95, 800);
    assert.equal(summary.v4LatencyP95, 500);
    assert.equal(summary.shipGate.moreWinsThanLosses, true);
    assert.equal(summary.shipGate.zeroV4DroppedConstraints, true);
    assert.equal(summary.shipGate.quickP95NoWorse, true);
  });
});
