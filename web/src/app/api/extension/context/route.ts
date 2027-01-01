/**
 * PromptPro — /api/extension/context — projects and context blocks for the extension.
 * Sign-in, CORS and rate limit are the same as /api/extension/sync, which older
 * extension versions still use.
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { resolveAuthUserId } from "@/lib/auth-resolver";
import { getAdminClient } from "@/lib/supabase/admin";
import { rateLimit, buildRateLimitResponse } from "@/lib/ratelimit";
import { contextActionSchema } from "@/lib/validations/api";
import { changeContext, readContext, readContextPage } from "@/lib/context-store";
import { pageStart } from "@/lib/pages";
import { getCorsHeaders, handleOptions } from "@/lib/cors";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

/** The signed-in user's id, or the response that ends the request. */
async function authorize(request: NextRequest, headers: Record<string, string>, isLaterPage = false): Promise<string | Response> {
  const userId = await resolveAuthUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "unauthorized", code: "AUTH_REQUIRED" }, { status: 401, headers });
  }
  const limit = await rateLimit(isLaterPage ? "syncPage" : "sync", userId);
  return limit.success ? userId : buildRateLimitResponse(limit, headers);
}

function unavailable(headers: Record<string, string>, label: string, error: unknown) {
  console.error(label, error);
  return NextResponse.json(
    { error: "context_unavailable", message: "Projects are unavailable right now.", code: "CONTEXT_UNAVAILABLE" },
    { status: 503, headers }
  );
}

export async function GET(request: NextRequest) {
  const headers = getCorsHeaders(request);
  try {
    const after = pageStart(request.url);
    const userId = await authorize(request, headers, !!after);
    if (typeof userId !== "string") return userId;
    if (after === undefined) return NextResponse.json({ error: "invalid_request", code: "VALIDATION_FAILED" }, { status: 400, headers });
    const data = after === null ? await readContext(getAdminClient(), userId) : await readContextPage(getAdminClient(), userId, after);
    return NextResponse.json(data, { headers });
  } catch (error: unknown) {
    return unavailable(headers, "[Context GET Error]", error);
  }
}

export async function POST(request: NextRequest) {
  const headers = getCorsHeaders(request);
  try {
    const userId = await authorize(request, headers);
    if (typeof userId !== "string") return userId;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "invalid_json", detail: "Request body must be valid JSON", code: "INVALID_JSON" },
        { status: 400, headers }
      );
    }

    const parsed = contextActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "invalid_request", detail: parsed.error.issues[0]?.message || "Validation failed", code: "VALIDATION_FAILED" },
        { status: 400, headers }
      );
    }

    const result = await changeContext(getAdminClient(), userId, parsed.data);
    if (!result.ok) return NextResponse.json({ error: "conflict", code: result.code }, { status: 409, headers });
    return NextResponse.json({ success: true }, { headers });
  } catch (error: unknown) {
    return unavailable(headers, "[Context POST Error]", error);
  }
}
