/**
 * PromptPro — /api/upgrade — Authenticated & Metered Compatibility Route
 *
 * Security Hardening:
 *   1. Required Clerk authentication (No longer public / bypassable)
 *   2. Serverless rate limiting (20 requests / 60s per user)
 *   3. Zod input schema validation & bounds checking
 *   4. Server-verified RBAC check
 *   5. Mode/tier entitlement check
 *   6. Durable credit reservation: charged once per request ID, always settled or refunded
 *   7. Injection-resistant prompt formatting
 *   8. Masked error responses (no leaking upstream or internal stack details)
 *   9. Scoped CORS headers
 *  10. End-to-end request ID trace correlation (x-request-id)
 *  11. Resilient OpenRouter calls with retry, a fallback model and one shared deadline
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { resolveAuthUserId } from "@/lib/auth-resolver";
import { type OptimizationMode } from "@/lib/plans";
import { runMeteredUpgrade, type ModelOutcome } from "@/lib/metered-upgrade";
import { modelCaller, readUpgradeStatus, upgradeDeps, upgradeResponse } from "@/lib/upgrade-deps";
import { rateLimit, buildRateLimitResponse } from "@/lib/ratelimit";
import { upgradeSchema } from "@/lib/validations/api";
import { getCorsHeaders, handleOptions } from "@/lib/cors";
import { isRequestId, resolveRequestId, logPrefix } from "@/lib/request-id";
import { estimateTokens, type ModelSlot } from "@/lib/models";
import { runUpgradeModel } from "@/lib/run-upgrade";
import { isEngineV4Enabled } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 30;


function mapStrategyToMode(strategy?: string, requestedMode?: OptimizationMode): OptimizationMode {
  if (requestedMode && ["quick", "advanced", "max"].includes(requestedMode)) {
    return requestedMode;
  }
  if (strategy === "max") return "max";
  if (strategy === "cot" || strategy === "role" || strategy === "elaborate") return "advanced";
  return "quick";
}

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

/**
 * GET /api/upgrade?requestId=… — what became of a request whose answer the client lost.
 * Reads only, so asking again and again costs nothing.
 */
export async function GET(request: NextRequest) {
  const corsHeaders = getCorsHeaders(request);
  const userId = await resolveAuthUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "unauthorized", code: "AUTH_REQUIRED" },
      { status: 401, headers: corsHeaders }
    );
  }
  const rateLimitResult = await rateLimit("sync", userId);
  if (!rateLimitResult.success) return buildRateLimitResponse(rateLimitResult, corsHeaders);

  const requestId = new URL(request.url).searchParams.get("requestId");
  if (!isRequestId(requestId)) {
    return NextResponse.json(
      { error: "invalid_request", detail: "requestId is missing or not valid", code: "VALIDATION_FAILED" },
      { status: 400, headers: corsHeaders }
    );
  }
  try {
    return NextResponse.json(await readUpgradeStatus(userId, requestId), { headers: corsHeaders });
  } catch (error: unknown) {
    console.error(logPrefix(requestId, "/api/upgrade GET"), error);
    return NextResponse.json(
      { error: "status_failed", message: "Could not look up this upgrade.", code: "DB_ERROR" },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const corsHeaders = getCorsHeaders(request);
  const requestId = resolveRequestId(request);
  const lp = (msg: string) => logPrefix(requestId, "/api/upgrade") + " " + msg;

  // Attach request ID to all responses
  corsHeaders["x-request-id"] = requestId;

  // ── 1. Authentication ─────────────────────────────────────
  const userId = await resolveAuthUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "unauthorized", message: "Sign in required to optimize prompts.", code: "AUTH_REQUIRED" },
      { status: 401, headers: corsHeaders }
    );
  }

  // ── 2. Rate Limiting ──────────────────────────────────────
  const rateLimitResult = await rateLimit("optimize", userId);
  if (!rateLimitResult.success) {
    return buildRateLimitResponse(rateLimitResult, corsHeaders);
  }

  // ── 3. Input Validation via Zod ───────────────────────────
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", detail: "Request body must be valid JSON", code: "INVALID_JSON" },
      { status: 400, headers: corsHeaders }
    );
  }

  const parseResult = upgradeSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return NextResponse.json(
      {
        error: "invalid_request",
        detail: parseResult.error.issues[0]?.message || "Validation failed",
        code: "VALIDATION_FAILED",
      },
      { status: 400, headers: corsHeaders }
    );
  }

  const parsed = parseResult.data;
  const { text, contextBlocks } = parsed;
  const mode = mapStrategyToMode(parsed.strategy, parsed.mode);

  // ── 4. Fail closed before spending credits if AI provider is unconfigured ──
  if (!process.env.OPENROUTER_API_KEY) {
    console.error(lp("OPENROUTER_API_KEY is not configured — aborting before credit deduction."));
    return NextResponse.json(
      {
        error: "provider_not_configured",
        message: "AI optimization service is temporarily unavailable.",
        code: "PROVIDER_NOT_CONFIGURED",
        requestId,
      },
      { status: 503, headers: corsHeaders }
    );
  }

  // ── 5. Plan check, credit reservation, model call, settle or refund ──
  const inputTokens = estimateTokens(
    text,
    ...(contextBlocks ?? []).flatMap((b) => [b.title, b.content])
  );
  const reply = await runMeteredUpgrade(
    { userId, requestId, input: parsed, inputTokens, mode, startedAt },
    { ...upgradeDeps(userId, lp), runModel }
  );
  return upgradeResponse(reply, corsHeaders);

  async function runModel(deadlineAt: number, slot: ModelSlot): Promise<ModelOutcome> {
    return runUpgradeModel({
      request: parsed,
      mode,
      slot,
      requestId,
      deadlineAt,
      useV4: isEngineV4Enabled(),
      callModel: modelCaller(deadlineAt, slot),
    });
  }
}
