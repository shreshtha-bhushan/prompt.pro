import { it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// The route, with stand-ins for sign-in, rate limit, CORS and database
let dbError: { message: string } | null = null;
let badTable = ""; // only this one fails
let badColumns = ""; // only the query for these columns fails
let rows: Record<string, unknown>[] = [];
const query = (table: string) => {
  const filters: [string, unknown[]][] = [];
  let deleting = false;
  let columns = "";
  let since = "";
  let most = Infinity;
  const matches = (row: Record<string, unknown>) => filters.every(([column, values]) => values.includes(row[column])) && (!since || String(row.created_at) >= since);
  const q: Record<string, unknown> = {
    then: (done: (r: unknown) => void) => {
      const found = rows.filter(matches);
      if (deleting && !dbError) rows = rows.filter((row) => !matches(row));
      const error = table === badTable || (badColumns && columns === badColumns) ? { message: "down" } : dbError;
      done({ data: error ? null : found.slice(0, most), error });
    },
  };
  q.order = () => q;
  q.select = (names: string) => ((columns = names), q);
  q.limit = (n: number) => ((most = n), q);
  q.gte = (_column: string, value: string) => ((since = value), q);
  q.delete = () => ((deleting = true), q);
  q.eq = (column: string, value: unknown) => (filters.push([column, [value]]), q);
  q.in = (column: string, values: unknown[]) => (filters.push([column, values]), q);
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
const send = (body: Record<string, unknown>) =>
  POST(new Request("https://x.test", { method: "POST", body: JSON.stringify(body) }) as never);
const post = (id: string) => send({ action: "deleteLibrary", id });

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

it("deletes one history item by its id, and every copy of it by its words", async () => {
  dbError = null;
  const id = (n: number) => ID.replace(/1$/, String(n));
  const log = (n: number, upgraded_prompt: string, user_id = "user_1") => ({ id: id(n), user_id, upgraded_prompt });
  const left = async (item: Record<string, unknown>) => {
    rows = [log(1, "a"), log(2, "a"), log(3, "b"), log(4, "a", "user_2")];
    assert.equal((await send({ action: "deleteHistory", ...item })).status, 200);
    return rows.map((row) => row.id);
  };
  assert.deepEqual(await left({ id: id(1) }), [id(2), id(3), id(4)]); // older extensions send only the id
  assert.deepEqual(await left({ text: "a" }), [id(3), id(4)]);
  assert.deepEqual(await left({ id: id(3), text: "a" }), [id(4)]);
  assert.deepEqual(await left({ id: id(4), text: "gone" }), [id(1), id(2), id(3), id(4)]); // another account's
});

it("reports a history deletion the database turned down, and one that names nothing", async (t) => {
  t.mock.method(console, "error", () => {});
  dbError = null;
  assert.equal((await send({ action: "deleteHistory" })).status, 400);
  assert.equal((await send({ action: "deleteHistory", id: "h_1" })).status, 400);
  dbError = { message: "down" };
  assert.equal((await send({ action: "deleteHistory", id: ID })).status, 500);
  assert.equal((await send({ action: "deleteHistory", text: "a" })).status, 500);
});

it("does not answer with an empty list when the prompts or the history can't be read", async (t) => {
  t.mock.method(console, "error", () => {});
  dbError = null;
  rows = [];
  for (const [table, status] of [["", 200], ["snippets", 500], ["optimization_logs", 500]] as const) {
    badTable = table;
    assert.equal((await GET(new Request("https://x.test") as never)).status, status, table);
  }
  badTable = "";
});

const get = async () => (await GET(new Request("https://x.test") as never)).json();
const DAY = 864e5;
const logAt = (ms: number, n: number) => ({ id: String(n), user_id: "user_1", original_prompt: "a", upgraded_prompt: `b${n}`, score_before: 1, score_after: 2, site: "Claude", strategy: "enhance", created_at: new Date(ms).toISOString() });

it("sends when the upgrades of the last 13 weeks were, with the rest as it was", async () => {
  dbError = null;
  const now = Date.now();
  const times = [now - 1000, now - 40 * DAY, now - 90 * DAY];
  rows = [...times, now - 120 * DAY].map(logAt);
  const { activity, ...rest } = await get();
  assert.deepEqual(activity, times);
  assert.deepEqual(Object.keys(rest), ["success", "history", "library", "contextBlocks"]);
  assert.equal(rest.history.length, 4);
  assert.deepEqual(rest.history[0], { id: "0", text: "b0", score: 2, originalText: "a", scoreBefore: 1, site: "Claude", strategy: "enhance", createdAt: new Date(times[0]).toISOString() });
});

it("sends at most 1,000 times, and nobody else's", async () => {
  rows = Array.from({ length: 1200 }, (_, n) => logAt(Date.now() - n * 1000, n));
  rows.push({ ...logAt(Date.now(), 5000), user_id: "user_2" });
  const { activity, history } = await get();
  assert.deepEqual([activity.length, history.length], [1000, 50]);
});

it("still syncs when only the times can't be read", async (t) => {
  t.mock.method(console, "error", () => {});
  rows = [logAt(Date.now(), 1)];
  badColumns = "created_at";
  const answer = await get();
  badColumns = "";
  assert.equal(answer.success, true);
  assert.equal(answer.history.length, 1);
  assert.equal("activity" in answer, false);
});

it("reports a cleared history the database turned down", async (t) => {
  t.mock.method(console, "error", () => {});
  dbError = null;
  assert.equal((await send({ action: "clearHistory" })).status, 200);
  dbError = { message: "down" };
  assert.equal((await send({ action: "clearHistory" })).status, 500);
  dbError = null;
});
