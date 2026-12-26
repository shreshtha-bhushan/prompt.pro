/** Failures seen when V4 was tried on real replies. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runQuickV4, type EngineCallModelFn } from "../quick.ts";
import { runAdvancedV4 } from "../advanced.ts";
import { runMaxV4 } from "../max.ts";
import { protectPrompt } from "../protect.ts";
import { parseJsonObject } from "../prompts.ts";
import { isUnchangedRewrite, validateTaskSpec } from "../validate.ts";
import realReplies from "./real-replies.json" with { type: "json" };
import type { OpenRouterRequest } from "../../openrouter.ts";

const slim = (constraints: string[] = []) => ({
  taskType: "writing", complexity: "standard", constraints,
});

function answer(content: (step: string) => string) {
  const sent: Record<string, OpenRouterRequest> = {};
  const callModel: EngineCallModelFn = async (payload, requestId) => {
    const step = requestId.replace(/^r-?/, "") || "quick";
    sent[step] = payload;
    return { ok: true, model: payload.model, requestId, content: content(step) };
  };
  return { sent, callModel };
}

describe("a stray bracket", () => {
  it("does not lose a complete answer", () => {
    assert.deepEqual(parseJsonObject('{"a":{"b":"x } {"}}\n}'), { ok: true, value: { a: { b: "x } {" } } });
    assert.deepEqual(parseJsonObject('{"a":"say \\"}\\" now"}}'), { ok: true, value: { a: 'say "}" now' } });
  });
});

describe("the analysis stays small, so long prompts fit the reply limit", () => {
  it("accepts constraints given only as quotes", () => {
    const res = validateTaskSpec(slim(["in 3 bullets"]), "Summarize in 3 bullets");
    assert.ok(res.ok);
    assert.deepEqual(res.spec.constraints, [{ text: "in 3 bullets", sourceQuote: "in 3 bullets" }]);
  });

  it("asks Quick for nothing but the type, the complexity and the quotes", async () => {
    const { sent, callModel } = answer(() =>
      JSON.stringify({ taskSpec: slim(["in 3 bullets"]), compiledPrompt: "Summarize the text in 3 bullets." }));
    const res = await runQuickV4({ prompt: "Summarize in 3 bullets", mode: "quick", requestId: "r" }, callModel);
    assert.ok(res.ok);
    const schema = sent.quick.response_format!.json_schema.schema as any;
    assert.deepEqual(schema.required, ["taskSpec", "compiledPrompt"]);
    assert.deepEqual(schema.properties.taskSpec.required, ["taskType", "complexity", "constraints"]);
    assert.equal(schema.properties.taskSpec.properties.constraints.items.type, "string");
    assert.doesNotMatch(sent.quick.messages[0].content, /"(?:facts|intent|outputExpectation|text)"/);
  });

  it("still notices a dropped rule that was only quoted", async () => {
    const { callModel } = answer((step) =>
      step === "quick"
        ? JSON.stringify({ taskSpec: slim(["in 3 bullets"]), compiledPrompt: "Summarize the text." })
        : "Summarize the text.");
    const res = await runQuickV4({ prompt: "Summarize in 3 bullets", mode: "quick", requestId: "r" }, callModel);
    assert.ok(!res.ok && res.validationFailures.some((f) => f.rule === "CONSTRAINT_NUMBER_DROPPED"));
  });
});

/** Prompts and replies from nvidia/nemotron-3.5-lightning:free, 2026-12-26 */
describe("rules that a real model noted in its own words", () => {
  const run = (id: keyof typeof realReplies, change = (rewrite: string) => rewrite) => {
    const { prompt, reply } = realReplies[id];
    const compiledPrompt = change(reply.compiledPrompt);
    const { callModel } = answer((step) =>
      step === "quick" ? JSON.stringify({ ...reply, compiledPrompt }) : compiledPrompt);
    return runQuickV4({ prompt, mode: "quick", requestId: "r" }, callModel);
  };
  const rules = async (...args: Parameters<typeof run>) => {
    const res = await run(...args);
    return res.ok ? [] : res.validationFailures.map((f) => f.rule);
  };

  it("does not reject a good rewrite over them", async () => {
    assert.deepEqual(await rules("long-support"), []);
  });

  it("ignores a note that is only the inside of a placeholder", async () => {
    assert.deepEqual(await rules("coding-02"), []);
  });

  it("still finds what the rewrite lost", async () => {
    // The reply itself left out the SQL block and "Postgres 16"
    assert.deepEqual(await rules("long-sql"), ["PLACEHOLDER_UNRESTORED", "CONSTRAINT_NUMBER_DROPPED"]);
    assert.deepEqual(await rules("long-support", (r) => r.replace("more than 1 hour", "long")), ["CONSTRAINT_NUMBER_DROPPED"]);
    assert.deepEqual(await rules("long-support", (r) => r.replace("under 900 words", "short")), ["CONSTRAINT_NUMBER_DROPPED"]);
  });
});

describe("strict JSON", () => {
  it("is requested for the analysis and the ranking, never for the rewrite itself", async () => {
    const { sent, callModel } = answer((step) =>
      step === "analyze"
        ? JSON.stringify({ intent: "x", ...slim(["in 3 bullets"]), outputExpectation: null, missing: [], conflicts: [] })
        : step === "rank" ? '{"winnerLabel":"A","reasonCode":"clear"}' : "Summarize the text in 3 bullets.");
    const res = await runMaxV4({ prompt: "Summarize in 3 bullets", mode: "max", requestId: "r" }, callModel);
    assert.ok(res.ok && res.rankedBy === "ranker");
    for (const [step, payload] of Object.entries(sent)) {
      assert.equal(!!payload.response_format, step === "analyze" || step === "rank", step);
    }
    const rank = sent.rank.response_format!.json_schema.schema as any;
    assert.deepEqual(rank.properties.winnerLabel.enum, ["A", "B", "C"]);
  });
});

describe("a shortened placeholder", () => {
  const prompt = "Review `parse(raw)` for bugs.";
  const token = protectPrompt(prompt).entries[0].token;
  const run = (compiledPrompt: string) =>
    runQuickV4({ prompt, mode: "quick", requestId: "r" },
      answer((s) => (s === "quick" ? JSON.stringify({ taskSpec: slim(), compiledPrompt }) : compiledPrompt)).callModel);

  it("is restored, because its number says which text it stands for", async () => {
    for (const short of ["[[PP_1]]", "[[ PP_1 | code ]]"]) {
      const res = await run(`Review ${short} and list every bug.`);
      assert.ok(res.ok, short);
      assert.equal(res.rewritten, "Review `parse(raw)` and list every bug.");
    }
  });

  it("still counts as a duplicate next to the full one", async () => {
    const res = await run(`Review ${token} and [[PP_1]].`);
    assert.ok(!res.ok && res.validationFailures.some((f) => f.rule === "PLACEHOLDER_DUPLICATED"));
  });

  it("is still refused when its number is unknown", async () => {
    const res = await run(`Review ${token} and [[PP_7]].`);
    assert.ok(!res.ok && res.validationFailures.some((f) => f.rule === "PLACEHOLDER_LEFTOVER"));
  });
});

describe("our own settings leaking into the rewrite", () => {
  const prompt = "Compare the two hosting plans in a table.";
  const clean = "Compare the two hosting plans in a table and name the cheaper one.";
  const leaked = "Compare the two hosting plans in a table. No reasoning, no apologies, no conversational filler.";
  const spec = JSON.stringify({ intent: "x", ...slim(), outputExpectation: null, missing: [], conflicts: [] });

  it("triggers a repair", async () => {
    const { callModel } = answer((s) => (s === "analyze" ? spec : s === "compile" ? leaked : clean));
    const res = await runAdvancedV4({ prompt, mode: "advanced", noFluff: true, requestId: "r" }, callModel);
    assert.ok(res.ok && res.repaired);
    assert.equal(res.rewritten, clean);
  });

  it("is left alone when the user wrote it", async () => {
    const { callModel } = answer((s) => (s === "analyze" ? spec : leaked));
    const res = await runAdvancedV4({ prompt: leaked, mode: "advanced", requestId: "r" }, callModel);
    assert.ok(res.ok && !res.repaired);
  });

  it("keeps such a draft out of the Max ranking when a clean one exists", async () => {
    const { callModel } = answer((s) => (s === "analyze" ? spec : s === "compile_2_structured" ? clean
      : s === "rank" ? '{"winnerLabel":"A"}' : leaked));
    const res = await runMaxV4({ prompt, mode: "max", requestId: "r" }, callModel, { shuffle: () => [0, 1, 2] });
    assert.ok(res.ok);
    assert.equal(res.rewritten, clean);
  });
});

describe("isUnchangedRewrite", () => {
  const same = (a: string, b: string) => isUnchangedRewrite(a, b);
  it("is true for a copy and for a cosmetic edit", () => {
    assert.ok(same("Explain black holes in 3 sentences.", "explain black holes, in 3 sentences"));
    assert.ok(same("write a short welcome email for a chess club, under 80 words",
      "Write a welcome email for a chess club under 80 words."));
    assert.ok(same("日本の歴史を短く説明してください", "日本の歴史を短く説明してください。"));
  });
  it("is false for a real rewrite", () => {
    assert.ok(!same("make my game look good", "Improve the game's lighting, materials and shadows."));
    assert.ok(!same("日本の歴史を短く説明してください", "日本の歴史を三つの時代に分けて簡潔に要約してください"));
  });
  it("is false when the same words are laid out as a list", () => {
    assert.ok(!same("Plan a trip: keep it cheap, avoid flights, include food",
      "Plan a trip:\n- keep it cheap\n- avoid flights\n- include food"));
  });
});
