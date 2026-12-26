import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_PRICE, Meter, candidatesFor, judge, pickFor, runCase, shapeBody, summarize, type Row } from "../model-bench.ts";
import type { EvalCaseInput } from "../compare.ts";

const CASE = {
  id: "t1", taskType: "general", tags: [], site: null, tone: null, style: null, contextBlocks: [],
  prompt: "List the 3 primary colors.", mustKeep: ["3"], mustNotAdd: ["React"],
} as unknown as EvalCaseInput;
const SPEC = {
  intent: "List colors", taskType: "general", complexity: "trivial", constraints: [],
  facts: [], outputExpectation: null, missing: [], conflicts: [],
};

interface Sent { step: string; body: Record<string, any> }
let sent: Sent[] = [];
let winner = "A";
let refuseModel = "";
const realFetch = globalThis.fetch;
const realKey = process.env.OPENROUTER_API_KEY;

/** Stands in for OpenRouter: every call costs $0.001. Nothing leaves the machine. */
const fakeOpenRouter = (async (_url: unknown, init: RequestInit) => {
  const id = new Headers(init.headers).get("X-Request-Id")!;
  const step = id.split("~-")[1] ?? (id.startsWith("judge") ? "judge" : "quick");
  sent.push({ step, body: JSON.parse(String(init.body)) });
  if (sent.at(-1)!.body.model === refuseModel) return new Response("{}", { status: 404 });
  const content =
    step === "quick" ? JSON.stringify({ taskSpec: SPEC, compiledPrompt: CASE.prompt })
    : step === "analyze" ? JSON.stringify(SPEC)
    : step === "rank" ? JSON.stringify({ winnerLabel: "A" })
    : step === "judge" ? JSON.stringify({ winner })
    : CASE.prompt;
  return new Response(JSON.stringify({
    choices: [{ message: { content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.001, completion_tokens_details: { reasoning_tokens: 20 } },
  }), { status: 200 });
}) as typeof fetch;

function meterWith(budget: number, spent = 0): Meter {
  const meter = new Meter(fakeOpenRouter, budget, spent);
  globalThis.fetch = meter.fetch;
  return meter;
}

beforeEach(() => { sent = []; winner = "A"; refuseModel = ""; process.env.OPENROUTER_API_KEY = "test"; });
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = realKey;
});

describe("model benchmark", () => {
  it("sends every candidate a thinking level, a price limit and a no-training rule", () => {
    for (const mode of ["quick", "advanced", "max"] as const) {
      for (const c of candidatesFor(mode)) {
        for (const step of ["", "analyze", "compile_1_direct", "compile_3_strict_fidelity", "repair", "rank"]) {
          const pick = pickFor(c, step);
          const body = shapeBody({ max_tokens: 1024 }, pick);
          assert.deepEqual(body.reasoning, pick.effort === "none" ? { enabled: false } : { effort: pick.effort });
          assert.deepEqual(body.provider, { data_collection: "deny", max_price: MAX_PRICE[pick.model] });
        }
      }
    }
  });

  it("adds room for thinking without passing the engine's output cap", () => {
    assert.equal(shapeBody({ max_tokens: 256 }, { model: "z-ai/glm-5.3-flash", effort: "low" }).max_tokens, 1280);
    assert.equal(shapeBody({ max_tokens: 8000 }, { model: "z-ai/glm-5.3-flash", effort: "low" }).max_tokens, 8192);
    assert.equal(shapeBody({ max_tokens: 1024 }, { model: "anthropic/claude-haiku-5.5", effort: "none" }).max_tokens, 1024);
  });

  it("Quick makes one call to the candidate and records its cost", async () => {
    const row = await runCase(meterWith(1), "quick", candidatesFor("quick")[1], CASE);
    assert.equal(row.ok, true, row.errorCode);
    assert.deepEqual(sent.map((s) => s.body.model), ["z-ai/glm-5.3-flash"]);
    assert.equal(row.costUsd, 0.001);
    assert.equal(row.thinkingTokens, 20);
  });

  it("Advanced uses Sonnet only to write the prompt in the reference set-up", async () => {
    const row = await runCase(meterWith(1), "advanced", candidatesFor("advanced")[0], CASE);
    assert.equal(row.ok, true, row.errorCode);
    const byStep = sent.map((s) => [s.step.split("_")[0], s.body.model]);
    assert.deepEqual(byStep, [["analyze", "anthropic/claude-haiku-5.5"], ["compile", "anthropic/claude-sonnet-5.6"]]);
  });

  it("Max gives exactly one draft to the premium model", async () => {
    const row = await runCase(meterWith(1), "max", candidatesFor("max", "glm")[1], CASE);
    assert.equal(row.ok, true, row.errorCode);
    assert.equal(sent.length, 5);
    const premium = sent.filter((s) => s.body.model === "google/gemini-3.8-flash");
    assert.deepEqual(premium.map((s) => s.step), ["compile_3_strict_fidelity"]);
    assert.equal(sent.filter((s) => s.body.model === "z-ai/glm-5.3-flash").length, 4);
  });

  it("flags a refused premium draft even though the engine still delivers", async () => {
    refuseModel = "google/gemini-3.8-flash";
    const row = await runCase(meterWith(1), "max", candidatesFor("max")[1], CASE);
    assert.equal(row.ok, true);
    assert.equal(row.refused, "google/gemini-3.8-flash HTTP 404");
  });

  it("starts no call once the total budget is reached, earlier spending included", async () => {
    const row = await runCase(meterWith(3, 3), "quick", candidatesFor("quick")[0], CASE);
    assert.equal(row.errorCode, "PROVIDER_CREDIT_LIMIT");
    assert.equal(sent.length, 0);
  });

  it("reads the judge's answer correctly in either order", async () => {
    const meter = meterWith(1);
    assert.equal((await judge(meter, CASE, "ref", "cand", true)).verdict, "win");
    assert.equal((await judge(meter, CASE, "ref", "cand", false)).verdict, "loss");
    winner = "tie";
    assert.equal((await judge(meter, CASE, "ref", "cand", true)).verdict, "tie");
    assert.equal(sent[0].body.model, "openai/gpt-5.6-terra");
  });

  it("spreads the cost of failed runs over delivered ones", () => {
    const row = (ok: boolean): Row => ({
      mode: "advanced", candidate: "x", caseId: "1", ok, latencyMs: 1, costUsd: 0.004,
      inputTokens: 1, outputTokens: 1, dropped: [], invented: [],
    });
    const [s] = summarize([row(true), row(false)]);
    assert.equal(s.usdPerDelivered, 0.008);
    assert.equal(s.plusShare, "8.4%");
  });
});
