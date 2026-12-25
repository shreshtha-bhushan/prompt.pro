/**
 * PromptPro V4 Engine — Quick Mode Pipeline
 *
 * Single-call pipeline:
 *   protect → combined analyze + compile (1 LLM call) → parse JSON
 *   → validate TaskSpec (schema + exact sourceQuote) → plan (deterministic)
 *   → validate compiled output (placeholders, constraints, inventions, cap)
 *   → restore byte-for-byte
 *
 * Pure orchestration with dependency-injected `callModel` for deterministic
 * offline unit testing. Never logs or returns user prompt text in errors.
 */

import { z } from "zod";
import type { OpenRouterRequest, OpenRouterResult } from "../openrouter.ts";
import { getV4Model, promptLengthForTokens, sizeMaxTokensForInput } from "../models.ts";
import {
  SHARED_REQUEST_DEADLINE_MS,
  createUsageRecord,
  resolveHostAdapter,
  summarizeUsage,
  type EngineInput,
  type EngineRequestTelemetry,
  type TaskSpec,
  type UsageRecord,
  type ValidationFailure,
  type ValidationRuleCode,
} from "./types.ts";
import { protectPrompt } from "./protect.ts";
import { buildOptimizationPlan, type OptimizationPlan } from "./plan.ts";
import { buildQuickMessages, isPersonaAllowed, parseJsonObject } from "./prompts.ts";
import { isDeliverable, validateOutput, validateTaskSpec } from "./validate.ts";
import { remainingBudgetMs, runRepairStep } from "./advanced.ts";

export const QUICK_PER_CALL_TIMEOUT_MS = 15_000;
/** Quick repairs only when there is comfortable time left */
export const QUICK_MIN_REPAIR_BUDGET_MS = 6_000;

const QuickResponseEnvelopeSchema = z.object({
  taskSpec: z.unknown(),
  compiledPrompt: z.string().min(1),
});

export type EngineCallModelFn = (
  payload: OpenRouterRequest,
  requestId: string,
  config?: { maxRetries?: number; timeoutMs?: number }
) => Promise<OpenRouterResult>;

export interface QuickV4Success {
  ok: true;
  rewritten: string;
  model: string;
  taskSpec: TaskSpec;
  plan: OptimizationPlan;
  telemetry: EngineRequestTelemetry;
  /** True when one repair call fixed a validation failure */
  repaired: boolean;
  path: "v4";
}

export interface QuickV4Failure {
  ok: false;
  status: number;
  code: string;
  message: string;
  model: string;
  validationFailures: ValidationFailure[];
  telemetry: EngineRequestTelemetry;
  path: "v4";
}

export type QuickV4Result = QuickV4Success | QuickV4Failure;

export async function runQuickV4(
  input: EngineInput,
  callModel: EngineCallModelFn
): Promise<QuickV4Result> {
  const model = getV4Model("analyzer");
  const hostAdapter = resolveHostAdapter(input.site);
  const contextBlocks = input.contextBlocks ?? [];
  const deadlineMs = input.deadlineMs ?? SHARED_REQUEST_DEADLINE_MS;
  const startTime = Date.now();
  const timeoutMs = Math.max(
    1_000,
    Math.min(QUICK_PER_CALL_TIMEOUT_MS, deadlineMs - 500)
  );

  // 1. Protect code blocks, data, inline code, URLs, quoted strings
  const protectedPrompt = protectPrompt(input.prompt);

  // 2. Build combined Quick analyze + compile prompt (contextBlocks kept separate!)
  const messages = buildQuickMessages({
    protectedText: protectedPrompt.protectedText,
    tone: input.tone,
    style: input.style,
    contextBlocks,
    hostAdapter,
    strategy: input.strategy,
    noFluff: input.noFluff,
    lowToken: input.lowToken,
    originalChars: input.prompt.length,
    protectedChars: protectedPrompt.entries.reduce((s, e) => s + e.original.length, 0),
  });

  // Size max_tokens to full input + context + TaskSpec JSON overhead
  const totalInputChars = promptLengthForTokens(
    input.prompt,
    ...contextBlocks.flatMap((b) => [b.title, b.content])
  );
  const maxTokens = sizeMaxTokensForInput(totalInputChars, {
    extraBudget: 900,
    multiplier: 1.35,
  });

  const stepStart = Date.now();
  const modelResult = await callModel(
    {
      model,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user },
      ],
      temperature: 0.2,
      max_tokens: maxTokens,
    },
    input.requestId,
    // Do not retry 429s (handled in openrouter.ts); keep Quick fast within deadline
    { maxRetries: 0, timeoutMs }
  );
  const stepLatency =
    modelResult.ok && typeof modelResult.latencyMs === "number"
      ? modelResult.latencyMs
      : Date.now() - stepStart;

  const steps: UsageRecord[] = [];
  const usageStep = createUsageRecord({
    step: "quick_analyze_compile",
    model: modelResult.model,
    inputTokens: modelResult.ok ? modelResult.usage?.inputTokens ?? 0 : 0,
    outputTokens: modelResult.ok ? modelResult.usage?.outputTokens ?? 0 : 0,
    latencyMs: stepLatency,
  });

  steps.push(usageStep);

  const buildFailure = (
    status: number,
    code: string,
    message: string,
    failures: ValidationFailure[] = []
  ): QuickV4Failure => ({
    ok: false,
    status,
    code,
    message,
    model,
    validationFailures: failures,
    telemetry: summarizeUsage({
      requestId: input.requestId,
      mode: "quick",
      engine: "v4",
      steps,
      validationFailures: failures.map((f) => f.rule),
    }),
    path: "v4",
  });

  if (!modelResult.ok) {
    return buildFailure(
      modelResult.status,
      modelResult.code,
      modelResult.message
    );
  }

  // 3. Parse structured JSON envelope
  const parsedJson = parseJsonObject(modelResult.content);
  if (!parsedJson.ok) {
    return buildFailure(
      502,
      "OPT_INVALID_JSON",
      "AI provider returned malformed structured output.",
      [
        {
          rule: "INVALID_TASK_SPEC",
          detail: "Quick response was not a valid JSON object",
        },
      ]
    );
  }

  const envelope = QuickResponseEnvelopeSchema.safeParse(parsedJson.value);
  if (!envelope.success) {
    return buildFailure(
      502,
      "OPT_INVALID_ENVELOPE",
      "AI provider returned an incomplete optimization response.",
      [
        {
          rule: "INVALID_TASK_SPEC",
          detail: `Quick JSON envelope failed validation (${envelope.error.issues.length} issue(s))`,
          count: envelope.error.issues.length,
        },
      ]
    );
  }

  // 4. Validate TaskSpec (schema + sourceQuote exact substring of protected or original input)
  // Allow quotes to match either raw original input or protectedText (since placeholders replaced spans)
  const specCheck = validateTaskSpec(envelope.data.taskSpec, input.prompt, contextBlocks);
  let validatedSpec: TaskSpec;
  if (!specCheck.ok) {
    const altCheck =
      specCheck.failures[0]?.rule === "INVALID_SOURCE_QUOTE"
        ? validateTaskSpec(
            envelope.data.taskSpec,
            protectedPrompt.protectedText,
            contextBlocks
          )
        : specCheck;
    if (!altCheck.ok) {
      return buildFailure(
        502,
        "OPT_VALIDATION_FAILED",
        "AI provider output failed validation checks.",
        altCheck.failures
      );
    }
    validatedSpec = altCheck.spec;
  } else {
    validatedSpec = specCheck.spec;
  }

  // 5. Deterministic Plan (no model call)
  const plan = buildOptimizationPlan({
    taskSpec: validatedSpec,
    tone: input.tone,
    style: input.style,
    contextBlocks,
    hostAdapter,
  });

  // 6. Validate compiled output & restore placeholders byte-for-byte
  const validate = (compiledOutput: string) =>
    validateOutput({
      compiledOutput,
      protectedPrompt,
      originalInput: input.prompt,
      contextBlocks,
      taskSpec: validatedSpec,
      allowPersona: isPersonaAllowed(input.strategy),
    });

  let validation = validate(envelope.data.compiledPrompt);
  let repaired = false;
  const deadlineAt = startTime + deadlineMs;

  if (!validation.ok && remainingBudgetMs(deadlineAt) >= QUICK_MIN_REPAIR_BUDGET_MS) {
    const repair = await runRepairStep({
      input,
      protectedPrompt,
      taskSpec: validatedSpec,
      plan,
      contextBlocks,
      hostAdapter,
      previousOutput: envelope.data.compiledPrompt,
      failures: validation.failures,
      deadlineAt,
      callModel,
      model,
    });
    steps.push(repair.usage);
    if (repair.modelResult.ok) {
      const second = validate(repair.rawCompiled);
      if (second.ok || (isDeliverable(second) && !isDeliverable(validation))) {
        validation = second;
        repaired = true;
      }
    }
  }

  if (!isDeliverable(validation)) {
    const rules: ValidationRuleCode[] = validation.failures.map((f) => f.rule);
    return buildFailure(
      502,
      "OPT_VALIDATION_FAILED",
      `Optimization failed validation (${rules.join(", ")}).`,
      validation.failures
    );
  }

  const telemetry = summarizeUsage({
    requestId: input.requestId,
    mode: "quick",
    engine: "v4",
    steps,
    validationFailures: [],
  });
  // Capture true end-to-end latency in telemetry
  telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);

  return {
    ok: true,
    rewritten: validation.restoredOutput,
    model,
    taskSpec: validatedSpec,
    plan,
    telemetry,
    repaired,
    path: "v4",
  };
}
