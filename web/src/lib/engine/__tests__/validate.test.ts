import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectPrompt } from "../protect.ts";
import {
  computeMaxLengthChars,
  validateOutput,
  validateTaskSpec,
} from "../validate.ts";
import type { TaskSpec } from "../types.ts";

const sampleSpec = (overrides: Partial<TaskSpec> = {}): TaskSpec => ({
  intent: "Write a short summary",
  taskType: "writing",
  complexity: "standard",
  constraints: [],
  facts: [],
  outputExpectation: "bullet points",
  missing: [],
  conflicts: [],
  ...overrides,
});

describe("validateTaskSpec", () => {
  it("accepts a valid TaskSpec whose sourceQuote values are substrings of input", () => {
    const input = "Write a summary under 200 words. Do not use jargon.";
    const res = validateTaskSpec(
      sampleSpec({
        constraints: [
          { text: "Under 200 words", sourceQuote: "under 200 words" },
          { text: "No jargon", sourceQuote: "Do not use jargon" },
        ],
      }),
      input
    );

    assert.equal(res.ok, true);
  });

  it("rejects schema-invalid TaskSpec without leaking input text", () => {
    const secret = "SECRET_USER_PROMPT_TOKEN_9876";
    const res = validateTaskSpec({ intent: "", taskType: "magic" }, secret);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.failures[0].rule, "INVALID_TASK_SPEC");
      assert.ok(!JSON.stringify(res.failures).includes(secret));
    }
  });

  it("accepts constraints quoted from a context block", () => {
    const spec = sampleSpec({
      constraints: [{ text: "No emojis", sourceQuote: "Never use emojis" }],
    });
    const prompt = "write a product update email";
    const block = { title: "Style", content: "Never use emojis. Be brief." };
    assert.equal(validateTaskSpec(spec, prompt, [block]).ok, true);
    assert.equal(validateTaskSpec(spec, prompt).ok, false);
  });

  it("rejects sourceQuote that is not an exact substring of the input", () => {
    const input = "Summarize this article in 3 bullets.";
    const res = validateTaskSpec(
      sampleSpec({
        constraints: [
          { text: "At most 5 bullets", sourceQuote: "in 5 bullets" },
        ],
      }),
      input
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.failures[0].rule, "INVALID_SOURCE_QUOTE");
      assert.equal(res.failures[0].count, 1);
      assert.ok(!JSON.stringify(res.failures).includes("5 bullets"));
    }
  });
});

describe("validateOutput", () => {
  it("passes when placeholders, constraints, and facts are preserved with no inventions", () => {
    const input =
      "Refactor `fetchData()` in TypeScript under 50 lines. Do not use Axios.";
    const p = protectPrompt(input);
    const spec = sampleSpec({
      taskType: "coding",
      constraints: [
        { text: "Under 50 lines", sourceQuote: "under 50 lines" },
        { text: "Do not use Axios", sourceQuote: "Do not use Axios" },
      ],
    });

    const compiled = `Refactor ${p.entries[0].token} in TypeScript.\n\nConstraints:\n1. Keep it under 50 lines.\n2. Do not use Axios.`;
    const res = validateOutput({
      compiledOutput: compiled,
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });

    assert.equal(res.ok, true);
    assert.deepEqual(res.failures, []);
    assert.ok(res.restoredOutput.includes("`fetchData()`"));
  });

  it("detects empty output and missing placeholders", () => {
    const input = "Fix `runJob()`.";
    const p = protectPrompt(input);
    const spec = sampleSpec({ taskType: "coding" });

    const empty = validateOutput({
      compiledOutput: "   ",
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });
    assert.equal(empty.ok, false);
    assert.equal(empty.failures[0].rule, "EMPTY_OUTPUT");

    const missing = validateOutput({
      compiledOutput: "Fix the background job.",
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });
    assert.equal(missing.ok, false);
    assert.ok(missing.failures.some((f) => f.rule === "PLACEHOLDER_UNRESTORED"));
  });

  it("flags dropped numbers, names, and negations from constraints without leaking text", () => {
    const input =
      "Summarize the Stripe report in 3 paragraphs. Never mention AcmeCorp.";
    const p = protectPrompt(input);
    const spec = sampleSpec({
      constraints: [
        { text: "Exactly 3 paragraphs", sourceQuote: "in 3 paragraphs" },
        { text: "Never mention AcmeCorp", sourceQuote: "Never mention AcmeCorp" },
      ],
    });

    const res = validateOutput({
      compiledOutput: "Summarize the Stripe report clearly and thoroughly.",
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });

    assert.equal(res.ok, false);
    const rules = new Set(res.failures.map((f) => f.rule));
    assert.ok(rules.has("CONSTRAINT_NUMBER_DROPPED"));
    assert.ok(rules.has("CONSTRAINT_NAME_DROPPED"));
    assert.ok(rules.has("CONSTRAINT_NEGATION_DROPPED"));

    // Privacy: failure messages must never leak user strings
    const serialized = JSON.stringify(res.failures);
    assert.ok(!serialized.includes("AcmeCorp"));
    assert.ok(!serialized.includes("Stripe"));
  });

  it("flags invented numbers and invented technologies absent from input or context blocks", () => {
    const input = "Write a plan for our web app.";
    const p = protectPrompt(input);
    const spec = sampleSpec();

    const res = validateOutput({
      compiledOutput:
        "Build a web app using React and PostgreSQL that handles 10000 requests per second.",
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });

    assert.equal(res.ok, false);
    const rules = new Set(res.failures.map((f) => f.rule));
    assert.ok(rules.has("INVENTED_NUMBER"));
    assert.ok(rules.has("INVENTED_TECHNOLOGY"));
  });

  it("allows technologies and numbers supplied via Context Blocks", () => {
    const input = "Draft a rollout checklist for our API.";
    const contextBlocks = [
      { title: "Stack", content: "We run FastAPI on Redis with 99.9% uptime SLA." },
    ];
    const p = protectPrompt(input);
    const spec = sampleSpec();

    const res = validateOutput({
      compiledOutput:
        "Draft a rollout checklist for the FastAPI API using Redis targeting 99.9% uptime.",
      protectedPrompt: p,
      originalInput: input,
      contextBlocks,
      taskSpec: spec,
    });

    assert.equal(res.ok, true);
    assert.deepEqual(res.failures, []);
  });

  it("ignores markdown ordered-list numbering when checking for invented numbers", () => {
    const input = "Outline steps to onboard a new hire.";
    const p = protectPrompt(input);
    const spec = sampleSpec();

    const res = validateOutput({
      compiledOutput: "1. Send welcome note\n2. Assign mentor\n3. Schedule review",
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });

    assert.equal(res.ok, true);
  });

  it("enforces per-complexity length caps while excluding protected payload size", () => {
    const bigCode = "```ts\n" + "const x = 1;\n".repeat(120) + "```";
    const input = `Explain:\n${bigCode}`;
    const p = protectPrompt(input);
    const spec = sampleSpec({ complexity: "trivial" });

    // Large code block alone should not blow the trivial cap
    const maxCap = computeMaxLengthChars(
      "trivial",
      input.length,
      p.entries[0].original.length
    );
    assert.ok(maxCap > bigCode.length);

    const okRes = validateOutput({
      compiledOutput: `Explain:\n${p.entries[0].token}`,
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });
    assert.equal(okRes.ok, true);

    const bloated = validateOutput({
      compiledOutput: `${p.entries[0].token}\n` + "extra prose ".repeat(80),
      protectedPrompt: p,
      originalInput: input,
      taskSpec: spec,
    });
    assert.equal(bloated.ok, false);
    assert.ok(bloated.failures.some((f) => f.rule === "LENGTH_CAP_EXCEEDED"));
  });
});
