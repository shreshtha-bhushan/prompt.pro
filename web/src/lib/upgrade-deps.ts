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
