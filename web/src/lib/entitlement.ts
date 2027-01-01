/**
 * PromptPro — Server-side entitlement fetch
 *
 * Used by Server Components and API routes that need the user's current
 * plan tier, credit balance, and feature limits.
 *
 * Uses the service-role Supabase client so it bypasses RLS — this is safe
 * because it only exposes data for the currently authenticated Clerk user.
 */

import { auth, clerkClient } from "@clerk/nextjs/server";
import { after } from "next/server";
import { getCurrentUser } from "./current-user";
import { getAdminClient } from "./supabase/admin";
import { PLAN_LIMITS, type PlanTier, type OptimizationMode } from "./plans";
import { getRole } from "./roles";
import type { BillingPeriod } from "./whop-plans";
import { findOrCreateProfile, syncAdmin } from "./profile-store";
import { flushPosthog, posthogServer } from "./posthog-server";
import { signupSource, type SignupSource } from "./signup-source";

/** The shape returned to both Server Components and the /api/entitlement route */
export type EntitlementSnapshot = {
  tier: PlanTier;
  isAdmin: boolean;
  /** False when no profile could be read: the plan and the credits below are then only the defaults */
  found: boolean;
  creditsBalance: number;
  creditsResetAt: string | null;
  planStatus: string;
  /** When the account last left Ultra. Null while on it, or if it never was. */
  ultraEndedAt: string | null;
  /** What the last payment was for. It stays after the plan ends, and is null if it was never known. */
  billingPeriod: BillingPeriod | null;
  whopCustomerId?: string | null;
  allowedModes: OptimizationMode[];
  limits: (typeof PLAN_LIMITS)[PlanTier];
  checkedAt: string;
};

/**
 * Fetch the current user's entitlement from Supabase.
 * Returns null if the user is not authenticated or has no profile row.
 *
 * Call this in Server Components:
 *   const entitlement = await getEntitlement()
 */
export async function getEntitlement(): Promise<EntitlementSnapshot | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const [user, profile] = await Promise.all([
    getCurrentUser().catch(() => null),
    ensureProfile(userId),
  ]);
  const isAdmin = getRole(user) === "admin";

  // ensureProfile returns the row. Read again only if it could not.
  const data = profile ?? (await readProfile(userId));
  if (user) await syncAdmin(getAdminClient(), data, isAdmin); // without an answer from Clerk nobody loses it

  const tier = (data?.plan_tier ?? "free") as PlanTier;
  const limits = PLAN_LIMITS[tier] || PLAN_LIMITS.free;

  return {
    tier,
    isAdmin,
    found: Boolean(data),
    creditsBalance: isAdmin ? 999999 : (data?.credits_balance ?? 50),
    creditsResetAt: data?.credits_reset_at ?? null,
    planStatus: data?.plan_status ?? "none",
    ultraEndedAt: data?.ultra_ended_at ?? null,
    billingPeriod: data?.billing_period ?? null,
    whopCustomerId: data?.whop_customer_id ?? null,
    allowedModes: (isAdmin ? ["quick", "advanced", "max"] : limits.allowedModes) as OptimizationMode[],
    limits,
    checkedAt: new Date().toISOString(),
  };
}

async function readProfile(userId: string) {
  // Service-role client — bypasses RLS, safe for server-only use
  const { data } = await getAdminClient()
    .from("profiles")
    .select("*")
    .eq("clerk_id", userId)
    .single();
  return data;
}

/**
 * Ensure a profile row exists for the given Clerk user id, and return it.
 * Safe to call repeatedly and at the same time. Returns null when the profile
 * could not be read or created; never treat that as a new Free user.
 */
export async function ensureProfile(userId: string): Promise<any> {
  let source: SignupSource = {};
  try {
    return await findOrCreateProfile(
      getAdminClient(),
      userId,
      async () => {
        const client = await clerkClient();
        const user = await client.users.getUser(userId);
        source = signupSource(user.unsafeMetadata?.source);
        return {
          email: user.primaryEmailAddress?.emailAddress ?? null,
          fullName: user.fullName || `${user.firstName || ""} ${user.lastName || ""}`.trim(),
        };
      },
      () => reportSignup(userId, source)
    );
  } catch (err) {
    console.error("[ensureProfile] Error:", err);
    return null;
  }
}

/** Counting must never stand in the way of a new account. */
function reportSignup(userId: string, source: SignupSource) {
  posthogServer.capture({
    distinctId: userId,
    event: "signed_up",
    properties: { ...source, $set: { plan_tier: "free" }, $set_once: { signup_from: source.from, signup_source: source.utm_source } },
  });
  try {
    after(flushPosthog);
  } catch {
    void flushPosthog();
  }
}

/**
 * Live Whop access check via the official SDK `users.checkAccess` method.
 *
 * Used as a secondary guard in /api/optimize to catch membership revocations
 * that arrived after our webhook was processed, or in cases where the webhook
 * was missed / delayed.
 *
 * Returns true if the user currently has an active subscription to ANY of
 * the PromptPro paid product IDs configured via env vars. Returns false if
 * whop_customer_id is not set (free-tier users who never subscribed are skipped
 * gracefully — they are gated by plan_tier in the DB, not by Whop access).
 *
 * @param whopUserId  — the value stored in profiles.whop_customer_id
 * @param storedTier  — the plan in our database. For the top plan both products are checked at
 *                      once, because the first (Plus) usually says no. It never changes the answer.
 */
export async function checkWhopAccess(
  whopUserId: string,
  storedTier?: PlanTier
): Promise<boolean> {
  if (!whopUserId) return false;

  // Only attempt if the SDK key is configured
  if (!process.env.WHOP_API_KEY) {
    console.warn("[checkWhopAccess] WHOP_API_KEY not set — skipping live check");
    return true; // fail-open during development
  }

  try {
    // Dynamic import avoids build errors before @whop/sdk is installed
    const { whop } = await import("./whop");

    // Check against all product IDs defined in env
    const productIds = [
      process.env.WHOP_PLUS_PRODUCT_ID,
      process.env.WHOP_MAX_PRODUCT_ID,
    ].filter(Boolean) as string[];

    // Nothing to check against is a setup gap, not a cancelled subscription
    if (productIds.length === 0) {
      console.warn("[checkWhopAccess] No Whop product IDs set — skipping live check");
      return true;
    }

    const hasAccess = async (pid: string) =>
      (await whop.users.checkAccess(pid, { id: whopUserId })).has_access;

    if (storedTier === "max") {
      // The first yes decides. An error counts as a yes, as below.
      return await new Promise<boolean>((resolve, reject) => {
        const checks = productIds.map((pid) =>
          hasAccess(pid).then((yes) => {
            if (yes) resolve(true);
          })
        );
        Promise.all(checks).then(() => resolve(false), reject);
      });
    }

    for (const pid of productIds) {
      if (await hasAccess(pid)) return true;
    }

    return false;
  } catch (err) {
    // Fail-open: if the SDK call throws (network error, invalid key, etc.),
    // fall back to the database plan_tier value rather than blocking the user
    console.error("[checkWhopAccess] SDK error — falling back to DB tier:", err);
    return true;
  }
}

