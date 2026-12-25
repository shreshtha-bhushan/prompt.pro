import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectPrompt } from "../protect.ts";
import { validateOutput } from "../validate.ts";
import type { ContextBlock, TaskSpec } from "../types.ts";

type Constraint = TaskSpec["constraints"][number];

/** Rules broken by `output`; `{0}` in it stands for the prompt's first placeholder. */
function check(
  prompt: string,
  output: string,
  constraints: Constraint[] = [],
  contextBlocks: ContextBlock[] = []
): string[] {
  const protectedPrompt = protectPrompt(prompt);
  const token = protectedPrompt.entries[0]?.token ?? "";
  const swap = (s: string) => s.replace("{0}", () => token);
  return validateOutput({
    compiledOutput: swap(output),
    protectedPrompt,
    originalInput: prompt,
    contextBlocks,
    taskSpec: {
      intent: "x",
      taskType: "general",
      complexity: "standard",
      constraints: constraints.map((c) => ({ text: swap(c.text), sourceQuote: swap(c.sourceQuote) })),
      facts: [],
      outputExpectation: null,
      missing: [],
      conflicts: [],
    },
  }).failures.map((f) => f.rule);
}
/** A constraint quoted word for word from the prompt */
const quoted = (sourceQuote: string, text = sourceQuote): Constraint => ({ text, sourceQuote });

describe("names in constraints", () => {
  const prompt = "Write a blog post about tea. Keep it under 200 words. Mention Darjeeling and HTML.";

  it("ignores how the analyzer phrased the constraint", () => {
    const c = quoted("Keep it under 200 words", "Limit length to 200 words");
    assert.deepEqual(check(prompt, "Write a blog post about tea in under 200 words.", [c]), []);
  });

  it("ignores ordinary words at a sentence start and in capitals", () => {
    const shouted = "DO NOT use emojis. Summarize the text.";
    const c = [quoted("DO NOT use emojis"), quoted("Summarize the text")];
    assert.deepEqual(check(shouted, "Give a summary of the text. Do not use emojis.", c), []);
  });

  it("still requires names the user wrote", () => {
    const c = [quoted("Mention Darjeeling and HTML")];
    assert.deepEqual(check(prompt, "Write about tea and mention HTML.", c), ["CONSTRAINT_NAME_DROPPED"]);
    assert.deepEqual(check(prompt, "Write about tea. Mention Darjeeling.", c), ["CONSTRAINT_NAME_DROPPED"]);
    assert.deepEqual(check("TypeScript only please", "Write the code.", [quoted("TypeScript")]), [
      "CONSTRAINT_NAME_DROPPED",
    ]);
  });
});

describe("constraints that mention a placeholder", () => {
  const prompt = "summarise https://example.com/a in 3 bullets";
  const c = [quoted("summarise {0} in 3 bullets")];

  it("does not read the placeholder's own text as a constraint", () => {
    assert.deepEqual(check(prompt, "Summarise {0} in 3 bullets.", c), []);
  });

  it("still checks the words around it", () => {
    assert.deepEqual(check(prompt, "Summarise {0}.", c), ["CONSTRAINT_NUMBER_DROPPED"]);
  });
});
