/**
 * PromptPro V4 Engine — Deterministic Planner (No Model Call)
 *
 * Maps a validated TaskSpec + optional user overrides (style, tone,
 * Context Blocks, host adapter) to the exact structural plan passed into
 * the compiler. User-selected overrides always win over automatic choices.
 */

import type {
  ContextBlock,
  HostAdapter,
  TaskSpec,
  TaskType,
} from "./types.ts";

export interface OptimizationPlan {
  taskType: TaskType;
  complexity: TaskSpec["complexity"];
  /** True when the prompt is trivial and should receive light cleanup only or stay unchanged */
  trivialCleanupOnly: boolean;
  /** Ordered structural focus items for the compiler */
  sections: string[];
  /** Use markdown headings only when the task has 3 or more distinct parts */
  allowHeadings: boolean;
  /** User-explicit tone override (takes precedence over inferred tone) */
  toneOverride: string | null;
  /** User-explicit style override (takes precedence over automatic plan defaults) */
  styleOverride: string | null;
  /** Whether active Context Blocks were supplied separately */
  hasContextBlocks: boolean;
  contextBlockTitles: string[];
  /** Whether the analyzer detected conflicting requirements that must be surfaced */
  mustSurfaceConflicts: boolean;
  /** Optional host-site adapter notes (neutral by default) */
  hostGuidance: string[];
}

const TASK_PLAN_SECTIONS: Record<TaskType, readonly string[]> = {
  coding: ["requirements", "boundaries", "acceptance checks"],
  research: [
    "scope",
    "time period",
    "evidence and source standard",
    "deliverable",
  ],
  writing: ["audience", "tone", "length", "creative latitude"],
  learning: ["level", "depth", "examples"],
  analysis: ["question", "inputs", "method", "output format"],
  general: ["direct instruction"],
};

export interface BuildPlanParams {
  taskSpec: TaskSpec;
  tone?: string | null;
  style?: string | null;
  contextBlocks?: ContextBlock[];
  hostAdapter?: HostAdapter;
}

export function buildOptimizationPlan(params: BuildPlanParams): OptimizationPlan {
  const { taskSpec, contextBlocks = [], hostAdapter } = params;
  const toneOverride = normalizeOverride(params.tone);
  const styleOverride = normalizeOverride(params.style);

  const isTrivial = taskSpec.complexity === "trivial";
  const baseSections = isTrivial
    ? ["light cleanup only (or keep unchanged)"]
    : [...TASK_PLAN_SECTIONS[taskSpec.taskType]];

  // User-selected style overrides automatic defaults by surfacing explicitly
  if (styleOverride && !isTrivial) {
    baseSections.push(`style preference: ${styleOverride}`);
  }
  if (toneOverride && !isTrivial) {
    const toneIdx = baseSections.indexOf("tone");
    if (toneIdx >= 0) {
      baseSections[toneIdx] = `tone: ${toneOverride}`;
    } else {
      baseSections.push(`tone: ${toneOverride}`);
    }
  }

  const distinctParts = isTrivial
    ? 1
    : Math.max(
        TASK_PLAN_SECTIONS[taskSpec.taskType].length,
        taskSpec.constraints.length >= 3 ? 3 : 0
      );

  return {
    taskType: taskSpec.taskType,
    complexity: taskSpec.complexity,
    trivialCleanupOnly: isTrivial,
    sections: baseSections,
    allowHeadings: !isTrivial && distinctParts >= 3,
    toneOverride,
    styleOverride,
    hasContextBlocks: contextBlocks.length > 0,
    contextBlockTitles: contextBlocks.map((b) => b.title),
    mustSurfaceConflicts: taskSpec.conflicts.length > 0,
    hostGuidance: hostAdapter ? [...hostAdapter.compilerGuidance] : [],
  };
}

function normalizeOverride(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "none") return null;
  return trimmed;
}
