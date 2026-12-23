/**
 * PromptPro — Credit Spend & Refund Guard
 *
 * Ensures all credit_ledger reason values strictly match the Postgres
 * `credit_ledger_reason_check` CHECK constraint defined in:
 *   supabase/migrations/20260824_credit_ledger_reasons.sql
 *
 * Guarantees per request:
 *   1. Uses only CHECK-allowed refund reason strings (`*_optimize_refund`).
 *   2. Logs both returned Supabase `{ error }` objects and thrown exceptions.
 *   3. Executes at most ONE refund RPC per request (concurrent callers await
 *      the same in-flight promise).
 *   4. Never refunds if credits were not deducted, if the user is admin, or if
 *      the response has already been delivered.
 */

import type { OptimizationMode } from "./plans";

export type SpendReason =
  | "quick_optimize"
  | "advanced_optimize"
  | "max_optimize";

export type RefundReason =
  | "quick_optimize_refund"
  | "advanced_optimize_refund"
  | "max_optimize_refund";

export type RefundTrigger =
  | "provider_error"
  | "exception"
  | "abort"
  | "unhandled_abort";

export const SPEND_REASON_BY_MODE: Record<OptimizationMode, SpendReason> = {
  quick: "quick_optimize",
  advanced: "advanced_optimize",
  max: "max_optimize",
};

export const REFUND_REASON_BY_MODE: Record<OptimizationMode, RefundReason> = {
  quick: "quick_optimize_refund",
  advanced: "advanced_optimize_refund",
  max: "max_optimize_refund",
};

export interface RpcErrorLike {
  message?: string;
  code?: string;
  details?: string;
}

export interface RpcResponseLike {
  data?: unknown;
  error?: RpcErrorLike | null;
}

export type SpendCreditsRpcFn = (
  fnName: "spend_credits",
  params: { p_clerk_id: string; p_amount: number; p_reason: string }
) => PromiseLike<RpcResponseLike>;

export interface RefundGuardOptions {
  userId: string;
  mode: OptimizationMode;
  cost: number;
  isAdmin: boolean;
  rpc: SpendCreditsRpcFn;
  log?: (msg: string) => void;
  logError?: (msg: string, err?: unknown) => void;
}

export interface RefundGuard {
  markDeducted(): void;
  markDelivered(): void;
  refund(trigger: RefundTrigger): Promise<boolean>;
  hasRefunded(): boolean;
  getAttemptCount(): number;
}

/**
 * Create a per-request credit refund guard that enforces at-most-one refund
 * using only CHECK-constraint-allowed reason values.
 */
export function createRefundGuard(options: RefundGuardOptions): RefundGuard {
  const {
    userId,
    mode,
    cost,
    isAdmin,
    rpc,
    log = () => {},
    logError = () => {},
  } = options;

  let deducted = false;
  let delivered = false;
  let refundStarted = false;
  let refundSucceeded = false;
  let attemptCount = 0;
  let inFlight: Promise<boolean> | null = null;

  const refundReason = REFUND_REASON_BY_MODE[mode];

  return {
    markDeducted() {
      deducted = true;
    },
    markDelivered() {
      delivered = true;
    },
    hasRefunded() {
      return refundSucceeded;
    },
    getAttemptCount() {
      return attemptCount;
    },
    refund(trigger: RefundTrigger): Promise<boolean> {
      // If a refund is already in flight or finished, share the same result
      // so concurrent abort/error/finally paths never double-refund.
      if (inFlight) {
        return inFlight;
      }
      if (!deducted || delivered || refundStarted || isAdmin || cost <= 0) {
        return Promise.resolve(false);
      }

      refundStarted = true;
      attemptCount += 1;

      inFlight = (async () => {
        try {
          const result = await rpc("spend_credits", {
            p_clerk_id: userId,
            p_amount: -cost,
            p_reason: refundReason,
          });

          if (result && result.error) {
            logError(
              `Credit refund RPC returned error (reason=${refundReason}, trigger=${trigger}):`,
              result.error
            );
            return false;
          }

          refundSucceeded = true;
          log(`Safe refund executed (reason=${refundReason}, trigger=${trigger})`);
          return true;
        } catch (err) {
          logError(
            `Credit refund RPC threw exception (reason=${refundReason}, trigger=${trigger}):`,
            err
          );
          return false;
        }
      })();

      return inFlight;
    },
  };
}
