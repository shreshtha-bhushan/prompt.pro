/** The full charge → run → settle/refund flow, against the real SQL. */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createBillingDb } from "./billing-db.ts";
import {
  MIN_WORK_MS,
  WORK_DEADLINE_MS,
  globalConcurrency,
  runMeteredUpgrade,
  type ModelOutcome,
  type UpgradeDeps,
  type UpgradeOptions,
} from "../metered-upgrade.ts";

const USER = "user_test";
const ARGS: Record<string, string[]> = {
  reserve_credits: [
    "p_clerk_id", "p_request_id", "p_request_hash", "p_mode", "p_cost", "p_user_limit", "p_global_limit",
  ],
  settle_reservation: ["p_reservation_id", "p_result"],
  refund_reservation: ["p_reservation_id"],
};

let db: PGlite;
let modelRuns = 0;

const rpc: UpgradeDeps["rpc"] = async (fn, params) => {
  try {
    const names = ARGS[fn];
    const values = names.map((n) => (n === "p_result" ? JSON.stringify(params[n]) : params[n]));
    const res = await db.query<{ r: unknown }>(
      `select ${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(",")}) r`,
      values
    );
    return { data: res.rows[0].r, error: null };
  } catch (err) {
    return { data: null, error: { message: (err as Error).message } };
  }
};

const success: ModelOutcome = { ok: true, body: { rewritten: "better", model: "m", path: "legacy" } };

function upgrade(deps: Partial<UpgradeDeps> = {}, options: Partial<UpgradeOptions> = {}) {
  return runMeteredUpgrade(
    {
      userId: USER, requestId: "req-00001", input: { text: "hi" }, inputTokens: 1, mode: "quick",
      startedAt: Date.now(), ...options,
    },
    {
      isAdmin: async () => false,
      loadProfile: async () =>
        (await db.query<any>("select * from profiles where clerk_id=$1", [USER])).rows[0] ?? null,
      checkWhopAccess: async () => true,
      downgradeProfile: async () => {
        await db.query("update profiles set plan_tier='free' where clerk_id=$1", [USER]);
      },
      rpc,
      sleep: async () => {},
      ...deps,
      runModel: async (deadlineAt, slot) => {
        modelRuns++;
        return deps.runModel ? deps.runModel(deadlineAt, slot) : success;
      },
    }
  );
}

const balance = async () =>
  (await db.query<any>("select credits_balance b from profiles where clerk_id=$1", [USER])).rows[0].b;
const statuses = async () =>
  (await db.query<any>("select status from credit_reservations order by created_at")).rows.map((r) => r.status);
const setPlan = (tier: string, credits: number) =>
  db.query("update profiles set plan_tier=$1, plan_status='active', credits_balance=$2, whop_customer_id='cus_1'", [
    tier, credits,
  ]);

before(async () => {
  db = await createBillingDb();
});
after(() => db.close());
beforeEach(async () => {
  modelRuns = 0;
  await db.exec("truncate credit_reservations, credit_ledger; delete from profiles;");
  await db.query("insert into profiles (id, clerk_id) values (gen_random_uuid(), $1)", [USER]);
});

describe("runMeteredUpgrade", () => {
  it("charges, runs, settles and reports the new balance", async () => {
    const reply = await upgrade();
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, {
      success: true, rewritten: "better", model: "m", path: "legacy",
      creditsBalance: 49, requestId: "req-00001",
    });
    assert.deepEqual(await statuses(), ["settled"]);
  });

  it("gives the credit back when there was nothing to improve", async () => {
    const reply = await upgrade({ runModel: async () => ({ ...success, charge: false }) });
    assert.equal(reply.status, 200);
    assert.deepEqual([reply.cost, reply.body.rewritten, reply.body.creditsBalance], [0, "better", 50]);
    assert.equal(await balance(), 50);
    assert.deepEqual(await statuses(), ["refunded"]);
  });

  it("refuses a prompt over the plan's limit before taking credits", async () => {
    const free = await upgrade({}, { inputTokens: 701 });
    assert.deepEqual([free.status, free.body.code, free.body.maxInputTokens], [413, "PROMPT_TOO_LONG", 700]);
    assert.equal(modelRuns, 0);
    assert.equal(await balance(), 50);
    assert.deepEqual(await statuses(), []);

    await setPlan("plus", 500);
    let limit = 0;
    const plus = await upgrade(
      { runModel: async (_deadline, slot) => ((limit = slot.maxInputTokens), success) },
      { inputTokens: 701, mode: "advanced" }
    );
    assert.deepEqual([plus.status, limit], [200, 3000]);
  });

  it("returns the first result for a retry, without a second charge or model call", async () => {
    await upgrade();
    const again = await upgrade();
    assert.equal(again.status, 200);
    assert.equal(again.body.rewritten, "better");
    assert.equal(again.body.creditsBalance, 49);
    assert.equal(modelRuns, 1);
    assert.equal(await balance(), 49);
  });

  it("makes a retry wait for the run that is still going", async () => {
    let finish!: (o: ModelOutcome) => void;
    let started!: () => void;
    const running = new Promise<void>((r) => (started = r));
    const first = upgrade({
      runModel: () => {
        started();
        return new Promise((r) => (finish = r));
      },
    });
    await running;
    let polls = 0;
    const second = await upgrade({
      sleep: async () => {
        if (++polls === 2) {
          finish(success);
          await first;
        }
      },
    });
    assert.equal(second.status, 200);
    assert.equal(second.body.rewritten, "better");
    assert.equal(modelRuns, 1);
    assert.equal(await balance(), 49);
  });

  it("stops waiting for a running request when time is short", async () => {
    await rpc("reserve_credits", {
      p_clerk_id: USER, p_request_id: "other", p_request_hash: "x", p_mode: "quick",
      p_cost: 1, p_user_limit: 2, p_global_limit: 9,
    }, 0);
    await db.query(
      "update credit_reservations set request_id='req-00001', request_hash=encode(sha256(convert_to($1,'utf8')),'hex')",
      [JSON.stringify(["quick", { text: "hi" }])]
    );
    const reply = await upgrade({}, { startedAt: Date.now() - (WORK_DEADLINE_MS - MIN_WORK_MS - 500) });
    assert.equal(reply.status, 429);
    assert.equal(reply.body.code, "REQUEST_IN_PROGRESS");
    assert.equal(reply.retryAfterSeconds, 5);
    assert.equal(modelRuns, 0);
  });

  it("refunds a failed call and lets the same request try again", async () => {
    const failed = await upgrade({
      runModel: async () => ({
        ok: false, status: 429, code: "PROVIDER_RATE_LIMITED", message: "Busy.", retryAfterSeconds: 7,
      }),
    });
    assert.equal(failed.status, 429);
    assert.equal(failed.body.retryAfter, 7);
    assert.match(String(failed.body.message), /refunded/);
    assert.equal(await balance(), 50);
    assert.equal((await upgrade()).status, 200);
    assert.deepEqual(await statuses(), ["refunded", "settled"]);
  });

  it("refunds when the model code throws", async () => {
    const reply = await upgrade({ runModel: async () => { throw new Error("boom"); } });
    assert.equal(reply.status, 500);
    assert.doesNotMatch(JSON.stringify(reply.body), /boom/);
    assert.equal(await balance(), 50);
  });

  it("does not present our own provider account problems as the user's", async () => {
    for (const status of [401, 402, 403]) {
      const reply = await upgrade({
        runModel: async () => ({ ok: false, status, code: "X", message: "m" }),
      });
      assert.equal(reply.status, 503);
    }
  });

  it("retries a failed refund, and leaves the row for the sweeper if both fail", async () => {
    const failing = (times: number): UpgradeDeps["rpc"] => {
      let left = times;
      return (fn, params, ms) =>
        fn === "refund_reservation" && left-- > 0
          ? Promise.resolve({ data: null, error: { message: "down" } })
          : rpc(fn, params, ms);
    };
    const runModel = async (): Promise<ModelOutcome> => ({ ok: false, status: 502, code: "X", message: "m" });
    await upgrade({ rpc: failing(1), runModel });
    assert.equal(await balance(), 50);

    const stuck = await upgrade({ rpc: failing(2), runModel });
    assert.match(String(stuck.body.message), /within a few minutes/);
    assert.equal(await balance(), 49);
    await db.query("update credit_reservations set created_at = now() - interval '6 minutes' where status='reserved'");
    await db.query("select sweep_reservations()");
    assert.equal(await balance(), 50);
  });

  it("still delivers the result when settling fails", async () => {
    const reply = await upgrade({
      rpc: (fn, params, ms) =>
        fn === "settle_reservation" ? Promise.reject(new Error("down")) : rpc(fn, params, ms),
    });
    assert.equal(reply.status, 200);
    assert.equal(reply.body.rewritten, "better");
  });

  it("does not charge when little time is left, the profile is unreadable, or the database errors", async () => {
    const late = await upgrade({}, { startedAt: Date.now() - (WORK_DEADLINE_MS - MIN_WORK_MS + 100) });
    assert.equal(late.body.code, "SLOW_START");
    const unread = await upgrade({ loadProfile: async () => null });
    assert.equal(unread.body.code, "PROFILE_UNAVAILABLE");
    const down = await upgrade({ rpc: async () => ({ data: null, error: { message: "secret" } }) });
    assert.equal(down.body.code, "DB_ERROR");
    assert.doesNotMatch(JSON.stringify(down.body), /secret/);
    assert.equal(modelRuns, 0);
    assert.equal(await balance(), 50);
  });

  it("returns 402 with the balance when credits run out", async () => {
    await db.query("update profiles set credits_balance=0");
    const reply = await upgrade();
    assert.equal(reply.status, 402);
    assert.equal(reply.body.balance, 0);
    assert.equal(reply.body.required, 1);
  });

  it("lets a cancelled subscriber keep using Quick, but not paid modes", async () => {
    await setPlan("max", 500);
    const paid = await upgrade({ checkWhopAccess: async () => false }, { mode: "max" });
    assert.equal(paid.status, 403);
    assert.equal(paid.body.code, "SUBSCRIPTION_INACTIVE");
    const quick = await upgrade({ checkWhopAccess: async () => { throw new Error("not expected"); } });
    assert.equal(quick.status, 200);
  });

  it("keeps the stored plan when Whop is unreachable", async () => {
    await setPlan("max", 500);
    const reply = await upgrade(
      { checkWhopAccess: async () => { throw new Error("down"); } },
      { mode: "max" }
    );
    assert.equal(reply.status, 200);
    assert.equal(await balance(), 490);
  });

  it("opens Advanced on Free, locks Max and never charges admins", async () => {
    const max = await upgrade({}, { mode: "max" });
    assert.match(String(max.body.message), /requires Ultra/);
    assert.equal(max.body.requiredTier, "max");
    const admin = await upgrade({ isAdmin: async () => true }, { mode: "max" });
    assert.equal(admin.status, 200);
    assert.equal(await balance(), 50);
    const advanced = await upgrade({}, { mode: "advanced", requestId: "req-advanced" });
    assert.equal(advanced.status, 200);
    assert.equal(await balance(), 45);
  });

  it("limits upgrades running at once for one user", async () => {
    const finish: Array<(o: ModelOutcome) => void> = [];
    const hold = { runModel: () => new Promise<ModelOutcome>((r) => finish.push(r)) };
    const a = upgrade(hold, { requestId: "req-a" });
    const b = upgrade(hold, { requestId: "req-b" });
    while (finish.length < 2) await new Promise((r) => setTimeout(r, 5));
    const c = await upgrade({}, { requestId: "req-c" });
    assert.equal(c.status, 429);
    assert.equal(c.body.code, "TOO_MANY_ACTIVE");
    finish.forEach((f) => f(success));
    await Promise.all([a, b]);
    assert.equal(await balance(), 48);
  });

  it("reads the overall limit from the environment", () => {
    assert.equal(globalConcurrency({}), 50);
    assert.equal(globalConcurrency({ MAX_CONCURRENT_UPGRADES: "7" }), 7);
    assert.equal(globalConcurrency({ MAX_CONCURRENT_UPGRADES: "0" }), 50);
    assert.equal(globalConcurrency({ MAX_CONCURRENT_UPGRADES: "lots" }), 50);
  });
});
