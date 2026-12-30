import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { resolveAuthUserId } from "@/lib/auth-resolver";
import { rateLimit, buildRateLimitResponse } from "@/lib/ratelimit";
import { resolveRequestId, logPrefix } from "@/lib/request-id";
import { getCorsHeaders } from "@/lib/cors";
import type { ZodType } from "zod";

function failure(body: object, init: ResponseInit) {
  return { response: NextResponse.json(body, init) };
}

export async function prepareUpgrade<T>(
  request: NextRequest,
  route: string,
  schema: ZodType<T>,
) {
  const startedAt = Date.now();
  const corsHeaders = getCorsHeaders(request);
  const requestId = resolveRequestId(request);
  const lp = (msg: string) => logPrefix(requestId, route) + " " + msg;

  // Attach request ID to all responses
  corsHeaders["x-request-id"] = requestId;

  // ── 1. Authentication ─────────────────────────────────────
  const userId = await resolveAuthUserId(request);
  if (!userId) {
    return failure(
      {
        error: "unauthorized",
        message: "Sign in required to optimize prompts.",
        code: "AUTH_REQUIRED",
      },
      { status: 401, headers: corsHeaders },
    );
  }

  // ── 2. Rate Limiting ──────────────────────────────────────
  const rateLimitResult = await rateLimit("optimize", userId);
  if (!rateLimitResult.success) {
    return {
      response: buildRateLimitResponse(rateLimitResult, corsHeaders),
    } as const;
  }

  // ── 3. Input Validation via Zod ───────────────────────────
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return failure(
      {
        error: "invalid_json",
        detail: "Request body must be valid JSON",
        code: "INVALID_JSON",
      },
      { status: 400, headers: corsHeaders },
    );
  }

  const parseResult = schema.safeParse(rawBody);
  if (!parseResult.success) {
    return failure(
      {
        error: "invalid_request",
        detail: parseResult.error.issues[0]?.message || "Validation failed",
        code: "VALIDATION_FAILED",
      },
      { status: 400, headers: corsHeaders },
    );
  }

  if (!process.env.OPENROUTER_API_KEY) {
    console.error(
      lp(
        "OPENROUTER_API_KEY is not configured — aborting before credit deduction.",
      ),
    );
    return failure(
      {
        error: "provider_not_configured",
        message: "AI optimization service is temporarily unavailable.",
        code: "PROVIDER_NOT_CONFIGURED",
        requestId,
      },
      { status: 503, headers: corsHeaders },
    );
  }

  // ── 5. Plan check, credit reservation, model call, settle or refund ──
  return {
    startedAt,
    corsHeaders,
    requestId,
    lp,
    userId,
    parsed: parseResult.data,
  };
}
