import { beforeEach, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// The route, with stand-ins for sign-in, CORS and database
type Answer = { data: unknown; error: { message: string } | null };
let answer: Answer;
let calls: string[] = [];
Object.assign(globalThis, {
  pruneRouteDb: {
    rpc: async (name: string, args: unknown) => (calls.push(`${name} ${JSON.stringify(args)}`), answer),
    from: (table: string) => {
      calls.push(`from ${table}`);
      const q = { delete: () => q, lt: async () => ({ count: 7, error: null }) };
      return q;
    },
  },
});

const stubs: Record<string, string> = {
  "next/server": "export const NextResponse = { json: (body, init) => Response.json(body, init) };",
  "@clerk/nextjs/server": "export const auth = async () => ({ userId: null }); export const clerkClient = async () => null;",
  "@/lib/supabase/admin": "export const getAdminClient = () => globalThis.pruneRouteDb;",
  "@/lib/roles": "export const getRole = () => 'user';",
  "@/lib/cors": "export const getCorsHeaders = () => ({}); export const handleOptions = () => null;",
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/plans") return next(new URL("../plans.ts", import.meta.url).href, context);
    const stub = stubs[specifier];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(specifier, context);
  },
});
process.env.CRON_SECRET = "test-secret";
const { GET } = await import("../../app/api/admin/prune-logs/route.ts");
const run = (secret = "test-secret") =>
  GET(new Request("https://x.test", { headers: { authorization: `Bearer ${secret}` } }) as never);

beforeEach(() => {
  calls = [];
  answer = { data: 3, error: null };
});

it("runs the database's own clean-up and says how many it deleted", async () => {
  const response = await run();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).prunedCount, 3);
  assert.deepEqual(calls, ['cleanup_old_optimization_logs {"days_threshold":180}']);
});

it("deletes nothing itself when that fails, because it doesn't know who is on Ultra", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const bad of [{ data: null, error: { message: "down" } }, { data: null, error: null }]) {
    calls = [];
    answer = bad;
    assert.equal((await run()).status, 500);
    assert.deepEqual(calls, ['cleanup_old_optimization_logs {"days_threshold":180}']);
  }
});

it("refuses a request without the secret", async () => {
  assert.equal((await run("wrong")).status, 403);
  assert.deepEqual(calls, []);
});
