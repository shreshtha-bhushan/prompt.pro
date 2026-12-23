import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  REFUND_REASON_BY_MODE,
  SPEND_REASON_BY_MODE,
  createRefundGuard,
  type SpendCreditsRpcFn,
} from "../credits.ts";

// Mirrors supabase/migrations/20260824_credit_ledger_reasons.sql
const ALLOWED_LEDGER_REASONS = new Set([
  "quick_optimize",
  "advanced_optimize",
  "max_optimize",
  "monthly_reset",
  "admin_grant",
  "admin_deduct",
  "quick_optimize_refund",
  "advanced_optimize_refund",
  "max_optimize_refund",
]);

describe("credit ledger reason constants", () => {
  it("uses only CHECK-constraint-allowed spend and refund reasons", () => {
    for (const mode of ["quick", "advanced", "max"] as const) {
      assert.ok(
        ALLOWED_LEDGER_REASONS.has(SPEND_REASON_BY_MODE[mode]),
        `Spend reason not allowed: ${SPEND_REASON_BY_MODE[mode]}`
      );
      assert.ok(
        ALLOWED_LEDGER_REASONS.has(REFUND_REASON_BY_MODE[mode]),
        `Refund reason not allowed: ${REFUND_REASON_BY_MODE[mode]}`
      );
    }
  });
});

describe("createRefundGuard", () => {
  it("refunds once on model failure (provider_error) with allowed reason", async () => {
    const calls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const rpc: SpendCreditsRpcFn = async (fn, params) => {
      calls.push({ fn, params });
      return { data: 50, error: null };
    };

    const guard = createRefundGuard({
      userId: "user_123",
      mode: "advanced",
      cost: 5,
      isAdmin: false,
      rpc,
    });

    guard.markDeducted();
    const ok = await guard.refund("provider_error");

    assert.equal(ok, true);
    assert.equal(guard.hasRefunded(), true);
    assert.equal(guard.getAttemptCount(), 1);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], {
      fn: "spend_credits",
      params: {
        p_clerk_id: "user_123",
        p_amount: -5,
        p_reason: "advanced_optimize_refund",
      },
    });
  });

  it("refunds once on thrown error (exception) and skips follow-up finally refund", async () => {
    const calls: string[] = [];
    const rpc: SpendCreditsRpcFn = async (_fn, params) => {
      calls.push(params.p_reason);
      return { data: 40, error: null };
    };

    const guard = createRefundGuard({
      userId: "user_123",
      mode: "max",
      cost: 10,
      isAdmin: false,
      rpc,
    });

    guard.markDeducted();
    const first = await guard.refund("exception");
    const second = await guard.refund("unhandled_abort");

    assert.equal(first, true);
    assert.equal(second, true);
    assert.equal(guard.getAttemptCount(), 1);
    assert.deepEqual(calls, ["max_optimize_refund"]);
  });

  it("guarantees at most one refund when abort and provider_error race concurrently", async () => {
    let callCount = 0;
    let resolveRpc!: (val: { data: number; error: null }) => void;
    const rpc: SpendCreditsRpcFn = () => {
      callCount += 1;
      return new Promise((resolve) => {
        resolveRpc = resolve;
      });
    };

    const logs: string[] = [];
    const guard = createRefundGuard({
      userId: "user_123",
      mode: "quick",
      cost: 1,
      isAdmin: false,
      rpc,
      log: (m) => logs.push(m),
    });

    guard.markDeducted();
    const pAbort = guard.refund("abort");
    const pError = guard.refund("provider_error");
    const pFinally = guard.refund("unhandled_abort");

    assert.equal(callCount, 1);
    resolveRpc({ data: 50, error: null });

    const results = await Promise.all([pAbort, pError, pFinally]);
    assert.deepEqual(results, [true, true, true]);
    assert.equal(callCount, 1);
    assert.equal(guard.getAttemptCount(), 1);
    assert.equal(logs.length, 1);
    assert.match(logs[0], /reason=quick_optimize_refund/);
    assert.match(logs[0], /trigger=abort/);
  });

  it("logs RPC errors returned as { error } and reports false without retrying", async () => {
    const errors: Array<{ msg: string; err: unknown }> = [];
    const rpc: SpendCreditsRpcFn = async () => ({
      data: null,
      error: { message: "check constraint violation", code: "23514" },
    });

    const guard = createRefundGuard({
      userId: "user_123",
      mode: "quick",
      cost: 1,
      isAdmin: false,
      rpc,
      logError: (msg, err) => errors.push({ msg, err }),
    });

    guard.markDeducted();
    const ok = await guard.refund("provider_error");
    const second = await guard.refund("unhandled_abort");

    assert.equal(ok, false);
    assert.equal(second, false);
    assert.equal(guard.hasRefunded(), false);
    assert.equal(guard.getAttemptCount(), 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0].msg, /returned error/);
    assert.match(errors[0].msg, /quick_optimize_refund/);
  });

  it("logs thrown exceptions from RPC and reports false", async () => {
    const errors: Array<{ msg: string; err: unknown }> = [];
    const rpc: SpendCreditsRpcFn = async () => {
      throw new Error("network down");
    };

    const guard = createRefundGuard({
      userId: "user_123",
      mode: "quick",
      cost: 1,
      isAdmin: false,
      rpc,
      logError: (msg, err) => errors.push({ msg, err }),
    });

    guard.markDeducted();
    const ok = await guard.refund("exception");

    assert.equal(ok, false);
    assert.equal(guard.hasRefunded(), false);
    assert.equal(guard.getAttemptCount(), 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0].msg, /threw exception/);
  });

  it("does not refund when response already delivered, credits not deducted, or admin", async () => {
    let calls = 0;
    const rpc: SpendCreditsRpcFn = async () => {
      calls += 1;
      return { data: 50, error: null };
    };

    const notDeducted = createRefundGuard({
      userId: "user_123",
      mode: "quick",
      cost: 1,
      isAdmin: false,
      rpc,
    });
    assert.equal(await notDeducted.refund("provider_error"), false);

    const delivered = createRefundGuard({
      userId: "user_123",
      mode: "quick",
      cost: 1,
      isAdmin: false,
      rpc,
    });
    delivered.markDeducted();
    delivered.markDelivered();
    assert.equal(await delivered.refund("unhandled_abort"), false);

    const admin = createRefundGuard({
      userId: "user_123",
      mode: "max",
      cost: 10,
      isAdmin: true,
      rpc,
    });
    admin.markDeducted();
    assert.equal(await admin.refund("provider_error"), false);

    assert.equal(calls, 0);
  });
});
