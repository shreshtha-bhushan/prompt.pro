/**
 * Turns one verified Whop event into a billing change.
 * Database calls are passed in, so tests can run it against the real SQL.
 */

import type { PlanMap } from "./whop-plans";
import {
  candidatePlanIds,
  classifyWhopEvent,
  webhookEventTime,
  webhookMembershipId,
  type WhopEventKind,
} from "./whop-webhook.ts";

type Obj = Record<string, unknown>;

export interface ApplyParams {
  p_event_id: string;
  p_clerk_id: string;
  p_kind: WhopEventKind;
  p_tier: string | null;
  p_period: string | null;
  p_customer_id: string | null;
  p_membership_id: string | null;
  p_event_at: string | null;
}

export interface LoggedEvent {
  event_type: string;
  payload: Obj;
  created_at: string;
}

export interface WhopApplyDeps {
  planMap: PlanMap;
  ensureProfile: (clerkId: string) => Promise<unknown>;
  findUserByMembership: (membershipId: string) => Promise<string | null>;
  /** apply_whop_event: plan, credits, ledger and the "processed" mark in one transaction */
  apply: (params: ApplyParams) => Promise<{ data: Obj | null; error: { message: string } | null }>;
  /** Every logged event that was matched to this user */
  userEvents: (clerkId: string) => Promise<LoggedEvent[]>;
  /** Ends a Whop subscription now. Must also succeed when it has already ended. */
  cancelMembership: (membershipId: string) => Promise<unknown>;
  /** Clears the "processed" mark, so a retry runs the event again */
  reopenEvent: (eventId: string) => Promise<unknown>;
}

export interface WhopApplyResult {
  /**
   * handled: apply_whop_event ran and marked the event itself.
   * nothing_to_do: the event changes no plan.
   * orphan: someone paid for a PromptPro plan and we cannot tell who.
   */
  outcome: "handled" | "nothing_to_do" | "orphan";
  kind: WhopEventKind;
  clerkUserId: string | null;
  membershipId: string | null;
  plan?: PlanMap[string];
  applied?: Obj | null;
  /** Older subscriptions Whop refused to cancel. The user is still being charged for these. */
  stillActive?: string[];
}

/**
 * The user's subscriptions that began before this one and have not ended.
 * Only older ones: when an old plan renews, it must not cancel the newer plan.
 */
export function olderSubscriptions(events: LoggedEvent[], membershipId: string): string[] {
  const seen = new Map<string, { start: number; end: number; last: number }>();
  for (const { event_type, payload, created_at } of events) {
    const data = (payload.data ?? {}) as Obj;
    const kind = classifyWhopEvent(event_type, data);
    const id = webhookMembershipId(data);
    if (!id || (kind !== "activate" && kind !== "deactivate")) continue;
    const at = Date.parse(webhookEventTime(payload, new Headers()) ?? created_at);
    const m = seen.get(id) ?? { start: Infinity, end: -Infinity, last: -Infinity };
    if (kind === "activate") {
      m.start = Math.min(m.start, at);
      m.last = Math.max(m.last, at);
    } else {
      m.end = Math.max(m.end, at);
    }
    seen.set(id, m);
  }
  const start = seen.get(membershipId)?.start ?? -Infinity;
  return [...seen].filter(([, m]) => m.start < start && m.last > m.end).map(([id]) => id);
}

/** Cancels now. Whop answers 400 for a subscription that has already ended, which is fine here. */
export async function endSubscription(
  memberships: {
    cancel: (id: string) => Promise<unknown>;
    retrieve: (id: string) => Promise<{ status: string }>;
  },
  id: string
): Promise<void> {
  try {
    await memberships.cancel(id);
  } catch (err) {
    if ((err as { status?: number }).status !== 400) throw err;
    const { status } = await memberships.retrieve(id);
    if (!["canceled", "expired", "completed"].includes(status)) throw err;
  }
}

/** A refused request stays refused. Anything else may work on the next try. */
function canRetry(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  return !status || status >= 500 || status === 408 || status === 409 || status === 429;
}

/** Throws when Whop should send the event again. */
export async function applyWhopEvent(
  event: Obj,
  headers: Headers,
  eventId: string,
  deps: WhopApplyDeps
): Promise<WhopApplyResult> {
  const data = (event.data ?? {}) as Obj;
  const kind = classifyWhopEvent(String(event.type ?? ""), data);
  const membershipId = webhookMembershipId(data);
  if (kind === "ignore") return { outcome: "nothing_to_do", kind, clerkUserId: null, membershipId };

  // Checkout attaches the user ID. Later events for the same membership may lack it.
  const fromCheckout = (data.metadata as Obj | null | undefined)?.clerk_user_id;
  const clerkUserId =
    typeof fromCheckout === "string" && fromCheckout
      ? fromCheckout
      : membershipId && (await deps.findUserByMembership(membershipId));

  const plan =
    kind === "activate"
      ? candidatePlanIds(data).map((id) => deps.planMap[id]).find(Boolean)
      : undefined;

  if (!clerkUserId) {
    return { outcome: plan ? "orphan" : "nothing_to_do", kind, clerkUserId: null, membershipId, plan };
  }
  if (kind === "activate") {
    if (!plan) throw new Error("paid event has no matching plan or product ID in env");
    if (!(await deps.ensureProfile(clerkUserId))) throw new Error("profile unavailable");
  }

  const user = data.user as Obj | null | undefined;
  const { data: applied, error } = await deps.apply({
    p_event_id: eventId,
    p_clerk_id: clerkUserId,
    p_kind: kind,
    p_tier: plan?.tier ?? null,
    p_period: plan?.period ?? null,
    p_customer_id: ((user?.id ?? data.user_id ?? data.whop_user_id) as string | undefined) || null,
    p_membership_id: membershipId,
    p_event_at: webhookEventTime(event, headers),
  });

  if (error) {
    // Nothing to cancel for a user who no longer exists; retrying cannot help
    if (kind !== "activate" && error.message.includes("profile_not_found")) {
      return { outcome: "nothing_to_do", kind, clerkUserId, membershipId };
    }
    throw error;
  }

  const result: WhopApplyResult = { outcome: "handled", kind, clerkUserId, membershipId, plan, applied };
  const paid = kind === "activate" && /^payment/i.test(String(event.type));
  if (!paid || !membershipId) return result;

  // The new plan is already active, so the buyer never drops to Free in between
  const stillActive: string[] = [];
  let retry: unknown;
  for (const old of olderSubscriptions(await deps.userEvents(clerkUserId), membershipId)) {
    try {
      await deps.cancelMembership(old);
    } catch (err) {
      stillActive.push(old);
      if (canRetry(err)) retry = err;
    }
  }
  if (stillActive.length === 0) return result;
  await deps.reopenEvent(eventId);
  if (retry) throw retry;
  return { ...result, stillActive };
}
