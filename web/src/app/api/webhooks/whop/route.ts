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
import { getAdminClient } from "@/lib/supabase/admin";
import { posthogServer, flushPosthog } from "@/lib/posthog-server";
import { rateLimit } from "@/lib/ratelimit";
import { ensureProfile } from "@/lib/entitlement";
import { applyWhopEvent, endSubscription } from "@/lib/whop-apply";
import { buildPlanMap } from "@/lib/whop-plans";
import { verifyWhopSignature, webhookEventId } from "@/lib/whop-webhook";

export const dynamic = "force-dynamic";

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

  // ── 4. Event Processing ───────────────────────────────────
  // Any failure returns 500 so Whop retries. Answering 200 would lose the upgrade
  // of someone who has already paid.
  try {
    const result = await applyWhopEvent(event, request.headers, eventId, {
      planMap: buildPlanMap(process.env),
      ensureProfile,
      findUserByMembership: async (membershipId) => {
        const { data, error } = await supabase
          .from("profiles")
          .select("clerk_id")
          .eq("whop_membership_id", membershipId)
          .limit(1);
        if (error) throw error;
        return data[0]?.clerk_id ?? null;
      },
      apply: async (params) => await supabase.rpc("apply_whop_event", params),
      userEvents: async (clerkId) => {
        const { data, error } = await supabase
          .from("whop_webhook_events")
          .select("event_type, payload, created_at")
          .eq("profile_clerk_id", clerkId);
        if (error) throw error;
        return data;
      },
      cancelMembership: async (id) => {
        const { whop } = await import("@/lib/whop");
        // Whop stops waiting for our answer after 5 seconds and sends the event again
        const limits = { timeout: 4_000, maxRetries: 0 };
        await endSubscription(
          {
            cancel: (m) => whop.memberships.cancel(m, { cancellation_mode: "immediate" }, limits),
            retrieve: (m) => whop.memberships.retrieve(m, limits),
          },
          id
        );
      },
      reopenEvent: async (id) => {
        const { error } = await supabase
          .from("whop_webhook_events")
          .update({ processed_at: null })
          .eq("event_id", id);
        if (error) throw error;
      },
    });
    const { outcome, kind, clerkUserId, membershipId, plan, applied, stillActive } = result;

    if (stillActive) {
      console.error(
        `[Whop Webhook] ALERT: Whop refused to cancel ${stillActive.join(", ")} after the switch to ${membershipId}, so this user pays twice. Check that WHOP_API_KEY has the membership:cancel permission (event ${eventId})`
      );
    }

    if (outcome === "orphan") {
      // Retrying cannot add the missing user, and days of failures make Whop switch the
      // webhook off. processed_at stays empty, so the row marks a payment to fix by hand.
      console.error(
        `[Whop Webhook] ALERT: ${eventType} for a ${plan?.tier} plan has no PromptPro user (event ${eventId}, membership ${membershipId})`
      );
    } else if (outcome === "nothing_to_do") {
      // apply_whop_event marks the events it handles; this covers the rest
      const { error } = await supabase
        .from("whop_webhook_events")
        .update({ processed_at: new Date().toISOString(), profile_clerk_id: clerkUserId })
        .eq("event_id", eventId);
      if (error) throw error;
    } else if (clerkUserId && applied?.outcome === "applied") {
      if (kind !== "activate") {
        posthogServer.capture({
          distinctId: clerkUserId,
          event: kind === "payment_failed" ? "plan_downgraded" : "plan_canceled",
          properties: {
            previous_tier: applied.previous_tier,
            reason: kind === "payment_failed" ? "payment_failed" : "membership_deactivated",
            $set: { plan_tier: "free" },
          },
        });
      } else if (applied.granted) {
        posthogServer.capture({
          distinctId: clerkUserId,
          event: "checkout_completed",
          properties: {
            tier: plan?.tier,
            billing_period: plan?.period,
            previous_tier: applied.previous_tier,
            membership_id: membershipId,
            $set: { plan_tier: plan?.tier },
          },
        });
      }
    } else if (applied) {
      console.log(`[Whop Webhook] ${eventType} skipped: ${applied.outcome}`);
    }
  } catch (err) {
    console.error(`[Whop Webhook] ${eventType} not applied, asking for a retry:`, err);
    await flushPosthog();
    return new Response("Temporary failure", { status: 500 });
  }

  await flushPosthog();

  return new Response("OK", { status: 200 });
}
