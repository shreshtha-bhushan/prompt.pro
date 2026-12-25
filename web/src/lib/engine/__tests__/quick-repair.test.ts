import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runQuickV4, type EngineCallModelFn } from "../quick.ts";
import { parseJsonObject } from "../prompts.ts";
import { validateTaskSpec, isDeliverable } from "../validate.ts";

const spec = (constraints: Array<{ text: string; sourceQuote: string }> = []) => ({
  intent: "Summarize", taskType: "writing", complexity: "standard",
  constraints, facts: [], outputExpectation: null, missing: [], conflicts: [],
});

function scripted(replies: Array<string | { status: number }>) {
  const calls: Array<{ model: string; system: string }> = [];
  const callModel: EngineCallModelFn = async (payload, requestId) => {
    const reply = replies[calls.length];
    calls.push({ model: payload.model, system: payload.messages[0].content });
    if (typeof reply !== "string") {
      return { ok: false, status: reply?.status ?? 500, code: "X", message: "x", model: payload.model, requestId };
    }
    return { ok: true, model: payload.model, requestId, content: reply };
  };
  return { calls, callModel };
}
const quick = (compiledPrompt: string, constraints?: Array<{ text: string; sourceQuote: string }>) =>
  JSON.stringify({ taskSpec: spec(constraints), compiledPrompt });
const three = [{ text: "3 bullets", sourceQuote: "in 3 bullets" }];

describe("Quick repair", () => {
  it("fixes a dropped number with one repair on the same model", async () => {
    const { calls, callModel } = scripted([quick("Summarize this in bullets.", three), "Summarize this in 3 bullets."]);
    const res = await runQuickV4({ prompt: "Summarize this in 3 bullets.", mode: "quick", requestId: "r" }, callModel);
    assert.ok(res.ok && res.repaired);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].model, calls[1].model);
  });

  it("does not repair when time is short", async () => {
    const { calls, callModel } = scripted([quick("Summarize this in bullets.", three)]);
    const res = await runQuickV4({ prompt: "Summarize this in 3 bullets.", mode: "quick", requestId: "r", deadlineMs: 4000 }, callModel);
    assert.equal(res.ok, false);
    assert.equal(calls.length, 1);
  });

  it("still delivers a prompt whose only fault is filler when the repair call fails", async () => {
    const { callModel } = scripted([quick("You are an expert editor. Summarize this in 3 bullets.", three), { status: 429 }]);
    const res = await runQuickV4({ prompt: "Summarize this in 3 bullets.", mode: "quick", requestId: "r" }, callModel);
    assert.ok(res.ok && !res.repaired);
  });

  it("never delivers wrong content when the repair fails", async () => {
    const { callModel } = scripted([quick("Summarize this in 7 bullets.", three), { status: 429 }]);
    const res = await runQuickV4({ prompt: "Summarize this in 3 bullets.", mode: "quick", requestId: "r" }, callModel);
    assert.equal(res.ok, false);
  });

  it("allows a persona when the user picked the role strategy", async () => {
    const { calls, callModel } = scripted([quick("You are an expert editor. Summarize this in 3 bullets.", three)]);
    const res = await runQuickV4({ prompt: "Summarize this in 3 bullets.", mode: "quick", strategy: "role", requestId: "r" }, callModel);
    assert.ok(res.ok);
    assert.equal(calls.length, 1);
    assert.match(calls[0].system, /Strategy \(role\)/);
  });
});

describe("tolerance for small-model output", () => {
  it("accepts quotes that differ only in case, spacing or quote style", () => {
    const res = validateTaskSpec(spec([{ text: "a", sourceQuote: "Don\u2019t  add DEPENDENCIES." }]), "please don't add\ndependencies");
    assert.equal(res.ok, true);
  });
  it("drops one stray invented constraint but keeps the real ones", () => {
    const res = validateTaskSpec(
      spec([{ text: "a", sourceQuote: "in 3 bullets" }, { text: "b", sourceQuote: "be brief" }, { text: "c", sourceQuote: "use emoji" }]),
      "Summarize in 3 bullets, be brief");
    assert.ok(res.ok && res.spec.constraints.length === 2);
  });
  it("treats null and missing lists as empty", () => {
    const res = validateTaskSpec({ intent: "x", taskType: "general", complexity: "trivial", constraints: [], facts: null }, "x");
    assert.ok(res.ok && res.spec.facts.length === 0 && res.spec.missing.length === 0);
  });
  it("finds the JSON object inside stray prose", () => {
    assert.deepEqual(parseJsonObject('Here you go: {"a":{"b":1}} Done.'), { ok: true, value: { a: { b: 1 } } });
    const value = { a: { b: 1 } };
    assert.deepEqual(parseJsonObject('{"a":{"b":1}}\nI kept all the constraints.'), { ok: true, value });
    assert.deepEqual(parseJsonObject('```json\n{"a":{"b":1}}\n```\nDone.'), { ok: true, value });
    assert.deepEqual(parseJsonObject('[{"a":1}]'), { ok: false });
    assert.deepEqual(parseJsonObject('{"a":'), { ok: false });
    assert.deepEqual(parseJsonObject("no json"), { ok: false });
  });
  it("only tolerates length slightly over the limit", () => {
    const f = [{ rule: "LENGTH_CAP_EXCEEDED" as const, detail: "" }];
    assert.equal(isDeliverable({ ok: false, failures: f, lengthChars: 120, maxLengthChars: 100 }), true);
    assert.equal(isDeliverable({ ok: false, failures: f, lengthChars: 130, maxLengthChars: 100 }), false);
  });
});
