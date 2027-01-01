/**
 * PromptPro — The paid part of an upgrade, shared by /api/upgrade and /api/optimize
 *
 *   profile + plan check → reserve credits → run the model → settle or refund
 *
 * The reservation lives in Postgres (20261225162332_credit_reservations.sql). If this
 * function dies at any point, the row is still there and the sweeper refunds it.
 *
 * Every step has a time limit measured from when the request arrived, so the refund
 * or settlement happens before Vercel stops the function at 30 seconds.
 *
 * Pure module with injected dependencies, so the whole flow is testable offline.
 */

import { createHash } from "node:crypto";
import { CREDIT_COSTS, canUseMode, planLabel, type OptimizationMode, type PlanTier } from "./plans.ts";
import { getModelSlot, type ModelSlot } from "./models.ts";
import { withTimeout } from "./timeout.ts";
import { resolveActiveTier } from "./whop-gate.ts";

/** Model work must be finished this long after the request arrived. */
export const WORK_DEADLINE_MS = 24_000;
/** Do not charge for an upgrade that starts with less time than this. */
export const MIN_WORK_MS = 6_000;

const PROFILE_TIMEOUT_MS = 8_000;
const WHOP_TIMEOUT_MS = 3_000;
const RESERVE_TIMEOUT_MS = 4_000;
const CLOSE_TIMEOUT_MS = 1_500;
const POLL_MS = 1_000;

/** Upgrades one user may have running at once. */
export const USER_CONCURRENCY = 2;
/** Upgrades running at once across all users; override with MAX_CONCURRENT_UPGRADES. */
export const DEFAULT_GLOBAL_CONCURRENCY = 50;

export function globalConcurrency(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.MAX_CONCURRENT_UPGRADES);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_GLOBAL_CONCURRENCY;
}

export type ModelOutcome =
  | {
      ok: true;
      body: Record<string, unknown>;
      /** False when the prompt needed no change: the user gets the credits back */
      charge?: boolean;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      retryAfterSeconds?: number;
      body?: Record<string, unknown>;
    };

export interface UpgradeProfile {
  plan_tier: PlanTier;
  whop_customer_id?: string | null;
}

export interface UpgradeDeps {
  isAdmin: () => Promise<boolean>;
  /** Null means "could not load", never "new user" */
  loadProfile: () => Promise<UpgradeProfile | null>;
  /** Whether the customer has any paid plan. storedTier only decides how to ask, never the answer. */
  checkWhopAccess: (whopCustomerId: string, storedTier: PlanTier) => Promise<boolean>;
  downgradeProfile: (whopCustomerId: string) => Promise<unknown>;
  rpc: (
    fn: string,
    params: Record<string, unknown>,
    timeoutMs: number
  ) => PromiseLike<{ data: any; error: { message?: string } | null }>;
  runModel: (deadlineAt: number, slot: ModelSlot) => Promise<ModelOutcome>;
  log?: (msg: string) => void;
  logError?: (msg: string, err?: unknown) => void;
  sleep?: (ms: number) => Promise<void>;
}

export interface UpgradeOptions {
  userId: string;
  requestId: string;
  /** Everything that determines the result; guards against reusing a request ID */
  input: unknown;
  /** Estimated size of the prompt and its context, checked against the plan's limit */
  inputTokens: number;
  mode: OptimizationMode;
  startedAt: number;
}

export interface UpgradeReply {
  status: number;
  body: Record<string, unknown>;
  retryAfterSeconds?: number;
  cost: number;
  /** The stored result of a request that was sent before */
  replayed?: true;
}

/**
 * The status to send the client for a failed model call. Our own account problems
 * with the provider (401, 402, 403) must not look like the user's: the extension
 * shows a 402 as "you are out of credits" and a 401 as "please sign in".
 */
function clientStatus(status: number): number {
  if (status === 429) return 429;
  if (status === 401 || status === 402 || status === 403) return 503;
  return status >= 500 && status < 600 ? status : 502;
}

export async function runMeteredUpgrade(
  options: UpgradeOptions,
  deps: UpgradeDeps
): Promise<UpgradeReply> {
  const { userId, requestId, mode, startedAt } = options;
  const {
    log = () => {},
    logError = () => {},
    sleep = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  } = deps;

  const deadlineAt = startedAt + WORK_DEADLINE_MS;
  const timeLeft = () => deadlineAt - Date.now();
  let cost: number = CREDIT_COSTS[mode];

  const fail = (
    status: number,
    code: string,
    error: string,
    message: string,
    extra: Record<string, unknown> = {},
    retryAfterSeconds?: number
  ): UpgradeReply => ({
    status,
    cost,
    retryAfterSeconds,
    body: {
      error,
      message,
      code,
      requestId,
      ...(retryAfterSeconds ? { retryAfter: retryAfterSeconds } : {}),
      ...extra,
    },
  });

  // ── 1. Who is this, and which plan are they on? ───────────
  const checkWhop = (customerId: string, storedTier: PlanTier) =>
    withTimeout(deps.checkWhopAccess(customerId, storedTier), WHOP_TIMEOUT_MS, "Whop check").catch(
      (err) => {
        logError("Whop check failed, using the stored plan:", err);
        return true;
      }
    );

  // The Whop check needs only the profile, so it does not wait for the admin lookup.
  // For an admin the answer is ignored.
  let whopCheck: Promise<boolean> | undefined;
  const loadProfile = async () => {
    const loaded = await deps.loadProfile();
    if (loaded?.whop_customer_id && loaded.plan_tier !== "free") {
      whopCheck = checkWhop(loaded.whop_customer_id, loaded.plan_tier);
    }
    return loaded;
  };

  let isAdmin = false;
  let profile: UpgradeProfile | null = null;
  try {
    [isAdmin, profile] = await withTimeout(
      Promise.all([deps.isAdmin(), loadProfile()]),
      PROFILE_TIMEOUT_MS,
      "profile load"
    );
  } catch (err) {
    logError("Could not load the profile:", err);
  }
  if (!profile) {
    return fail(
      503,
      "PROFILE_UNAVAILABLE",
      "profile_unavailable",
      "We could not load your account. You have not been charged. Please try again."
    );
  }
  if (isAdmin) cost = 0;
  const storedTier = profile.plan_tier;

  const { tier, lapsed } = await resolveActiveTier({
    tier: storedTier,
    isAdmin,
    whopCustomerId: profile.whop_customer_id,
    checkAccess: (id) => whopCheck ?? checkWhop(id, storedTier),
    downgradeProfile: (id) =>
      Promise.resolve(deps.downgradeProfile(id)).catch((err) =>
        logError("Could not store the downgrade:", err)
      ),
  });

  if (!isAdmin && !canUseMode(tier, mode)) {
    const requiredTier = mode === "max" ? "max" : "plus";
    return fail(
      403,
      lapsed ? "SUBSCRIPTION_INACTIVE" : "TIER_LOCKED",
      lapsed ? "subscription_inactive" : "mode_not_available",
      lapsed
        ? "Your subscription is no longer active. Quick mode is still available on the Free plan."
        : `The selected optimization mode requires ${planLabel(requiredTier)} tier.`,
      { requiredTier, currentTier: tier }
    );
  }

  const slot = getModelSlot(tier, mode);
  if (options.inputTokens > slot.maxInputTokens) {
    const n = (value: number) => value.toLocaleString("en-US");
    return fail(
      413,
      "PROMPT_TOO_LONG",
      "prompt_too_long",
      `This prompt and its context are too long for this mode on your plan (about ${n(options.inputTokens)} tokens, limit ${n(slot.maxInputTokens)}). Shorten the prompt or turn off some context blocks. You have not been charged.`,
      { inputTokens: options.inputTokens, maxInputTokens: slot.maxInputTokens }
    );
  }

  // ── 2. Reserve the credits ────────────────────────────────
  if (timeLeft() < MIN_WORK_MS) {
    return fail(
      503,
      "SLOW_START",
      "slow_start",
      "The service is responding slowly. You have not been charged. Please try again."
    );
  }

  const requestHash = createHash("sha256")
    .update(JSON.stringify([mode, options.input]))
    .digest("hex");
  const reserve = () =>
    deps.rpc(
      "reserve_credits",
      {
        p_clerk_id: userId,
        p_request_id: requestId,
        p_request_hash: requestHash,
        p_mode: mode,
        p_cost: cost,
        p_user_limit: USER_CONCURRENCY,
        p_global_limit: globalConcurrency(),
      },
      RESERVE_TIMEOUT_MS
    );

  let reservation: Record<string, any>;
  try {
    for (;;) {
      const { data, error } = await reserve();
      if (error) throw error;
      reservation = data;
      // The same request is still running, usually because the client lost its
      // connection and retried. Wait for that result instead of paying for another.
      if (reservation.outcome !== "in_progress" || timeLeft() < MIN_WORK_MS + POLL_MS) break;
      await sleep(POLL_MS);
    }
  } catch (err) {
    // If the charge did go through, nothing will settle it and the sweeper refunds it
    logError("reserve_credits failed:", err);
    return fail(
      503,
      "DB_ERROR",
      "db_error",
      "A database error occurred while processing your credits. Please try again."
    );
  }

  const balance = reservation.balance as number;
  switch (reservation.outcome) {
    case "reserved":
      break;
    case "replay":
      if (!reservation.result) {
        return fail(
          409,
          "REQUEST_ALREADY_COMPLETED",
          "request_already_completed",
          "This request already finished. Please start a new one."
        );
      }
      log("Returned the stored result for a repeated request ID");
      return {
        status: 200,
        cost: 0,
        replayed: true,
        body: { success: true, ...reservation.result, creditsBalance: balance, requestId },
      };
    case "in_progress":
      return fail(
        429,
        "REQUEST_IN_PROGRESS",
        "request_in_progress",
        "This upgrade is still running. Please try again in a few seconds.",
        {},
        5
      );
    case "user_busy":
      return fail(
        429,
        "TOO_MANY_ACTIVE",
        "too_many_active",
        `You already have ${USER_CONCURRENCY} upgrades running. Please wait for one to finish.`,
        {},
        5
      );
    case "global_busy":
      logError("Global upgrade limit reached");
      return fail(
        429,
        "SERVICE_BUSY",
        "service_busy",
        "PromptPro is very busy right now. You have not been charged. Please try again in a few seconds.",
        {},
        5
      );
    case "insufficient_credits":
      return fail(
        402,
        "INSUFFICIENT_CREDITS",
        "insufficient_credits",
        `Insufficient credits (${balance} remaining, ${cost} required).`,
        { balance, required: cost }
      );
    case "request_id_reused":
      return fail(
        409,
        "REQUEST_ID_REUSED",
        "request_id_reused",
        "This request ID was already used for a different prompt."
      );
    default:
      logError(`Unexpected reservation outcome: ${reservation.outcome}`);
      return fail(
        503,
        "DB_ERROR",
        "db_error",
        "A database error occurred while processing your credits. Please try again."
      );
  }

  const reservationId = reservation.reservation_id as string;

  /** Both calls are safe to repeat, so try twice. Null means neither attempt worked. */
  const close = async (fn: string, params: Record<string, unknown>): Promise<boolean | null> => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const { data, error } = await withTimeout(
          deps.rpc(fn, params, CLOSE_TIMEOUT_MS),
          CLOSE_TIMEOUT_MS,
          fn
        );
        if (error) throw error;
        return data === true;
      } catch (err) {
        logError(`${fn} attempt ${attempt} failed for reservation ${reservationId}:`, err);
      }
    }
    return null;
  };

  // ── 3. Run the model ──────────────────────────────────────
  // The client going away does not stop this: a retry with the same request ID
  // then gets the result it already paid for.
  let outcome: ModelOutcome;
  try {
    // The model code keeps to the deadline itself; the extra second is a backstop
    outcome = await withTimeout(deps.runModel(deadlineAt, slot), timeLeft() + 1_000, "upgrade");
  } catch (err) {
    logError("Upgrade threw:", err);
    outcome = {
      ok: false,
      status: 500,
      code: "OPT_INTERNAL_ERROR",
      message: "The upgrade could not be completed.",
    };
  }

  // ── 4. Keep the charge or give it back ────────────────────
  if (outcome.ok && outcome.charge === false) {
    const refunded = await close("refund_reservation", { p_reservation_id: reservationId });
    return {
      status: 200,
      cost: 0,
      body: {
        success: true,
        ...outcome.body,
        creditsBalance: refunded ? balance + cost : balance,
        requestId,
      },
    };
  }

  if (outcome.ok) {
    const settled = await close("settle_reservation", {
      p_reservation_id: reservationId,
      p_result: outcome.body,
    });
    // The user gets the result either way. An unsettled one is refunded by the sweeper.
    if (settled !== true) logError(`Reservation ${reservationId} was not settled`);
    return {
      status: 200,
      cost,
      body: { success: true, ...outcome.body, creditsBalance: balance, requestId },
    };
  }

  logError(`Upgrade failed: ${outcome.code} (HTTP ${outcome.status})`);
  const refunded = await close("refund_reservation", { p_reservation_id: reservationId });
  const creditNote =
    cost === 0
      ? ""
      : refunded === null
        ? " Your credits will be returned within a few minutes."
        : " Any deducted credits have been refunded.";
  const status = clientStatus(outcome.status);
  return fail(
    status,
    outcome.code,
    "optimization_failed",
    outcome.message + creditNote,
    outcome.body,
    status === 429 ? (outcome.retryAfterSeconds ?? 10) : outcome.retryAfterSeconds
  );
}
