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

describe("technologies that are also everyday words", () => {
  const prompt = "write a short apology email to a customer";
  const flagged = (output: string, input = prompt) =>
    check(input, output).includes("INVENTED_TECHNOLOGY");

  it("allows the everyday meaning", () => {
    for (const output of [
      "Write a short apology email promising a swift resolution.",
      "Express regret, and explain how we will react.",
      "Swift, sincere wording.\n- Express regret\n- Avoid rust-coloured text",
    ]) {
      assert.equal(flagged(output), false, output);
    }
  });

  it("still flags an invented technology", () => {
    for (const output of [
      "Build the email page with React.",
      "Use a react component for the email.",
      "Write it as a python script.",
      "Store the email in redis.",
      "React components should render the email.",
    ]) {
      assert.equal(flagged(output), true, output);
    }
  });

  it("allows it when the user named it in any form", () => {
    assert.equal(flagged("Build a login form with React.", "make a login form in react"), false);
  });
});

describe("numbers that only give an order", () => {
  const flagged = (output: string) =>
    check("explain how to make tea", output).includes("INVENTED_NUMBER");

  it("allows numbered steps, headings and lists", () => {
    for (const output of [
      "## Step 1: Boil water\n## Step 2: Steep the tea",
      "**1. Boil water**\n**2. Steep**\nRepeat step 2 if it is weak.",
      "## 1 Water\n## 2 Tea",
      "Phase 1 covers water. Phase 2 covers tea. Phases 1 and 2 overlap.",
      "Follow steps 1-3 in order.",
    ]) {
      assert.equal(flagged(output), false, output);
    }
  });

  it("still flags invented amounts", () => {
    for (const output of [
      "## Step 1: Boil 2 cups of water",
      "Steep for 5 minutes.",
      "Mention the phase 3 trial.",
      "Step 1: heat it. Step 2: wait 10 minutes.",
    ]) {
      assert.equal(flagged(output), true, output);
    }
  });
});

describe("numbers with units", () => {
  const prompt = "make the page load under 200ms";
  const c = [quoted("under 200ms")];

  it("accepts the same limit in another spelling", () => {
    for (const limit of ["200ms", "200 ms", "200 milliseconds", "200-ms"]) {
      assert.deepEqual(check(prompt, `Make the page load in under ${limit}.`, c), [], limit);
    }
  });

  it("flags a dropped or changed limit", () => {
    assert.deepEqual(check(prompt, "Make the page load quickly.", c), ["CONSTRAINT_NUMBER_DROPPED"]);
    for (const limit of ["900ms", "200 seconds", "200s"]) {
      assert.deepEqual(
        check(prompt, `Make the page load in under ${limit}.`, c),
        ["CONSTRAINT_NUMBER_DROPPED", "INVENTED_NUMBER"],
        limit
      );
    }
  });

  it("reads thousands, decades, sizes and labels sensibly", () => {
    assert.deepEqual(check("reach 10k users", "Reach 10,000 users.", [quoted("10k users")]), []);
    assert.deepEqual(check("90s music quiz", "A quiz on 1990s music.", [quoted("90s music")]), []);
    assert.deepEqual(check("make a banner", "Make a 3D banner for the 1st page."), []);
    assert.deepEqual(check("make a banner", "Make a banner 10px high."), ["INVENTED_NUMBER"]);
  });
});

describe("numbers written as words", () => {
  it("treats a word and its digits as the same number", () => {
    for (const [word, digits] of [
      ["three", "3"], ["twenty-five", "25"], ["two hundred", "200"], ["a dozen", "12"],
      ["one hundred and fifty", "150"], ["two thousand five hundred", "2,500"],
    ]) {
      const c = (n: string) => [quoted(`${n} taglines`)];
      assert.deepEqual(check(`write ${word} taglines`, `Write ${digits} taglines.`, c(word)), [], word);
      assert.deepEqual(check(`write ${digits} taglines`, `Write ${word} taglines.`, c(digits)), [], word);
    }
  });

  it("does not add up separate numbers", () => {
    assert.deepEqual(check("pick one, two or three", "Pick 1, 2 or 3."), []);
    assert.deepEqual(check("count one two three", "Count to 6."), ["INVENTED_NUMBER"]);
  });

  it("still flags a different number", () => {
    assert.deepEqual(check("write three taglines", "Write 5 taglines."), ["INVENTED_NUMBER"]);
  });
});

describe("negated constraints", () => {
  const prompt = "list cafes. do not include chains. do not use emojis";
  const c = [quoted("do not include chains"), quoted("do not use emojis")];
  const DROPPED = ["CONSTRAINT_NEGATION_DROPPED"];

  it("flags one missing rule when another one is still there", () => {
    assert.deepEqual(check(prompt, "List cafes. Do not use emojis.", c), DROPPED);
    assert.deepEqual(check(prompt, "List cafes. Do not include chains.", c), DROPPED);
    assert.deepEqual(check(prompt, "List cafes, including chains. Do not use emojis.", c), DROPPED);
    assert.deepEqual(check(prompt, "List cafes with chains and emojis.", c), DROPPED);
    assert.deepEqual(check(prompt, "Just list cafes. Do not use emojis.", c), DROPPED);
  });

  it("accepts the rules in other words and layouts", () => {
    for (const output of [
      "List cafes. Do not include chains or emojis.",
      "List cafes, excluding chains, without emojis.",
      "List independent cafes only. Skip the emoji.",
      "List non-chain cafes. Keep it emoji-free.",
      "List cafes.\n\nAvoid:\n- Chains\n- Emojis",
      "List cafes.\n\n**Do not include:**\n\n1. Chain cafes\n2. Emojis",
      "List cafes. Chains are not allowed. Don\u2019t use emojis.",
    ]) {
      assert.deepEqual(check(prompt, output, c), [], output);
    }
  });

  it("accepts wording without a listed negative word", () => {
    const jargon = [quoted("no jargon")];
    assert.deepEqual(check("explain tea, no jargon", "Explain tea, free of jargon.", jargon), []);
    assert.deepEqual(check("explain tea, no jargon", "Explain tea in detail.", jargon), DROPPED);
  });

  it("does not require a negation that only the analyzer wrote", () => {
    const limit = [quoted("under 200 words", "Do not exceed 200 words")];
    assert.deepEqual(check("tea post under 200 words", "Write a tea post under 200 words.", limit), []);
  });

  it("reads 'no more than' as a limit", () => {
    const limit = [quoted("no more than 200 words")];
    const p = "tea post, no more than 200 words";
    assert.deepEqual(check(p, "Write a tea post of at most 200 words.", limit), []);
    assert.deepEqual(check(p, "Write a tea post of 200 words.", limit), DROPPED);
    const both = [...limit, quoted("no emojis")];
    assert.deepEqual(
      check(`${p}, no emojis`, "Write a tea post of no more than 200 words.", both),
      DROPPED
    );
  });

  it("accepts a rule about a placeholder", () => {
    const p = 'write a pitch, do not say "synergy", no emojis';
    const rules = [quoted("do not say {0}"), quoted("no emojis")];
    assert.deepEqual(check(p, "Write a pitch. Avoid {0} and emojis.", rules), []);
    assert.deepEqual(check(p, "Write a pitch about {0}. Avoid emojis.", rules), DROPPED);
  });
});
