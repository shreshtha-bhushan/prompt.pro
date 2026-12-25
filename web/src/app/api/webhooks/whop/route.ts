/**
 * PromptPro — Whop Webhook Handler
 * POST /api/webhooks/whop
 *
 * Security & Hardening:
 *   1. HMAC-SHA256 signature verification with constant-time comparison (timing-safe)
 *   2. Strict execution order: signature validated BEFORE any database access
 *   3. Idempotency: only fully applied events are skipped, so failed ones can be retried
 *   4. Safe payload extraction with defensive type checks
 *   5. Rate limiting protection for webhook endpoint
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { posthogServer, shutdownPosthog } from "@/lib/posthog-server";
import { rateLimit } from "@/lib/ratelimit";
import { ensureProfile } from "@/lib/entitlement";
import {
  candidatePlanIds,
  classifyWhopEvent,
  verifyWhopSignature,
  webhookEventId,
} from "@/lib/whop-webhook";

export const dynamic = "force-dynamic";

function buildPlanMap(): Record<
  string,
  { tier: "plus" | "max"; period: "monthly" | "annual" }
> {
  const map: Record<
    string,
    { tier: "plus" | "max"; period: "monthly" | "annual" }
  > = {};

  if (process.env.WHOP_PLUS_PLAN_ID_MONTHLY) {
    map[process.env.WHOP_PLUS_PLAN_ID_MONTHLY] = { tier: "plus", period: "monthly" };
  }
  if (process.env.WHOP_PLUS_PLAN_ID_ANNUAL) {
    map[process.env.WHOP_PLUS_PLAN_ID_ANNUAL] = { tier: "plus", period: "annual" };
  }
  if (process.env.WHOP_MAX_PLAN_ID_MONTHLY) {
    map[process.env.WHOP_MAX_PLAN_ID_MONTHLY] = { tier: "max", period: "monthly" };
  }
  if (process.env.WHOP_MAX_PLAN_ID_ANNUAL) {
    map[process.env.WHOP_MAX_PLAN_ID_ANNUAL] = { tier: "max", period: "annual" };
  }

  if (process.env.WHOP_PLUS_PRODUCT_ID) {
    map[process.env.WHOP_PLUS_PRODUCT_ID] = { tier: "plus", period: "monthly" };
  }
  if (process.env.WHOP_MAX_PRODUCT_ID) {
    map[process.env.WHOP_MAX_PRODUCT_ID] = { tier: "max", period: "monthly" };
  }

  return map;
}

const MONTHLY_CREDITS = { plus: 500, max: 2000 } as const;

/** Supabase returns errors instead of throwing; turn them into a retryable failure. */
function assertOk(step: string, result: { error: unknown }) {
  if (result.error) {
    console.error(`[Whop Webhook] ${step} failed:`, result.error);
    throw new Error(step);
  }
}

export async function POST(request: NextRequest) {
  // ── 1. Rate Limiting for Webhooks ─────────────────────────
  const clientIp = request.headers.get("x-forwarded-for") || "whop-webhook";
  const rateLimitResult = await rateLimit("webhook", clientIp);
  if (!rateLimitResult.success) {
    return new Response("Too many requests", { status: 429 });
  }

  const bodyText = await request.text();

  // ── 2. Signature Verification (Strictly BEFORE DB lookup) ──
  const valid = verifyWhopSignature(
    bodyText,
    request.headers,
    process.env.WHOP_WEBHOOK_SECRET
  );
  if (!valid) {
    console.error("[Whop Webhook] Invalid webhook signature detected");
    return new Response("Invalid webhook signature", { status: 401 });
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(bodyText);
  } catch {
    return new Response("Invalid JSON payload", { status: 400 });
  }

  const data = (event.data ?? {}) as Record<string, unknown>;
  const eventType = String(event.type ?? "unknown");
  const eventId = webhookEventId(request.headers, bodyText);

  // ── 3. Idempotency Verification ───────────────────────────
  const supabase = getAdminClient();
  const { data: existing } = await supabase
    .from("whop_webhook_events")
    .select("id, processed_at")
    .eq("event_id", eventId)
    .maybeSingle();

  if (existing?.processed_at) {
    // Already processed — return 200 OK without re-running mutations
    return new Response("OK", { status: 200 });
  }

  // Log raw event (a retry of a failed attempt already has its row)
  if (!existing) {
    const { error: insertErr } = await supabase
      .from("whop_webhook_events")
      .insert({ event_id: eventId, event_type: eventType, payload: event });
    if (insertErr) {
      console.error("[Whop Webhook] Failed to log raw webhook event:", insertErr);
      return new Response("Temporary failure", { status: 500 });
    }
  }

  // ── 4. Payload Extraction ─────────────────────────────────
  const metaObj = (data.metadata as Record<string, unknown> | undefined) ?? {};
  const clerkUserId = (metaObj.clerk_user_id ?? "") as string;

  const userObj = data.user as Record<string, unknown> | undefined;
  const whopUserId = ((userObj?.id ?? data.user_id ?? data.whop_user_id) ?? "") as string;

  const membershipId = (data.id ?? "") as string;

  const planMap = buildPlanMap();

  // ── 5. Event Processing ───────────────────────────────────
  // Any database failure returns 500 so Whop retries. Answering 200 would lose
  // the upgrade of someone who has already paid.
  try {
  if (clerkUserId) {
    const kind = classifyWhopEvent(eventType);
    const isPaymentFailedEvent = kind === "payment_failed";

    if (kind === "activate") {
      const mapping = candidatePlanIds(data).map((id) => planMap[id]).find(Boolean);
      if (!mapping) {
        console.error("[Whop Webhook] Paid event has no matching plan or product ID in env");
        throw new Error("unmapped plan");
      } else {
        await ensureProfile(clerkUserId);
        const resetAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const newCredits = MONTHLY_CREDITS[mapping.tier];

        const { data: prevProfile } = await supabase
          .from("profiles")
          .select("plan_tier")
          .eq("clerk_id", clerkUserId)
          .maybeSingle();

        const upgraded = await supabase
          .from("profiles")
          .update({
            plan_tier: mapping.tier,
            plan_status: "active",
            billing_period: mapping.period,
            whop_membership_id: membershipId,
            ...(whopUserId ? { whop_customer_id: whopUserId } : {}),
            credits_balance: newCredits,
            credits_reset_at: resetAt,
            plan_updated_at: new Date().toISOString(),
          })
          .eq("clerk_id", clerkUserId)
          .select("clerk_id");
        assertOk("profile upgrade", upgraded);
        if (!upgraded.data?.length) throw new Error("profile missing");

        // Audit trail only: retrying the whole event over this would not help the user
        const { error: ledgerErr } = await supabase.from("credit_ledger").insert({
          profile_clerk_id: clerkUserId,
          delta: newCredits,
          reason: "monthly_reset",
        });
        if (ledgerErr) console.error("[Whop Webhook] Ledger insert failed:", ledgerErr);

        posthogServer.capture({
          distinctId: clerkUserId,
          event: "checkout_completed",
          properties: {
            tier: mapping.tier,
            billing_period: mapping.period,
            previous_tier: prevProfile?.plan_tier ?? "free",
            membership_id: membershipId,
          },
        });
      }
    } else if (kind === "deactivate" || isPaymentFailedEvent) {
      const { data: prevProfile } = await supabase
        .from("profiles")
        .select("plan_tier")
        .eq("clerk_id", clerkUserId)
        .maybeSingle();

      const downgraded = await supabase
        .from("profiles")
        .update({
          plan_tier: "free",
          plan_status: isPaymentFailedEvent ? "past_due" : "canceled",
          credits_balance: 50,
          plan_updated_at: new Date().toISOString(),
        })
        .eq("clerk_id", clerkUserId);
      assertOk("profile downgrade", downgraded);

      posthogServer.capture({
        distinctId: clerkUserId,
        event: isPaymentFailedEvent ? "plan_downgraded" : "plan_canceled",
        properties: {
          previous_tier: prevProfile?.plan_tier ?? "unknown",
          reason: isPaymentFailedEvent ? "payment_failed" : "membership_deactivated",
        },
      });
    }
  }

  } catch (err) {
    console.error(`[Whop Webhook] ${eventType} not applied, asking for a retry:`, err);
    await shutdownPosthog();
    return new Response("Temporary failure", { status: 500 });
  }

  // Mark event as processed
  await supabase
    .from("whop_webhook_events")
    .update({
      processed_at: new Date().toISOString(),
      profile_clerk_id: clerkUserId || null,
    })
    .eq("event_id", eventId);

  await shutdownPosthog();

  return new Response("OK", { status: 200 });
}
