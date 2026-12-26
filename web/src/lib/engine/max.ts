/**
 * PromptPro V4 Engine — Max Mode Pipeline
 *
 * Pipeline:
 *   protect → analyze (analyzer) → validate TaskSpec → plan (deterministic)
 *   → 3 compiler candidates in PARALLEL (direct, structured, strict_fidelity)
 *   → deterministic validate each candidate
 *   → [if 0 valid and time permits: 1 repair call on closest candidate]
 *   → [if 2-3 valid and time permits: blind rank]
 *   → restore byte-for-byte
 *
 * Pure orchestration with dependency-injected `callModel` for deterministic
 * offline unit testing. Never retries HTTP 429 and never leaks prompt text.
 */

import { z } from "zod";
import {
  SHARED_REQUEST_DEADLINE_MS,
  createUsageRecord,
  engineModel,
  resolveHostAdapter,
  summarizeUsage,
  type EngineInput,
  type EngineRequestTelemetry,
  type TaskSpec,
  type UsageRecord,
  type ValidationFailure,
} from "./types.ts";
import { protectPrompt } from "./protect.ts";
import { buildOptimizationPlan, type OptimizationPlan } from "./plan.ts";
import {
  buildRankMessages,
  rankFormat,
  parseJsonObject,
  type CandidateStyleVariant,
} from "./prompts.ts";
import { isPersonaAllowed } from "./prompts.ts";
import { isDeliverable, validateOutput } from "./validate.ts";
import type { EngineCallModelFn } from "./quick.ts";
import {
  MIN_REPAIR_BUDGET_MS,
  clampCallTimeoutMs,
  remainingBudgetMs,
  runAnalyzeStep,
  runCompileStep,
  runRepairStep,
} from "./advanced.ts";

export const MAX_RANK_TIMEOUT_MS = 8_000;
export const MIN_RANK_BUDGET_MS = 3_000;

const MAX_VARIANTS: readonly CandidateStyleVariant[] = [
  "direct",
  "structured",
  "strict_fidelity",
];

const CANDIDATE_LABELS = ["A", "B", "C"] as const;

const RankResponseSchema = z.object({
  winnerLabel: z.string().min(1),
  reasonCode: z.string().optional(),
});

export type MaxRankedBy = "ranker" | "single_valid" | "fallback_valid";

export interface MaxV4Success {
  ok: true;
  rewritten: string;
  model: string;
  rankerModel: string | null;
  rankedBy: MaxRankedBy;
  taskSpec: TaskSpec;
  plan: OptimizationPlan;
  candidateCount: number;
  validCandidateCount: number;
  repaired: boolean;
  telemetry: EngineRequestTelemetry;
  path: "v4";
}

export interface MaxV4Failure {
  ok: false;
  status: number;
  code: string;
  message: string;
  model: string;
  candidateCount: number;
  validCandidateCount: number;
  validationFailures: ValidationFailure[];
  repaired: boolean;
  repairSkippedDueToDeadline: boolean;
  telemetry: EngineRequestTelemetry;
  path: "v4";
}

export type MaxV4Result = MaxV4Success | MaxV4Failure;

function shuffleIndices(n: number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function runMaxV4(
  input: EngineInput,
  callModel: EngineCallModelFn,
  options?: { shuffle?: (n: number) => number[] }
): Promise<MaxV4Result> {
  const compilerModel = engineModel(input);
  // One model wrote every candidate, so it has no rival to favour when it ranks them
  const rankerModel = compilerModel;
  const hostAdapter = resolveHostAdapter(input.site);
  const contextBlocks = input.contextBlocks ?? [];
  const startTime = Date.now();
  const deadlineMs = input.deadlineMs ?? SHARED_REQUEST_DEADLINE_MS;
  const deadlineAt = startTime + deadlineMs;
  const steps: UsageRecord[] = [];
  const shuffleFn = options?.shuffle ?? shuffleIndices;

  const fail = (params: {
    status: number;
    code: string;
    message: string;
    model: string;
    candidateCount?: number;
    validCandidateCount?: number;
    failures?: ValidationFailure[];
    repaired?: boolean;
    repairSkipped?: boolean;
  }): MaxV4Failure => {
    const telemetry = summarizeUsage({
      requestId: input.requestId,
      mode: "max",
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
      candidateCount: params.candidateCount ?? 0,
      validCandidateCount: params.validCandidateCount ?? 0,
      validationFailures: params.failures ?? [],
      repaired: params.repaired ?? false,
      repairSkippedDueToDeadline: params.repairSkipped ?? false,
      telemetry,
      path: "v4",
    };
  };

  // 1. Protect
  const protectedPrompt = protectPrompt(input.prompt);

  // 2. Analyze (structured TaskSpec JSON)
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

  // 3. Deterministic Plan
  const plan = buildOptimizationPlan({
    taskSpec: analyze.taskSpec,
    tone: input.tone,
    style: input.style,
    contextBlocks,
    hostAdapter,
  });

  // 4. Generate 3 compiler candidates in parallel
  const candidateOutputs = await Promise.all(
    MAX_VARIANTS.map((variant, idx) =>
      runCompileStep({
        stepName: `compile_${idx + 1}_${variant}`,
        input,
        protectedPrompt,
        taskSpec: analyze.taskSpec,
        plan,
        contextBlocks,
        hostAdapter,
        deadlineAt,
        variant,
        temperature: idx === 0 ? 0.2 : idx === 1 ? 0.35 : 0.15,
        callModel,
      })
    )
  );

  for (const out of candidateOutputs) {
    steps.push(out.usage);
  }

  let validCandidates: Array<{
    clean: boolean;
    index: number;
    variant: CandidateStyleVariant;
    rawCompiled: string;
    restoredOutput: string;
    lengthChars: number;
  }> = [];

  const invalidWithOutput: Array<{
    index: number;
    rawCompiled: string;
    failures: ValidationFailure[];
  }> = [];

  const callErrors: Array<{ status: number; code: string; message: string }> = [];

  candidateOutputs.forEach((out, idx) => {
    if (!out.modelResult.ok) {
      callErrors.push({
        status: out.modelResult.status,
        code: out.modelResult.code,
        message: out.modelResult.message,
      });
      return;
    }

    const v = validateOutput({
      compiledOutput: out.rawCompiled,
      protectedPrompt,
      originalInput: input.prompt,
      contextBlocks,
      taskSpec: analyze.taskSpec,
      allowPersona: isPersonaAllowed(input.strategy),
    });

    if (isDeliverable(v)) {
      validCandidates.push({
        clean: v.ok,
        index: idx,
        variant: MAX_VARIANTS[idx],
        rawCompiled: out.rawCompiled,
        restoredOutput: v.restoredOutput,
        lengthChars: v.lengthChars,
      });
    } else {
      invalidWithOutput.push({
        index: idx,
        rawCompiled: out.rawCompiled,
        failures: v.failures,
      });
    }
  });

  // A wordy draft is only worth delivering when there is no clean one
  if (validCandidates.some((c) => c.clean)) {
    validCandidates = validCandidates.filter((c) => c.clean);
  }

  // 5. Handle zero valid candidates
  if (validCandidates.length === 0) {
    if (invalidWithOutput.length === 0) {
      // All 3 compile calls failed at transport/provider level — propagate 429 first if present
      const rateLimited = callErrors.find((e) => e.status === 429);
      const primary = rateLimited ?? callErrors[0];
      return fail({
        status: primary?.status ?? 502,
        code: primary?.code ?? "OPT_ALL_CANDIDATES_FAILED",
        message: primary?.message ?? "All optimization candidates failed.",
        model: compilerModel,
        candidateCount: candidateOutputs.length,
        validCandidateCount: 0,
      });
    }

    // Pick closest invalid candidate (fewest validation failures) for one repair call
    const bestInvalid = [...invalidWithOutput].sort(
      (a, b) => a.failures.length - b.failures.length
    )[0];

    if (remainingBudgetMs(deadlineAt) < MIN_REPAIR_BUDGET_MS) {
      const rules = bestInvalid.failures.map((f) => f.rule);
      return fail({
        status: 502,
        code: "OPT_VALIDATION_FAILED",
        message: `All candidates failed validation (${rules.join(", ")}); repair skipped due to time budget.`,
        model: compilerModel,
        candidateCount: candidateOutputs.length,
        validCandidateCount: 0,
        failures: bestInvalid.failures,
        repairSkipped: true,
      });
    }

    const repaired = await runRepairStep({
      input,
      protectedPrompt,
      taskSpec: analyze.taskSpec,
      plan,
      contextBlocks,
      hostAdapter,
      previousOutput: bestInvalid.rawCompiled,
      failures: bestInvalid.failures,
      deadlineAt,
      callModel,
    });
    steps.push(repaired.usage);

    if (!repaired.modelResult.ok) {
      return fail({
        status: repaired.modelResult.status,
        code: repaired.modelResult.code,
        message: repaired.modelResult.message,
        model: compilerModel,
        candidateCount: candidateOutputs.length,
        validCandidateCount: 0,
        failures: bestInvalid.failures,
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
      const rules = revalidated.failures.map((f) => f.rule);
      return fail({
        status: 502,
        code: "OPT_VALIDATION_FAILED",
        message: `All candidates failed validation after repair (${rules.join(", ")}).`,
        model: compilerModel,
        candidateCount: candidateOutputs.length,
        validCandidateCount: 0,
        failures: revalidated.failures,
        repaired: true,
      });
    }

    const telemetry = summarizeUsage({
      requestId: input.requestId,
      mode: "max",
      engine: "v4",
      steps,
      validationFailures: [],
    });
    telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);

    return {
      ok: true,
      rewritten: revalidated.restoredOutput,
      model: compilerModel,
      rankerModel: null,
      rankedBy: "single_valid",
      taskSpec: analyze.taskSpec,
      plan,
      candidateCount: candidateOutputs.length,
      validCandidateCount: 1,
      repaired: true,
      telemetry,
      path: "v4",
    };
  }

  // 6. Single valid candidate — skip ranker call to save latency & cost
  if (validCandidates.length === 1) {
    const telemetry = summarizeUsage({
      requestId: input.requestId,
      mode: "max",
      engine: "v4",
      steps,
      validationFailures: [],
    });
    telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);
    return {
      ok: true,
      rewritten: validCandidates[0].restoredOutput,
      model: compilerModel,
      rankerModel: null,
      rankedBy: "single_valid",
      taskSpec: analyze.taskSpec,
      plan,
      candidateCount: candidateOutputs.length,
      validCandidateCount: 1,
      repaired: false,
      telemetry,
      path: "v4",
    };
  }

  // 7. Two or three valid candidates — blind rank if time permits
  if (remainingBudgetMs(deadlineAt) < MIN_RANK_BUDGET_MS) {
    // Pick most concise valid candidate as deterministic fallback (never rewards bloat)
    const fallback = [...validCandidates].sort(
      (a, b) => a.lengthChars - b.lengthChars
    )[0];
    const telemetry = summarizeUsage({
      requestId: input.requestId,
      mode: "max",
      engine: "v4",
      steps,
      validationFailures: [],
    });
    telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);
    return {
      ok: true,
      rewritten: fallback.restoredOutput,
      model: compilerModel,
      rankerModel: null,
      rankedBy: "fallback_valid",
      taskSpec: analyze.taskSpec,
      plan,
      candidateCount: candidateOutputs.length,
      validCandidateCount: validCandidates.length,
      repaired: false,
      telemetry,
      path: "v4",
    };
  }

  // Shuffle order so ranker has no position bias
  const order = shuffleFn(validCandidates.length);
  const labeled = order.map((candIdx, pos) => ({
    label: CANDIDATE_LABELS[pos],
    candidate: validCandidates[candIdx],
  }));

  const rankMessages = buildRankMessages({
    protectedText: protectedPrompt.protectedText,
    taskSpec: analyze.taskSpec,
    contextBlocks,
    candidates: labeled.map((l) => ({
      label: l.label,
      prompt: l.candidate.rawCompiled,
    })),
  });

  const rankStart = Date.now();
  const rankRes = await callModel(
    {
      model: rankerModel,
      messages: [
        { role: "system", content: rankMessages.system },
        { role: "user", content: rankMessages.user },
      ],
      temperature: 0.0,
      max_tokens: 512,
      response_format: rankFormat(labeled.map((l) => l.label)),
    },
    `${input.requestId}-rank`,
    { maxRetries: 0, timeoutMs: clampCallTimeoutMs(MAX_RANK_TIMEOUT_MS, deadlineAt) }
  );
  const rankLatency =
    rankRes.ok && typeof rankRes.latencyMs === "number"
      ? rankRes.latencyMs
      : Date.now() - rankStart;

  steps.push(
    createUsageRecord({
      step: "rank",
      model: rankRes.model,
      inputTokens: rankRes.ok ? rankRes.usage?.inputTokens ?? 0 : 0,
      outputTokens: rankRes.ok ? rankRes.usage?.outputTokens ?? 0 : 0,
      latencyMs: rankLatency,
    })
  );

  let chosen = [...validCandidates].sort((a, b) => a.lengthChars - b.lengthChars)[0];
  let rankedBy: MaxRankedBy = "fallback_valid";
  let usedRankerModel: string | null = null;

  if (rankRes.ok) {
    const parsedJson = parseJsonObject(rankRes.content);
    if (parsedJson.ok) {
      const parsedRank = RankResponseSchema.safeParse(parsedJson.value);
      if (parsedRank.success) {
        const hit = labeled.find(
          (l) => l.label.toUpperCase() === parsedRank.data.winnerLabel.trim().toUpperCase()
        );
        if (hit) {
          chosen = hit.candidate;
          rankedBy = "ranker";
          usedRankerModel = rankerModel;
        }
      }
    }
  }

  const telemetry = summarizeUsage({
    requestId: input.requestId,
    mode: "max",
    engine: "v4",
    steps,
    validationFailures: [],
  });
  telemetry.totalLatencyMs = Math.max(telemetry.totalLatencyMs, Date.now() - startTime);

  return {
    ok: true,
    rewritten: chosen.restoredOutput,
    model: compilerModel,
    rankerModel: usedRankerModel,
    rankedBy,
    taskSpec: analyze.taskSpec,
    plan,
    candidateCount: candidateOutputs.length,
    validCandidateCount: validCandidates.length,
    repaired: false,
    telemetry,
    path: "v4",
  };
}
