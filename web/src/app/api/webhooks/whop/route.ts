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
 *   6. Plan, credits, ledger and "processed" mark change in one transaction
 *      (apply_whop_event), so a retry can never grant credits twice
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
  webhookEventTime,
  webhookMembershipId,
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
    // 23505: a simultaneous delivery logged it first; apply_whop_event sorts them out
    if (insertErr && insertErr.code !== "23505") {
      console.error("[Whop Webhook] Failed to log raw webhook event:", insertErr);
      return new Response("Temporary failure", { status: 500 });
    }
  }

  // ── 4. Payload Extraction ─────────────────────────────────
  const metaObj = (data.metadata as Record<string, unknown> | undefined) ?? {};
  const clerkUserId = (metaObj.clerk_user_id ?? "") as string;

  const userObj = data.user as Record<string, unknown> | undefined;
  const whopUserId = ((userObj?.id ?? data.user_id ?? data.whop_user_id) ?? "") as string;

  const membershipId = webhookMembershipId(data);

  const planMap = buildPlanMap();

  // ── 5. Event Processing ───────────────────────────────────
  // Any failure returns 500 so Whop retries. Answering 200 would lose the upgrade
  // of someone who has already paid.
  const kind = classifyWhopEvent(eventType);

  try {
    let handled = false;

    if (clerkUserId && kind !== "ignore") {
      const mapping =
        kind === "activate"
          ? candidatePlanIds(data).map((id) => planMap[id]).find(Boolean)
          : undefined;
      if (kind === "activate") {
        if (!mapping) throw new Error("paid event has no matching plan or product ID in env");
        if (!(await ensureProfile(clerkUserId))) throw new Error("profile unavailable");
      }

      const { data: applied, error } = await supabase.rpc("apply_whop_event", {
        p_event_id: eventId,
        p_clerk_id: clerkUserId,
        p_kind: kind,
        p_tier: mapping?.tier ?? null,
        p_period: mapping?.period ?? null,
        p_customer_id: whopUserId || null,
        p_membership_id: membershipId,
        p_event_at: webhookEventTime(event, request.headers),
      });

      // Nothing to cancel for a user who no longer exists; retrying cannot help
      const userGone = kind !== "activate" && error?.message?.includes("profile_not_found");
      if (error && !userGone) throw error;
      handled = !userGone;

      if (applied?.outcome === "applied") {
        if (kind === "activate") {
          if (applied.granted) {
            posthogServer.capture({
              distinctId: clerkUserId,
              event: "checkout_completed",
              properties: {
                tier: mapping?.tier,
                billing_period: mapping?.period,
                previous_tier: applied.previous_tier,
                membership_id: membershipId,
              },
            });
          }
        } else {
          posthogServer.capture({
            distinctId: clerkUserId,
            event: kind === "payment_failed" ? "plan_downgraded" : "plan_canceled",
            properties: {
              previous_tier: applied.previous_tier,
              reason: kind === "payment_failed" ? "payment_failed" : "membership_deactivated",
            },
          });
        }
      } else if (applied) {
        console.log(`[Whop Webhook] ${eventType} skipped: ${applied.outcome}`);
      }
    }

    // apply_whop_event marks the event itself; this covers events that change nothing
    if (!handled) {
      const { error } = await supabase
        .from("whop_webhook_events")
        .update({
          processed_at: new Date().toISOString(),
          profile_clerk_id: clerkUserId || null,
        })
        .eq("event_id", eventId);
      if (error) throw error;
    }
  } catch (err) {
    console.error(`[Whop Webhook] ${eventType} not applied, asking for a retry:`, err);
    await shutdownPosthog();
    return new Response("Temporary failure", { status: 500 });
  }

  await shutdownPosthog();

  return new Response("OK", { status: 200 });
}
