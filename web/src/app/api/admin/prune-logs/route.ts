/**
 * PromptPro — History Clean-up Endpoint
 * POST /api/admin/prune-logs
 * GET  /api/admin/prune-logs (for Vercel Cron invocation)
 *
 * Security & Compliance:
 *   1. Protected by CRON_SECRET header OR Clerk Admin RBAC
 *   2. Calls PostgreSQL cleanup_old_optimization_logs(): 180 days, 365 on Ultra and for 30 days after it
 *   3. Deletes nothing when that call fails
 *   4. Zero user data leakage
 */

import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { HISTORY_KEPT_DAYS } from "@/lib/plans";
import { getRole } from "@/lib/roles";
import { getCorsHeaders, handleOptions } from "@/lib/cors";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

/** Compared by their hashes, so that neither the time nor the length tells anything about the secret */
const same = (a: string, b: string) => crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());

async function authorizeRequest(request: NextRequest): Promise<{ authorized: boolean; reason?: string }> {
  // 1. Check CRON_SECRET (Vercel Cron / Automated Jobs)
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") || "";
  if (cronSecret && same(authHeader.trim(), `Bearer ${cronSecret}`)) {
    return { authorized: true };
  }

  // 2. Check Clerk Admin RBAC
  try {
    const { userId } = await auth();
    if (userId) {
      const client = await clerkClient();
      const adminUser = await client.users.getUser(userId);
      if (getRole(adminUser) === "admin") {
        return { authorized: true };
      }
    }
  } catch (_e) {
    // Auth failed
  }

  return { authorized: false, reason: "Admin role or valid CRON_SECRET required." };
}

async function handlePrune(request: NextRequest) {
  const corsHeaders = getCorsHeaders(request);
  const authCheck = await authorizeRequest(request);

  if (!authCheck.authorized) {
    return NextResponse.json(
      { error: "forbidden", message: authCheck.reason, code: "FORBIDDEN" },
      { status: 403, headers: corsHeaders }
    );
  }

  const supabase = getAdminClient();
  const { data: prunedCount, error } = await supabase.rpc("cleanup_old_optimization_logs", {
    days_threshold: HISTORY_KEPT_DAYS,
  });

  // No fallback that deletes by date: only the database function knows whose upgrades stay longer
  if (error || typeof prunedCount !== "number") {
    console.error("[prune-logs] Clean-up failed:", error);
    return NextResponse.json(
      { error: "db_error", message: "Failed to prune optimization logs", code: "DB_ERROR" },
      { status: 500, headers: corsHeaders }
    );
  }

  console.log(`[prune-logs] Deleted ${prunedCount} upgrades`);

  return NextResponse.json(
    {
      success: true,
      prunedCount,
      retentionDays: HISTORY_KEPT_DAYS,
      executedAt: new Date().toISOString(),
    },
    { status: 200, headers: corsHeaders }
  );
}

export async function POST(request: NextRequest) {
  return handlePrune(request);
}

export async function GET(request: NextRequest) {
  return handlePrune(request);
}
