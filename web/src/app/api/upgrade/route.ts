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

import { prepareUpgrade } from "@/lib/upgrade-request";
import type { NextRequest } from "next/server";
import { after, NextResponse } from "next/server";
import { resolveAuthUserId } from "@/lib/auth-resolver";
import { modeFor } from "@/lib/dashboard/costs";
import { runMeteredUpgrade, type ModelOutcome } from "@/lib/metered-upgrade";
import { modelCaller, readUpgradeStatus, upgradeDeps, upgradeResponse } from "@/lib/upgrade-deps";
import { rateLimit, buildRateLimitResponse } from "@/lib/ratelimit";
import { upgradeSchema } from "@/lib/validations/api";
import { getCorsHeaders, handleOptions } from "@/lib/cors";
import { logPrefix, isRequestId } from "@/lib/request-id";
import { estimateTokens, type ModelSlot } from "@/lib/models";
import { runUpgradeModel } from "@/lib/run-upgrade";
import { isEngineV4Enabled } from "@/lib/engine";
import { flushPosthog, posthogServer } from "@/lib/posthog-server";
import { upgradeEvent } from "@/lib/upgrade-event";

export const dynamic = "force-dynamic";
export const maxDuration = 30;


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
  const ready = await prepareUpgrade(request,"/api/upgrade",upgradeSchema);
  if (ready.response) return ready.response;
  const {startedAt,corsHeaders,requestId,lp,userId,parsed} = ready;
  const { text, contextBlocks } = parsed;
  const mode = modeFor(parsed.strategy, parsed.mode);

  const inputTokens = estimateTokens(
    text,
    ...(contextBlocks ?? []).flatMap((b) => [b.title, b.content])
  );
  const reply = await runMeteredUpgrade(
    { userId, requestId, input: parsed, inputTokens, mode, startedAt },
    { ...upgradeDeps(userId, lp), runModel }
  );

  // The extension signs in with a token and reports its own upgrades
  const event = request.headers.has("authorization") ? null : upgradeEvent({ userId, requestId, mode, strategy: parsed.strategy }, reply);
  if (event) {
    after(async () => {
      posthogServer.capture(event);
      await flushPosthog();
    });
  }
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
