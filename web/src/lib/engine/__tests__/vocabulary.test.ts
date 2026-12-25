import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FIELD_RULES, findVocabularyHints, MAX_VOCABULARY_HINTS } from "../vocabulary.ts";
import { buildQuickMessages, buildDirectives } from "../prompts.ts";
import { KNOWN_TECHNOLOGIES, validateOutput } from "../validate.ts";
import { protectPrompt } from "../protect.ts";
import { resolveHostAdapter } from "../types.ts";

const HITS: Array<[string, string]> = [
  ["Make my three.js car game look realistic", "normal and roughness maps"],
  ["Build an ocean scene in Blender with big waves", "Gerstner waves"],
  ["Make a frosted glass card in CSS", "backdrop blur"],
  ["Make the landing page animations smoother", "spring easing"],
  ["My API is slow, make it faster", "covering indexes"],
  ["Make the backend secure", "least privilege"],
  ["Write a more engaging blog intro", "active voice"],
  ["Cinematic portrait photo of an old sailor", "rim light"],
];

const MISSES = [
  "List 3 colors.",
  "Explain photosynthesis",
  "What is the capital of France?",
  "Give me a realistic budget for a family of four",
  "Write a function that reverses a string",
  "Explain how a secure API works in simple words for beginners",
  "Plan a smooth two-day trip to Jaipur",
];

describe("precise vocabulary hints", () => {
  it("suggests only terms that the output validator accepts", () => {
    const prompt = "make it better";
    for (const term of FIELD_RULES.flatMap((f) => f.qualities.flatMap((q) => q.terms))) {
      const { failures } = validateOutput({
        compiledOutput: `Improve it with ${term}.`,
        protectedPrompt: protectPrompt(prompt),
        originalInput: prompt,
        taskSpec: {
          intent: "x",
          taskType: "general",
          complexity: "standard",
          constraints: [],
          facts: [],
          outputExpectation: null,
          missing: [],
          conflicts: [],
        },
      });
      assert.deepEqual(failures, [], term);
    }
  });

  for (const [prompt, term] of HITS) {
    it(`offers "${term}" for: ${prompt}`, () => {
      const terms = findVocabularyHints(prompt).flatMap((h) => h.terms);
      assert.ok(terms.includes(term), `got: ${terms.join(", ")}`);
    });
  }

  for (const prompt of MISSES) {
    it(`adds nothing for: ${prompt}`, () => {
      assert.deepEqual(findVocabularyHints(prompt), []);
    });
  }

  it("never suggests something the invention validator would reject", () => {
    const everything = HITS.flatMap(([p]) => findVocabularyHints(p).flatMap((h) => h.terms));
    for (const term of everything) {
      assert.ok(!/\d/.test(term.replace("N+1", "")), term);
      for (const tech of KNOWN_TECHNOLOGIES) {
        assert.ok(!term.toLowerCase().split(/\W+/).includes(tech.toLowerCase()), `${term} names ${tech}`);
      }
    }
  });

  it("caps the number of hints", () => {
    const hints = findVocabularyHints("realistic cinematic 3d ocean game with destruction, modern smooth glass css ui");
    assert.equal(hints.length, MAX_VOCABULARY_HINTS);
  });

  it("costs nothing on prompts that do not match", () => {
    const hostAdapter = resolveHostAdapter(null);
    const plain = buildQuickMessages({ protectedText: "List 3 colors.", hostAdapter }).system;
    const hinted = buildQuickMessages({ protectedText: "Make my three.js scene realistic", hostAdapter }).system;
    assert.ok(!plain.includes("PRECISE TERMS"));
    assert.ok(hinted.includes("PRECISE TERMS"));
  });
});

describe("strategy and settings reach the compiler", () => {
  it("maps each user choice to an instruction", () => {
    assert.match(buildDirectives({ strategy: "elaborate" }).join(), /elaborate/);
    assert.match(buildDirectives({ strategy: "concise" }).join(), /shortest prompt/);
    assert.match(buildDirectives({ strategy: "role" }).join(), /relevant role/);
    assert.match(buildDirectives({ noFluff: true }).join(), /No fluff/);
    assert.match(buildDirectives({ lowToken: true }).join(), /Low token/);
    assert.deepEqual(buildDirectives({ strategy: "enhance" }), []);
  });
});
