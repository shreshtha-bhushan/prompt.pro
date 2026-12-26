import { it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// The route, with stand-ins for sign-in, rate limit, CORS and database
let dbError: { message: string } | null = null;
let rows: Record<string, unknown>[] = [];
const query = () => {
  const filters: [string, unknown][] = [];
  let deleting = false;
  const matches = (row: Record<string, unknown>) => filters.every(([column, value]) => row[column] === value);
  const q: Record<string, unknown> = {
    then: (done: (r: unknown) => void) => {
      if (deleting && !dbError) rows = rows.filter((row) => !matches(row));
      done({ data: dbError ? null : [], error: dbError });
    },
  };
  for (const step of ["select", "order", "limit"]) q[step] = () => q;
  q.delete = () => ((deleting = true), q);
  q.eq = (column: string, value: unknown) => (filters.push([column, value]), q);
  return q;
};
Object.assign(globalThis, { syncRouteDb: { from: query } });

const stubs: Record<string, string> = {
  "next/server": "export const NextResponse = { json: (body, init) => Response.json(body, init) };",
  "@/lib/auth-resolver": "export const resolveAuthUserId = async () => 'user_1';",
  "@/lib/supabase/admin": "export const getAdminClient = () => globalThis.syncRouteDb;",
  "@/lib/ratelimit": "export const rateLimit = async () => ({ success: true }); export const buildRateLimitResponse = () => null;",
  "@/lib/cors": "export const getCorsHeaders = () => ({}); export const handleOptions = () => null;",
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/validations/api") return next(new URL("../validations/api.ts", import.meta.url).href, context);
    const stub = stubs[specifier];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(specifier, context);
  },
});
const { GET, POST } = await import("../../app/api/extension/sync/route.ts");

const ID = "00000000-0000-4000-8000-000000000001";
const post = (id: string) =>
  POST(new Request("https://x.test", { method: "POST", body: JSON.stringify({ action: "deleteLibrary", id }) }) as never);

it("reports a deletion the database turned down, and one without an account id", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal((await post(ID)).status, 200);
  assert.equal((await post("lib_1")).status, 400);
  dbError = { message: "down" };
  assert.equal((await post(ID)).status, 500);
});

it("deletes a saved prompt, never a context note that has its id", async () => {
  dbError = null;
  const row = { id: ID, user_id: "user_1" };
  rows = [{ ...row, type: "context" }];
  await post(ID);
  assert.equal(rows.length, 1);
  rows = [{ ...row, type: "snippet" }];
  await post(ID);
  assert.equal(rows.length, 0);
});

it("does not answer with an empty library when the saved prompts can't be read", async (t) => {
  t.mock.method(console, "error", () => {});
  dbError = { message: "down" };
  assert.equal((await GET(new Request("https://x.test") as never)).status, 500);
});
