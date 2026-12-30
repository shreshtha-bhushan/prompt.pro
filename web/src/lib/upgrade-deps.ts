/**
 * Connects the shared upgrade flow (metered-upgrade.ts) to Clerk, Supabase and Whop.
 */

import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { checkWhopAccess, ensureProfile } from "./entitlement";
import type { UpgradeDeps, UpgradeReply } from "./metered-upgrade";
import { callOpenRouter, type OpenRouterRequest } from "./openrouter";
import { getFallbackModel, slotCallLimits, type ModelSlot } from "./models";
import { getRole } from "./roles";
import { getAdminClient } from "./supabase/admin";

export function upgradeDeps(
  userId: string,
  prefix: (msg: string) => string
): Omit<UpgradeDeps, "runModel"> {
  const supabase = getAdminClient();
  const logError = (msg: string, err?: unknown) => console.error(prefix(msg), err ?? "");

  return {
    log: (msg) => console.log(prefix(msg)),
    logError,
    isAdmin: async () => {
      try {
        const client = await clerkClient();
        return getRole(await client.users.getUser(userId)) === "admin";
      } catch (err) {
        logError("Error checking admin metadata:", err);
        return false;
      }
    },
    loadProfile: () => ensureProfile(userId),
    checkWhopAccess: (customerId, storedTier) => checkWhopAccess(customerId, storedTier),
    downgradeProfile: async (customerId) => {
      const { error } = await supabase
        .from("profiles")
        .update({
          plan_tier: "free",
          plan_status: "canceled",
          plan_updated_at: new Date().toISOString(),
        })
        .eq("clerk_id", userId)
        .eq("whop_customer_id", customerId);
      if (error) throw error;
    },
    rpc: (fn, params, timeoutMs) =>
      supabase.rpc(fn, params).abortSignal(AbortSignal.timeout(timeoutMs)),
  };
}

export interface UpgradeStatus {
  /** 'unknown' also covers a request that failed and was refunded: it may be sent again */
  state: "running" | "done" | "unknown";
  /** Missing once the stored result has been cleared */
  result?: Record<string, unknown>;
  creditsBalance: number;
}

/** What became of this user's own request. Only reads: it never reserves, charges or refunds. */
export async function readUpgradeStatus(userId: string, requestId: string): Promise<UpgradeStatus> {
  const supabase = getAdminClient();
  const [reservations, profiles] = await Promise.all([
    supabase.from("credit_reservations").select("status, result").eq("clerk_id", userId).eq("request_id", requestId),
    supabase.from("profiles").select("credits_balance").eq("clerk_id", userId).limit(1),
  ]);
  const error = reservations.error || profiles.error;
  if (error) throw error;
  // At most one is not refunded (credit_reservations_live_request_idx)
  const live = (reservations.data ?? []).find((row) => row.status !== "refunded");
  return {
    state: !live ? "unknown" : live.status === "settled" ? "done" : "running",
    ...(live?.status === "settled" && live.result ? { result: live.result } : {}),
    creditsBalance: profiles.data?.[0]?.credits_balance ?? 0,
  };
}

/** Model calls that keep to the plan's limits and the request's deadline, and may use a second model. */
export function modelCaller(deadlineAt: number, slot: ModelSlot) {
  return (
    payload: OpenRouterRequest,
    requestId: string,
    config: { maxRetries?: number; timeoutMs?: number } = {}
  ) =>
    callOpenRouter({ ...payload, ...slotCallLimits(slot, payload.max_tokens) }, requestId, {
      ...config,
      deadlineAt,
      fallbackModel: getFallbackModel(payload.model),
    });
}

export function upgradeResponse(reply: UpgradeReply, headers: Record<string, string>) {
  return NextResponse.json(reply.body, {
    status: reply.status,
    headers: reply.retryAfterSeconds
      ? { ...headers, "Retry-After": String(reply.retryAfterSeconds) }
      : headers,
  });
}
