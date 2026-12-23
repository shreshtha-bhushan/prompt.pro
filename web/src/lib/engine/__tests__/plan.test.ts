import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildOptimizationPlan } from "../plan.ts";
import { resolveHostAdapter, type TaskSpec } from "../types.ts";

const makeSpec = (overrides: Partial<TaskSpec> = {}): TaskSpec => ({
  intent: "Test intent",
  taskType: "general",
  complexity: "standard",
  constraints: [],
  facts: [],
  outputExpectation: null,
  missing: [],
  conflicts: [],
  ...overrides,
});

describe("buildOptimizationPlan", () => {
  it("handles trivial prompts with light cleanup only and no headings", () => {
    const plan = buildOptimizationPlan({
      taskSpec: makeSpec({ taskType: "coding", complexity: "trivial" }),
      tone: "casual",
    });

    assert.equal(plan.trivialCleanupOnly, true);
    assert.equal(plan.allowHeadings, false);
    assert.match(plan.sections[0], /light cleanup/i);
  });

  it("maps each task type to its deterministic sections", () => {
    const coding = buildOptimizationPlan({ taskSpec: makeSpec({ taskType: "coding" }) });
    assert.deepEqual(coding.sections, ["requirements", "boundaries", "acceptance checks"]);
    assert.equal(coding.allowHeadings, true);

    const research = buildOptimizationPlan({ taskSpec: makeSpec({ taskType: "research" }) });
    assert.deepEqual(research.sections, [
      "scope",
      "time period",
      "evidence and source standard",
      "deliverable",
    ]);

    const writing = buildOptimizationPlan({ taskSpec: makeSpec({ taskType: "writing" }) });
    assert.deepEqual(writing.sections, ["audience", "tone", "length", "creative latitude"]);

    const learning = buildOptimizationPlan({ taskSpec: makeSpec({ taskType: "learning" }) });
    assert.deepEqual(learning.sections, ["level", "depth", "examples"]);

    const analysis = buildOptimizationPlan({ taskSpec: makeSpec({ taskType: "analysis" }) });
    assert.deepEqual(analysis.sections, ["question", "inputs", "method", "output format"]);

    const general = buildOptimizationPlan({ taskSpec: makeSpec({ taskType: "general" }) });
    assert.deepEqual(general.sections, ["direct instruction"]);
    assert.equal(general.allowHeadings, false);
  });

  it("applies user tone, style, context block overrides, and flags conflicts", () => {
    const plan = buildOptimizationPlan({
      taskSpec: makeSpec({
        taskType: "writing",
        conflicts: ["Conflicting length targets"],
      }),
      tone: "direct",
      style: "technical",
      contextBlocks: [{ title: "Voice", content: "No emojis." }],
      hostAdapter: resolveHostAdapter("claude"),
    });

    assert.equal(plan.toneOverride, "direct");
    assert.equal(plan.styleOverride, "technical");
    assert.ok(plan.sections.includes("tone: direct"));
    assert.ok(plan.sections.includes("style preference: technical"));
    assert.equal(plan.hasContextBlocks, true);
    assert.deepEqual(plan.contextBlockTitles, ["Voice"]);
    assert.equal(plan.mustSurfaceConflicts, true);
  });
});
