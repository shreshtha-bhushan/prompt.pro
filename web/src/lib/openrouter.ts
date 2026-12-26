/**
 * PromptPro — Resilient OpenRouter Client
 *
 * Wraps OpenRouter API calls with:
 *   1. Exponential backoff retry for transient errors (5xx, timeouts), never on 429
 *   2. Per-request AbortController timeout (configurable, default 20s)
 *   3. Request ID forwarding for end-to-end trace correlation
 *   4. Sanitized error classification (never leaks upstream details)
 *   5. Structured error types for caller-side handling
 *
 * Callers choose the model. A second model is tried only when the caller passes
 * `fallbackModel`, so evals never measure a different model than they asked for.
 */

import {
  capMaxTokens,
  getReasoningSettings,
  shouldDisableReasoning,
  supportsStrictJson,
} from "./models.ts";

export interface JsonFormat {
  type: "json_schema";
  json_schema: { name: string; strict: true; schema: Record<string, unknown> };
}

export function jsonFormat(name: string, schema: Record<string, unknown>): JsonFormat {
  return { type: "json_schema", json_schema: { name, strict: true, schema } };
}

export interface OpenRouterRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  max_tokens?: number;
  reasoning?: { enabled: boolean } | { effort: "none" | "minimal" | "low" | "medium" | "high" };
  /** Sent only to models known to support it; the others follow the prompt's instructions */
  response_format?: JsonFormat;
}

export interface OpenRouterUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  reasoningTokens?: number;
}

export interface OpenRouterSuccess {
  ok: true;
  content: string;
  model: string;
  requestId: string;
  finishReason?: string;
  usage?: OpenRouterUsage;
  latencyMs?: number;
}

export interface OpenRouterError {
  ok: false;
  status: number;
  code: string;
  message: string;
  model: string;
  requestId: string;
  /** Seconds the provider asked us to wait, when it said */
  retryAfterSeconds?: number;
}

export type OpenRouterResult = OpenRouterSuccess | OpenRouterError;

interface RetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  timeoutMs: number;
  /** Absolute time (ms) by which this call must be finished, retries included */
  deadlineAt?: number;
  /** Tried once if `payload.model` is rate-limited or unavailable */
  fallbackModel?: string | null;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 2,       // Total attempts = 3 (1 initial + 2 retries)
  baseDelayMs: 500,    // 500ms → 1000ms → 2000ms
  maxDelayMs: 4000,
  timeoutMs: 20000,    // 20s per-attempt timeout
};

/** HTTP status codes that are safe to retry (429 intentionally excluded) */
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);

/** Failures of one model's provider that a different provider may not share */
const FALLBACK_CODES = new Set(["PROVIDER_RATE_LIMITED", "PROVIDER_UNAVAILABLE"]);
/** Not worth starting a call with less time than this */
const MIN_FALLBACK_MS = 4_000;
const MIN_ATTEMPT_MS = 500;
/** Longest wait for our own OpenRouter in-flight budget to free up */
const MAX_BUDGET_WAIT_MS = 3_000;

function timeLeft(rc: Pick<RetryConfig, "deadlineAt">): number {
  return rc.deadlineAt === undefined ? Infinity : rc.deadlineAt - Date.now();
}

/**
 * Call OpenRouter with automatic retry on transient failures, then one fallback
 * model if the caller allows it and there is time.
 *
 * @param payload    - The chat completion request body
 * @param requestId  - Trace correlation ID (forwarded to OpenRouter)
 * @param config     - Optional retry configuration overrides
 */
export async function callOpenRouter(
  payload: OpenRouterRequest,
  requestId: string,
  config: Partial<RetryConfig> = {}
): Promise<OpenRouterResult> {
  let result = await callModel(payload, requestId, config);

  if (!result.ok && result.code === "PROVIDER_BUDGET_BUSY" && config.deadlineAt !== undefined) {
    const wait = (result.retryAfterSeconds ?? Infinity) * 1000;
    if (wait <= MAX_BUDGET_WAIT_MS && timeLeft(config) - wait >= MIN_FALLBACK_MS) {
      await sleep(wait);
      result = await callModel(payload, requestId, { ...config, maxRetries: 0 });
    }
  }

  const { fallbackModel } = config;
  if (
    result.ok ||
    !fallbackModel ||
    fallbackModel === payload.model ||
    !FALLBACK_CODES.has(result.code) ||
    timeLeft(config) < MIN_FALLBACK_MS
  ) {
    return result;
  }

  console.warn(
    `[openrouter] [${requestId}] ${payload.model} failed (${result.code}), trying ${fallbackModel}`
  );
  // The thinking level was chosen for the first model; the second may not accept it
  const second = await callModel(
    { ...payload, model: fallbackModel, reasoning: undefined },
    requestId,
    { ...config, maxRetries: 0 }
  );
  return second.ok ? second : result;
}

async function callModel(
  payload: OpenRouterRequest,
  requestId: string,
  config: Partial<RetryConfig>
): Promise<OpenRouterResult> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      status: 500,
      code: "PROVIDER_NOT_CONFIGURED",
      message: "AI provider is not configured.",
      model: payload.model,
      requestId,
    };
  }

  const rc: RetryConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  const reasoningSettings =
    payload.reasoning === undefined ? getReasoningSettings(payload.model) : null;
  let lastError: OpenRouterError | null = null;

  for (let attempt = 0; attempt <= rc.maxRetries; attempt++) {
    // Exponential backoff delay (skip on first attempt)
    if (attempt > 0) {
      const delay = Math.min(rc.baseDelayMs * Math.pow(2, attempt - 1), rc.maxDelayMs);
      // Add ±25% jitter to prevent thundering herd
      const jitter = delay * (0.75 + Math.random() * 0.5);
      const wait = Math.max(Math.round(jitter), (lastError?.retryAfterSeconds ?? 0) * 1000);
      if (lastError && timeLeft(rc) - wait < MIN_ATTEMPT_MS) return lastError;
      await sleep(wait);
    }

    const attemptMs = Math.min(rc.timeoutMs, timeLeft(rc));
    if (attemptMs < MIN_ATTEMPT_MS) {
      return (
        lastError ?? {
          ok: false,
          status: 504,
          code: "OPT_TIMEOUT",
          message: "There was not enough time left to call the AI provider.",
          model: payload.model,
          requestId,
        }
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), attemptMs);
    const attemptStart = Date.now();

    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
          "HTTP-Referer": "https://github.com/shreshtha-bhushan/prompt.pro",
          "X-Title": "PromptPro API",
          "X-Request-Id": requestId,
        },
        body: JSON.stringify({
          model: payload.model,
          messages: payload.messages,
          temperature: payload.temperature ?? 0.3,
          max_tokens: capMaxTokens(payload.max_tokens) + (reasoningSettings?.extraTokens ?? 0),
          ...(payload.response_format && supportsStrictJson(payload.model)
            ? { response_format: payload.response_format }
            : {}),
          ...(payload.reasoning !== undefined
            ? { reasoning: payload.reasoning }
            : reasoningSettings
              ? { reasoning: { effort: reasoningSettings.effort } }
              : shouldDisableReasoning(payload.model)
                ? { reasoning: { enabled: false } }
                : {}),
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        const rawMsg = errJson?.error?.message || errJson?.error?.metadata?.raw || "";
        const status = response.status;

        lastError = classifyError(status, rawMsg, payload.model, requestId, {
          retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
          limitSource: errJson?.error?.metadata?.limit_source,
        });

        // Only retry on transient errors
        if (RETRYABLE_STATUSES.has(status) && attempt < rc.maxRetries) {
          console.warn(
            `[openrouter] [${requestId}] Attempt ${attempt + 1}/${rc.maxRetries + 1} failed (HTTP ${status}), retrying...`
          );
          continue;
        }

        return lastError;
      }

      // Parse successful response
      const data = await response.json();
      const choice = data.choices?.[0];
      const finishReason: string | undefined =
        typeof choice?.finish_reason === "string"
          ? choice.finish_reason
          : undefined;
      const content = choice?.message?.content;

      // Never return or charge for truncated output (do not retry same cap)
      if (finishReason === "length") {
        return {
          ok: false,
          status: 502,
          code: "OPT_TRUNCATED",
          message: "AI provider output was cut off before completion.",
          model: payload.model,
          requestId,
        };
      }

      if (!content || typeof content !== "string" || content.trim().length === 0) {
        lastError = {
          ok: false,
          status: 502,
          code: "OPT_EMPTY_RESPONSE",
          message: "AI provider returned an empty completion.",
          model: payload.model,
          requestId,
        };

        // Empty response is retriable (model might be warming up)
        if (attempt < rc.maxRetries) {
          console.warn(
            `[openrouter] [${requestId}] Attempt ${attempt + 1}/${rc.maxRetries + 1} returned empty, retrying...`
          );
          continue;
        }

        return lastError;
      }

      // Success — clean up code fences if present
      let cleaned = content.trim();
      if (cleaned.startsWith("```") && cleaned.endsWith("```")) {
        cleaned = cleaned.replace(/^```[a-zA-Z]*\n/, "").replace(/\n```$/, "").trim();
      }
      // Strip conversational preamble
      cleaned = cleaned
        .replace(/^(here is|here's|sure,?\s*here is|sure,?\s*here's)\s+the\s+(enhanced|rewritten|optimized|upgraded)?\s*prompt:?\n*/i, "")
        .trim();

      const rawUsage = data.usage;
      const usage: OpenRouterUsage | undefined =
        rawUsage && typeof rawUsage === "object"
          ? {
              inputTokens: Number(rawUsage.prompt_tokens ?? 0),
              outputTokens: Number(rawUsage.completion_tokens ?? 0),
              totalTokens: Number(rawUsage.total_tokens ?? 0),
              ...(typeof rawUsage.completion_tokens_details?.reasoning_tokens === "number"
                ? { reasoningTokens: rawUsage.completion_tokens_details.reasoning_tokens }
                : {}),
            }
          : undefined;

      return {
        ok: true,
        content: cleaned,
        model: payload.model,
        requestId,
        finishReason,
        usage,
        latencyMs: Date.now() - attemptStart,
      };
    } catch (err: unknown) {
      const isTimeout = (err as Error)?.name === "AbortError";

      lastError = {
        ok: false,
        status: isTimeout ? 504 : 502,
        code: isTimeout ? "OPT_TIMEOUT" : "OPT_NETWORK_ERROR",
        message: isTimeout
          ? `AI provider request timed out (${Math.round(attemptMs / 1000)}s).`
          : "Failed to connect to AI provider.",
        model: payload.model,
        requestId,
      };

      // Network errors and timeouts are retriable
      if (attempt < rc.maxRetries) {
        console.warn(
          `[openrouter] [${requestId}] Attempt ${attempt + 1}/${rc.maxRetries + 1} ${isTimeout ? "timed out" : "network error"}, retrying...`
        );
        continue;
      }

      return lastError;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // Should never reach here, but satisfy TypeScript
  return lastError!;
}

/**
 * Classify an OpenRouter HTTP error into a user-safe error response.
 * Never leaks raw upstream error details.
 */
function classifyError(
  status: number,
  rawMsg: string,
  model: string,
  requestId: string,
  hints: { retryAfterSeconds?: number; limitSource?: unknown } = {}
): OpenRouterError {
  let message: string;
  let code: string;

  if (status === 429) {
    message = rawMsg.includes("rate-limited")
      ? `${model} is temporarily rate-limited upstream. Please retry in a few moments.`
      : "Optimization request was rate-limited by the AI provider. Please retry shortly.";
    code = "PROVIDER_RATE_LIMITED";
  } else if (status === 401 || status === 403) {
    message = "AI provider authentication failed. Please verify API configuration.";
    code = "PROVIDER_AUTH_FAILED";
  } else if (status === 402 && hints.limitSource === "openrouter_in_flight_budget") {
    // Too many requests running for our balance. It clears by itself, so it is a
    // "busy", unlike an empty balance.
    message = "The AI service is very busy right now. Please retry in a few seconds.";
    code = "PROVIDER_BUDGET_BUSY";
    status = 429;
  } else if (status === 402) {
    // Someone has to add credits at openrouter.ai: every upgrade fails until then
    console.error(`[openrouter] [${requestId}] ALERT: OpenRouter balance or key limit exhausted`);
    message = "The AI service is temporarily unavailable. Please try again later.";
    code = "PROVIDER_CREDIT_LIMIT";
  } else if (status >= 500) {
    message = "AI provider service is temporarily unavailable. Please retry in a moment.";
    code = "PROVIDER_UNAVAILABLE";
  } else {
    message = `AI provider error (HTTP ${status}).`;
    code = "OPT_PROVIDER_ERROR";
  }

  return {
    ok: false,
    status,
    code,
    message,
    model,
    requestId,
    ...(hints.retryAfterSeconds !== undefined
      ? { retryAfterSeconds: hints.retryAfterSeconds }
      : {}),
  };
}

function parseRetryAfter(value: string | null): number | undefined {
  const seconds = Number(value);
  return value && Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
