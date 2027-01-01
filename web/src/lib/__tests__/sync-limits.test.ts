/** The extension's two routes against the real tables and rules: the limits of a plan, and accounts with more than 1,000 items. */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { openCloud, type Cloud } from "../dashboard/__tests__/cloud.ts";

const holder: { client?: unknown; buckets: string[] } = { buckets: [] };
Object.assign(globalThis, { syncLimits: holder });
const stubs: Record<string, string> = {
  "next/server": "export const NextResponse = { json: (body, init) => Response.json(body, init) };",
  "@/lib/auth-resolver": "export const resolveAuthUserId = async () => 'user_1';",
  "@/lib/supabase/admin": "export const getAdminClient = () => globalThis.syncLimits.client;",
  "@/lib/ratelimit": "export const rateLimit = async (type) => (globalThis.syncLimits.buckets.push(type), { success: true }); export const buildRateLimitResponse = () => null;",
  "@/lib/cors": "export const getCorsHeaders = () => ({}); export const handleOptions = () => null;",
};
registerHooks({
  resolve(specifier, context, next) {
    const stub = stubs[specifier];
    if (stub) return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
    return next(specifier.startsWith("@/lib/") ? new URL(`../${specifier.slice(6)}.ts`, import.meta.url).href : specifier, context);
  },
});
const sync = await import("../../app/api/extension/sync/route.ts");
const context = await import("../../app/api/extension/context/route.ts");

const ID = "00000000-0000-4000-8000-000000000001";
describe("the extension's routes", () => {
  let cloud: Cloud;
  before(async () => { cloud = await openCloud(); holder.client = cloud.server(); });
  after(() => cloud.close());
  beforeEach(async () => { await cloud.db.query("delete from snippets"); await cloud.db.query("delete from projects"); await cloud.db.query("delete from optimization_logs"); await plan("free"); holder.buckets = []; });

  const plan = (tier: string) => cloud.addUser("user_1", { plan: tier });
  const fill = (type: string, n: number, content = "c") => cloud.db.query("insert into snippets (user_id, title, content, type) select 'user_1', 'old ' || i, $2, $1 from generate_series(1, $3::int) i", [type, content, n]);
  const held = async (type: string) => (await cloud.db.query<{ n: number }>("select count(*)::int n from snippets where type = $1", [type])).rows[0].n;
  const send = async (route: typeof sync | typeof context, body: unknown) => {
    const answer = await route.POST(new Request("https://x.test", { method: "POST", body: JSON.stringify(body) }) as never);
    return { status: answer.status, body: await answer.json() };
  };
  const read = async (route: typeof sync | typeof context, from: string) => {
    const answer = await route.GET(new Request(`https://x.test/?after=${from}`) as never);
    return { status: answer.status, body: await answer.json() };
  };
  const readAll = async (route: typeof sync | typeof context) => {
    const pages = [];
    for (let from: string | null = ""; from !== null; from = pages.at(-1).next) {
      pages.push((await read(route, from)).body);
      assert.ok("next" in pages.at(-1) && pages.length < 100, "a page that does not say where the next one starts");
    }
    return pages;
  };

  it("refuses one prompt or note too many, and says that it is the plan", async () => {
    await fill("snippet", 25);
    await fill("context", 15);
    const no = { status: 409, code: "PLAN_LIMIT" };
    const answer = async (route: typeof sync | typeof context, body: unknown) => { const a = await send(route, body); return { status: a.status, code: a.body.code }; };
    assert.deepEqual(await answer(sync, { action: "saveLibrary", title: "t", text: "x" }), no);
    assert.deepEqual(await answer(sync, { action: "addContext", title: "t", content: "x" }), no);
    assert.deepEqual(await answer(context, { action: "saveBlock", id: ID, title: "t", content: "x", projectId: null }), no);
    assert.deepEqual([await held("snippet"), await held("context")], [25, 15]);
  });

  it("an import saves the upgrades and what fits, and says which prompts and notes did not", async () => {
    await fill("snippet", 24);
    await fill("context", 15);
    const { status, body } = await send(sync, { action: "bulkMerge", history: [{ text: "upgrade" }], library: [{ title: "a", text: "1" }, { title: "b", text: "2" }], contextBlocks: [{ title: "n", content: "3" }] });
    assert.deepEqual([status, body], [200, { success: true, notSaved: { library: [1], contextBlocks: [0] } }]);
    assert.deepEqual([await held("snippet"), await held("context")], [25, 15]);
    assert.equal((await cloud.db.query("select 1 from optimization_logs")).rows.length, 1);
  });

  it("an import knows the 1,001st prompt, and the 1,001st upgrade, and adds neither twice", async () => {
    await plan("max");
    await fill("snippet", 1200);
    await cloud.db.query("insert into optimization_logs (user_id, original_prompt, upgraded_prompt, site, created_at) select 'user_1', 'o', 'up ' || i, 'claude', now() - (1200 - i) * interval '1 minute' from generate_series(1, 1200) i");
    await send(sync, { action: "bulkMerge", library: [{ title: "old 1", text: "c" }, { title: "old 1200", text: "c" }], history: [{ text: "up 1200" }] });
    assert.equal(await held("snippet"), 1200);
    assert.equal((await cloud.db.query("select 1 from optimization_logs")).rows.length, 1200);
  });

  it("works as before while the database has no limits yet", async () => {
    await cloud.db.query("alter function public.add_snippets(text, jsonb) rename to add_snippets_later");
    const { body } = await send(sync, { action: "bulkMerge", library: [{ title: "a", text: "1" }] });
    await cloud.db.query("alter function public.add_snippets_later(text, jsonb) rename to add_snippets");
    assert.deepEqual(body, { success: true, notSaved: { library: [], contextBlocks: [] } });
    assert.equal(await held("snippet"), 1);
  });

  it("sends every prompt of a large account, each once, page after page", async () => {
    await plan("max");
    await fill("snippet", 2300);
    await fill("context", 30);
    await cloud.db.query("insert into optimization_logs (user_id, original_prompt, upgraded_prompt) values ('user_1', 'a', 'b')");
    const pages = await readAll(sync);
    const all = pages.flatMap((page) => page.library);
    assert.deepEqual([all.length, new Set(all.map((p) => p.id)).size], [2300, 2300]);
    assert.ok(all.every((p) => p.title.startsWith("old ") && p.text === "c" && p.createdAt));
    assert.equal(pages[0].history.length, 1);
    assert.ok(Array.isArray(pages[0].activity));
    assert.ok(pages.slice(1).every((page) => !("history" in page) && !("activity" in page)));
  });

  it("sends every note and project of a large account", async () => {
    await plan("max");
    await fill("context", 2300);
    await fill("snippet", 30);
    await cloud.db.query("insert into projects (user_id, name) select 'user_1', 'p' || i from generate_series(1, 1100) i");
    const pages = await readAll(context);
    assert.equal(new Set(pages.flatMap((page) => page.blocks).map((b) => b.id)).size, 2300);
    assert.equal(pages[0].projects.length, 1100);
    assert.ok(pages.slice(1).every((page) => !("projects" in page)));
  });

  it("keeps every page under what the host can send, also with the longest notes", async () => {
    await plan("max");
    await fill("context", 260, "é".repeat(20000));
    const pages = await readAll(context);
    assert.ok(pages.every((page) => Buffer.byteLength(JSON.stringify(page)) < 4_000_000));
    assert.equal(new Set(pages.flatMap((page) => page.blocks).map((b) => b.id)).size, 260);
  });

  it("counts later pages apart from the other requests, and refuses a place that is none", async () => {
    await read(sync, "");
    await read(sync, ID);
    await read(context, ID);
    assert.deepEqual(holder.buckets, ["sync", "syncPage", "syncPage"]);
    assert.equal((await read(sync, "x")).status, 400);
    assert.equal((await read(context, "x")).status, 400);
  });
});
