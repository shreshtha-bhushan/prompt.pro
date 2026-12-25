/**
 * PromptPro V4 Engine — Advanced Mode Pipeline
 *
 * Multi-step pipeline with shared deadline and single repair:
 *   protect → analyze (Haiku/analyzer) → validate TaskSpec
 *   → plan (deterministic) → compile (Sonnet/compiler)
 *   → validate output → [optional 1 repair call if time permits]
 *   → restore byte-for-byte
 *
 * Pure orchestration with dependency-injected `callModel` for deterministic
 * offline unit testing. Never retries HTTP 429 and never leaks prompt text.
 */

import type { OpenRouterResult } from "../openrouter.ts";
import { getV4Model, promptLengthForTokens, sizeMaxTokensForInput } from "../models.ts";
import {
  SHARED_REQUEST_DEADLINE_MS,
  createUsageRecord,
  resolveHostAdapter,
  summarizeUsage,
  type ContextBlock,
  type EngineInput,
  type EngineRequestTelemetry,
  type HostAdapter,
  type ProtectedPrompt,
  type TaskSpec,
  type UsageRecord,
  type ValidationFailure,
} from "./types.ts";
import { protectPrompt } from "./protect.ts";
import { buildOptimizationPlan, type OptimizationPlan } from "./plan.ts";
import {
  buildAnalyzeMessages,
  buildCompileMessages,
  buildRepairMessages,
  isPersonaAllowed,
  parseJsonObject,
  type CandidateStyleVariant,
} from "./prompts.ts";
import { isDeliverable, validateOutput, validateTaskSpec } from "./validate.ts";
import type { EngineCallModelFn } from "./quick.ts";

export const ADVANCED_ANALYZE_TIMEOUT_MS = 10_000;
export const ADVANCED_COMPILE_TIMEOUT_MS = 14_000;
export const ADVANCED_REPAIR_TIMEOUT_MS = 10_000;
export const MIN_REPAIR_BUDGET_MS = 4_000;

export interface AdvancedV4Success {
  ok: true;
  rewritten: string;
  model: string;
  taskSpec: TaskSpec;
  plan: OptimizationPlan;
  repaired: boolean;
  telemetry: EngineRequestTelemetry;
  path: "v4";
}

export interface AdvancedV4Failure {
  ok: false;
  status: number;
  code: string;
  message: string;
  model: string;
  validationFailures: ValidationFailure[];
  repaired: boolean;
  repairSkippedDueToDeadline: boolean;
  telemetry: EngineRequestTelemetry;
  path: "v4";
}

export type AdvancedV4Result = AdvancedV4Success | AdvancedV4Failure;

/**
 * Strip surrounding single ``` ... ``` wrapper if the compiler mistakenly added one.
 * Only strips when the entire output is wrapped in one fence and does NOT match a
 * protected placeholder payload (which is already replaced with [[...]] tokens).
 */
export function unwrapCompilerOutput(raw: string): string {
  const trimmed = (raw ?? "").trim();
  if (
    trimmed.startsWith("```") &&
    trimmed.endsWith("```") &&
    trimmed.indexOf("```", 3) === trimmed.length - 3
  ) {
    return trimmed
      .replace(/^```[a-zA-Z0-9_-]*\r?\n/, "")
      .replace(/\r?\n```$/, "")
      .trim();
  }
  return trimmed;
}

export function validateTaskSpecWithProtectedFallback(
  rawSpec: unknown,
  originalInput: string,
  protectedText: string,
  contextBlocks: ContextBlock[] = []
): { ok: true; spec: TaskSpec } | { ok: false; failures: ValidationFailure[] } {
  const specCheck = validateTaskSpec(rawSpec, originalInput, contextBlocks);
  if (specCheck.ok) return specCheck;
  if (specCheck.failures[0]?.rule === "INVALID_SOURCE_QUOTE") {
    return validateTaskSpec(rawSpec, protectedText, contextBlocks);
  }
  return specCheck;
}

export function remainingBudgetMs(deadlineAt: number): number {
  return deadlineAt - Date.now();
}

export function clampCallTimeoutMs(capMs: number, deadlineAt: number): number {
  return Math.max(1_000, Math.min(capMs, remainingBudgetMs(deadlineAt) - 500));
}

export interface AnalyzeStepResult {
  ok: true;
  taskSpec: TaskSpec;
  usage: UsageRecord;
}

export interface AnalyzeStepError {
  ok: false;
  status: number;
  code: string;
  message: string;
  model: string;
  validationFailures: ValidationFailure[];
  usage: UsageRecord;
}

export async function runAnalyzeStep(params: {
  input: EngineInput;
  protectedPrompt: ProtectedPrompt;
  contextBlocks: ContextBlock[];
  deadlineAt: number;
  callModel: EngineCallModelFn;
}): Promise<AnalyzeStepResult | AnalyzeStepError> {
  const { input, protectedPrompt, contextBlocks, deadlineAt, callModel } = params;
  const analyzerModel = getV4Model("analyzer");
  const messages = buildAnalyzeMessages({
    protectedText: protectedPrompt.protectedText,
    contextBlocks,
  });
  const totalInputChars = promptLengthForTokens(
    input.prompt,
    ...contextBlocks.flatMap((b) => [b.title, b.content])
  );
  const maxTokens = sizeMaxTokensForInput(totalInputChars, {
    extraBudget: 700,
    multiplier: 0.75,
  });

  const t0 = Date.now();
  const res: OpenRouterResult = await callModel(
    {
      model: analyzerModel,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
    },
    `${input.requestId}-analyze`,
    { maxRetries: 0, timeoutMs: clampCallTimeoutMs(ADVANCED_ANALYZE_TIMEOUT_MS, deadlineAt) }
  );
  const latencyMs =
    res.ok && typeof res.latencyMs === "number" ? res.latencyMs : Date.now() - t0;

  const usage = createUsageRecord({
    step: "analyze",
    model: res.model,
    inputTokens: res.ok ? res.usage?.inputTokens ?? 0 : 0,
    outputTokens: res.ok ? res.usage?.outputTokens ?? 0 : 0,
    latencyMs,
  });

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      code: res.code,
      message: res.message,
      model: analyzerModel,
      validationFailures: [],
      usage,
    };
  }

  const parsedJson = parseJsonObject(res.content);
  if (!parsedJson.ok) {
    return {
      ok: false,
      status: 502,
      code: "OPT_INVALID_JSON",
      message: "AI provider returned malformed TaskSpec output.",
      model: analyzerModel,
      validationFailures: [
        {
          rule: "INVALID_TASK_SPEC",
          detail: "Analyze response was not a valid JSON object",
        },
      ],
      usage,
    };
  }

  const validated = validateTaskSpecWithProtectedFallback(
    parsedJson.value,
    input.prompt,
    protectedPrompt.protectedText,
    contextBlocks
  );
  if (!validated.ok) {
    return {
      ok: false,
      status: 502,
      code: "OPT_VALIDATION_FAILED",
      message: "AI provider TaskSpec failed validation checks.",
      model: analyzerModel,
      validationFailures: validated.failures,
      usage,
    };
  }

  return { ok: true, taskSpec: validated.spec, usage };
}

export interface CompileStepOutput {
  modelResult: OpenRouterResult;
  rawCompiled: string;
  usage: UsageRecord;
}

export async function runCompileStep(params: {
  stepName: string;
  input: EngineInput;
  protectedPrompt: ProtectedPrompt;
  taskSpec: TaskSpec;
  plan: OptimizationPlan;
  contextBlocks: ContextBlock[];
  hostAdapter: HostAdapter;
  deadlineAt: number;
  variant?: CandidateStyleVariant;
  temperature?: number;
  callModel: EngineCallModelFn;
}): Promise<CompileStepOutput> {
  const {
    stepName,
    input,
    protectedPrompt,
    taskSpec,
    plan,
    contextBlocks,
    hostAdapter,
    deadlineAt,
    variant,
    temperature = 0.25,
    callModel,
  } = params;

  const compilerModel = getV4Model("compiler");
  const messages = buildCompileMessages({
    protectedText: protectedPrompt.protectedText,
    taskSpec,
    plan,
    contextBlocks,
    hostAdapter,
    variant,
    strategy: input.strategy,
    noFluff: input.noFluff,
    lowToken: input.lowToken,
    originalChars: input.prompt.length,
    protectedChars: protectedPrompt.entries.reduce((s, e) => s + e.original.length, 0),
  });
  const totalInputChars = promptLengthForTokens(
    input.prompt,
    ...contextBlocks.flatMap((b) => [b.title, b.content])
  );
  const maxTokens = sizeMaxTokensForInput(totalInputChars, {
    extraBudget: 640,
    multiplier: 1.25,
  });

  const t0 = Date.now();
  const modelResult = await callModel(
    {
      model: compilerModel,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user },
      ],
      temperature,
      max_tokens: maxTokens,
    },
    `${input.requestId}-${stepName}`,
    { maxRetries: 0, timeoutMs: clampCallTimeoutMs(ADVANCED_COMPILE_TIMEOUT_MS, deadlineAt) }
  );
  const latencyMs =
    modelResult.ok && typeof modelResult.latencyMs === "number"
      ? modelResult.latencyMs
      : Date.now() - t0;

  const usage = createUsageRecord({
    step: stepName,
    model: modelResult.model,
    inputTokens: modelResult.ok ? modelResult.usage?.inputTokens ?? 0 : 0,
    outputTokens: modelResult.ok ? modelResult.usage?.outputTokens ?? 0 : 0,
    latencyMs,
  });

  return {
    modelResult,
    rawCompiled: modelResult.ok ? unwrapCompilerOutput(modelResult.content) : "",
    usage,
  };
}

export async function runRepairStep(params: {
  input: EngineInput;
  protectedPrompt: ProtectedPrompt;
  taskSpec: TaskSpec;
  plan: OptimizationPlan;
  contextBlocks: ContextBlock[];
  hostAdapter: HostAdapter;
  previousOutput: string;
  failures: ValidationFailure[];
  deadlineAt: number;
  callModel: EngineCallModelFn;
  /** Defaults to the compiler model; Quick repairs with its own cheaper model */
  model?: string;
}): Promise<CompileStepOutput> {
  const {
    input,
    protectedPrompt,
    taskSpec,
    plan,
    contextBlocks,
    hostAdapter,
    previousOutput,
    failures,
    deadlineAt,
    callModel,
  } = params;

  const compilerModel = params.model ?? getV4Model("compiler");
  const messages = buildRepairMessages({
    protectedText: protectedPrompt.protectedText,
    taskSpec,
    plan,
    contextBlocks,
    hostAdapter,
    previousOutput,
    failures,
    strategy: input.strategy,
    noFluff: input.noFluff,
    lowToken: input.lowToken,
  });
  const totalInputChars = promptLengthForTokens(
    input.prompt,
    ...contextBlocks.flatMap((b) => [b.title, b.content])
  );
  const maxTokens = sizeMaxTokensForInput(totalInputChars, {
    extraBudget: 640,
    multiplier: 1.25,
  });

  const t0 = Date.now();
  const modelResult = await callModel(
    {
      model: compilerModel,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
    },
    `${input.requestId}-repair`,
    { maxRetries: 0, timeoutMs: clampCallTimeoutMs(ADVANCED_REPAIR_TIMEOUT_MS, deadlineAt) }
  );
  const latencyMs =
    modelResult.ok && typeof modelResult.latencyMs === "number"
      ? modelResult.latencyMs
      : Date.now() - t0;

  const usage = createUsageRecord({
    step: "repair",
    model: modelResult.model,
    inputTokens: modelResult.ok ? modelResult.usage?.inputTokens ?? 0 : 0,
    outputTokens: modelResult.ok ? modelResult.usage?.outputTokens ?? 0 : 0,
    latencyMs,
  });

  return {
    modelResult,
    rawCompiled: modelResult.ok ? unwrapCompilerOutput(modelResult.content) : "",
    usage,
  };
}

export async function runAdvancedV4(
  input: EngineInput,
  callModel: EngineCallModelFn
): Promise<AdvancedV4Result> {
  const compilerModel = getV4Model("compiler");
  const hostAdapter = resolveHostAdapter(input.site);
  const contextBlocks = input.contextBlocks ?? [];
  const startTime = Date.now();
  const deadlineMs = input.deadlineMs ?? SHARED_REQUEST_DEADLINE_MS;
  const deadlineAt = startTime + deadlineMs;
  const steps: UsageRecord[] = [];

  const fail = (params: {
    status: number;
    code: string;
    message: string;
    model: string;
    failures?: ValidationFailure[];
    repaired?: boolean;
    repairSkipped?: boolean;
  }): AdvancedV4Failure => {
    const telemetry = summarizeUsage({
      requestId: input.requestId,
      mode: "advanced",
      engine: "v4",
      steps,
      validationFailures: (params.failures ?? []).map((f) => f.rule),
    });
    telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);
    return {
      ok: false,
      status: params.status,
      code: params.code,
      message: params.message,
      model: params.model,
      validationFailures: params.failures ?? [],
      repaired: params.repaired ?? false,
      repairSkippedDueToDeadline: params.repairSkipped ?? false,
      telemetry,
      path: "v4",
    };
  };

  // 1. Protect code blocks, data, inline code, URLs, quoted strings
  const protectedPrompt = protectPrompt(input.prompt);

  // 2. Separate Analyze call (structured TaskSpec JSON)
  const analyze = await runAnalyzeStep({
    input,
    protectedPrompt,
    contextBlocks,
    deadlineAt,
    callModel,
  });
  steps.push(analyze.usage);
  if (!analyze.ok) {
    return fail({
      status: analyze.status,
      code: analyze.code,
      message: analyze.message,
      model: analyze.model,
      failures: analyze.validationFailures,
    });
  }

  // 3. Deterministic Plan (no model call)
  const plan = buildOptimizationPlan({
    taskSpec: analyze.taskSpec,
    tone: input.tone,
    style: input.style,
    contextBlocks,
    hostAdapter,
  });

  // 4. Separate Compile call
  const compiled = await runCompileStep({
    stepName: "compile",
    input,
    protectedPrompt,
    taskSpec: analyze.taskSpec,
    plan,
    contextBlocks,
    hostAdapter,
    deadlineAt,
    callModel,
  });
  steps.push(compiled.usage);

  if (!compiled.modelResult.ok) {
    return fail({
      status: compiled.modelResult.status,
      code: compiled.modelResult.code,
      message: compiled.modelResult.message,
      model: compilerModel,
    });
  }

  // 5. Validate compiled output
  const validation = validateOutput({
    compiledOutput: compiled.rawCompiled,
    protectedPrompt,
    originalInput: input.prompt,
    contextBlocks,
    taskSpec: analyze.taskSpec,
    allowPersona: isPersonaAllowed(input.strategy),
  });

  const succeed = (rewritten: string, wasRepaired: boolean): AdvancedV4Success => {
    const telemetry = summarizeUsage({
      requestId: input.requestId,
      mode: "advanced",
      engine: "v4",
      steps,
      validationFailures: [],
    });
    telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);
    return {
      ok: true,
      rewritten,
      model: compilerModel,
      taskSpec: analyze.taskSpec,
      plan,
      repaired: wasRepaired,
      telemetry,
      path: "v4",
    };
  };

  if (validation.ok) return succeed(validation.restoredOutput, false);

  // Wordy or filler-only problems: worth a repair, but never worth an error
  const fallback = isDeliverable(validation) ? validation.restoredOutput : null;

  // 6. Skip repair if shared deadline is running low
  if (remainingBudgetMs(deadlineAt) < MIN_REPAIR_BUDGET_MS) {
    if (fallback !== null) return succeed(fallback, false);
    const rules = validation.failures.map((f) => f.rule);
    return fail({
      status: 502,
      code: "OPT_VALIDATION_FAILED",
      message: `Optimization failed validation (${rules.join(", ")}); repair skipped due to time budget.`,
      model: compilerModel,
      failures: validation.failures,
      repairSkipped: true,
    });
  }

  // 7. Single Repair call
  const repaired = await runRepairStep({
    input,
    protectedPrompt,
    taskSpec: analyze.taskSpec,
    plan,
    contextBlocks,
    hostAdapter,
    previousOutput: compiled.rawCompiled,
    failures: validation.failures,
    deadlineAt,
    callModel,
  });
  steps.push(repaired.usage);

  if (!repaired.modelResult.ok) {
    if (fallback !== null) return succeed(fallback, false);
    return fail({
      status: repaired.modelResult.status,
      code: repaired.modelResult.code,
      message: repaired.modelResult.message,
      model: compilerModel,
      failures: validation.failures,
      repaired: true,
    });
  }

  const revalidated = validateOutput({
    compiledOutput: repaired.rawCompiled,
    protectedPrompt,
    originalInput: input.prompt,
    contextBlocks,
    taskSpec: analyze.taskSpec,
    allowPersona: isPersonaAllowed(input.strategy),
  });

  if (!isDeliverable(revalidated)) {
    if (fallback !== null) return succeed(fallback, false);
    const rules = revalidated.failures.map((f) => f.rule);
    return fail({
      status: 502,
      code: "OPT_VALIDATION_FAILED",
      message: `Optimization failed validation after repair (${rules.join(", ")}).`,
      model: compilerModel,
      failures: revalidated.failures,
      repaired: true,
    });
  }

  return succeed(revalidated.restoredOutput, true);
}
