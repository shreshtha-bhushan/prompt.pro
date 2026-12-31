import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { openCloud, type Cloud } from "./cloud.ts";
import { clearUpgrades, dayRange, deleteUpgrade, lastDays, mergeRows, nextPage, oneUpgrade, renew, siteName, strategyName, type Asked, type Upgrade } from "../rows.ts";

const row = (id: string, text = "") => ({ id, text });
const ids = (rows: { id: string }[]) => rows.map((r) => r.id).join("");
const NONE = new Set<string>();

describe("rows that change while they are shown", () => {
  const shown = ["a", "b", "c", "d"].map((id) => row(id));
  it("new rows go on top, the others keep their order", () => assert.equal(ids(mergeRows(shown, [row("n"), row("a"), row("b")], NONE)), "nabcd"));
  it("a hidden row never shows, whether it was there or is new", () => assert.equal(ids(mergeRows(shown, [row("n"), row("a"), row("b")], new Set(["n", "b"]))), "acd"));
  it("a changed row is replaced where it stands", () => assert.equal(mergeRows(shown, [row("a"), row("b", "new")], NONE)[1].text, "new"));
  it("a row deleted elsewhere goes, and rows that were not asked about stay", () => assert.equal(ids(mergeRows(shown, [row("a"), row("c")], NONE)), "acd"));
  it("when a deleted row makes room, the older row that moves up goes to the end, not on top", () => {
    assert.equal(ids(mergeRows([row("a"), row("b"), row("c")], [row("a"), row("c"), row("z")], NONE)), "acz");
    assert.equal(ids(renew({ rows: [row("a"), row("b"), row("c")], more: true }, { rows: [row("n"), row("a"), row("c")], more: true }).rows), "nac");
  });
  it("without news nothing changes", () => assert.equal(ids(mergeRows(shown, [], NONE)), "abcd"));
  it("the newest part keeps the older rows that were loaded, and whether there are more", () => {
    assert.deepEqual(renew({ rows: shown, more: false }, { rows: [row("n"), row("a")], more: true }), { rows: [row("n"), ...shown], more: false });
  });
  it("an answer with everything replaces everything", () => assert.equal(ids(renew({ rows: shown, more: true }, { rows: [row("a")], more: false }).rows), "a"));
  it("more news than one page starts again, without a gap in the middle", () => assert.deepEqual(renew({ rows: shown, more: false }, { rows: [row("x"), row("y")], more: true }), { rows: [row("x"), row("y")], more: true }));
});

describe("names", () => {
  for (const [stored, name] of [["chatgpt", "ChatGPT"], ["Claude", "Claude"], ["Dashboard (Manual)", "Studio"], ["dashboard", "Studio"], ["extension", "Extension"], ["deepseek", "DeepSeek"], ["poe", "Poe"], ["unknown", ""], [null, ""]] as const) {
    it(`${stored} is ${name || "left out"}`, () => assert.equal(siteName(stored), name));
  }
  for (const [stored, name] of [["role", "Expert"], ["enhance", "Enhance"], ["cot", "Chain of thought"], ["fewshot", "Examples"], ["other", ""], [null, ""]] as const) {
    it(`strategy ${stored} is ${name || "left out"}`, () => assert.equal(strategyName(stored), name));
  }
});

describe("a day in the user's own time zone", () => {
  it("starts and ends at their midnight, also when the clocks change", () => {
    const { from, to } = dayRange("2026-12-28")!;
    assert.equal(new Date(from).getTime(), new Date(2026, 11, 28).getTime());
    assert.equal(new Date(to).getTime(), new Date(2026, 11, 29).getTime());
  });
  for (const wrong of [null, "", "2026-13-01", "2026-02-31", "today", "2026-1-1"]) it(`${wrong} is no day`, () => assert.equal(dayRange(wrong), null));
});

describe("the last days", () => {
  const now = new Date(2026, 11, 28, 15).getTime();
  it("today is from this midnight to the next, and 7 days have today in them", () => {
    assert.deepEqual(lastDays(1, now), { from: new Date(2026, 11, 28).toISOString(), to: new Date(2026, 11, 29).toISOString() });
    assert.equal(lastDays(7, now).from, new Date(2026, 11, 22).toISOString());
  });
});

describe("history, page by page", () => {
  let cloud: Cloud;
  before(async () => { cloud = await openCloud(); });
  after(() => cloud.close());
  beforeEach(async () => { await cloud.db.query("delete from snippets"); await cloud.db.query("delete from optimization_logs"); cloud.requests.length = 0; cloud.failing = () => 0; });
  const add = (values: Partial<Upgrade> & { user?: string } = {}) => cloud.db.query<{ id: string }>(
    "insert into optimization_logs (user_id, site, strategy, original_prompt, upgraded_prompt, score_before, score_after, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
    [values.user ?? "u1", values.site ?? "chatgpt", values.strategy ?? "enhance", values.original_prompt ?? "text", values.upgraded_prompt ?? "better", values.score_before ?? null, values.score_after ?? null, values.created_at ?? "2026-12-28T10:00:00.123456Z"]).then((r) => r.rows[0].id);
  const page = (asked: Asked = {}) => nextPage(cloud.as("u1"), "u1", asked);
  const all = async (asked: Asked = {}) => {
    const rows: Upgrade[] = [];
    for (let more = true, n = 0; more; n++) {
      assert.ok(n < 20, "it never ends");
      const next = await page({ ...asked, after: rows.at(-1) });
      rows.push(...next.rows);
      more = next.more;
    }
    return rows;
  };
  const texts = (rows: Upgrade[]) => rows.map((r) => r.original_prompt);

  it("250 upgrades of the same moment are each listed once", async () => {
    await cloud.db.query("insert into optimization_logs (user_id, original_prompt, created_at) select 'u1', 'text ' || n, '2026-12-28T10:00:00.123456Z' from generate_series(1, 250) n");
    const rows = await all();
    assert.equal(rows.length, 250);
    assert.equal(new Set(rows.map((r) => r.id)).size, 250);
  });
  it("a new upgrade between two pages shifts nothing", async () => {
    for (let n = 1; n <= 5; n++) await add({ original_prompt: String(n), created_at: `2026-12-2${n}T10:00:00.5Z` });
    const first = await page({ size: 2 });
    await add({ original_prompt: "new", created_at: "2026-12-30T10:00:00Z" });
    const second = await page({ size: 2, after: first.rows.at(-1) });
    assert.deepEqual([...texts(first.rows), ...texts(second.rows)], ["5", "4", "3", "2"]);
    assert.deepEqual([first.more, second.more, (await page({ size: 2, after: second.rows.at(-1) })).more], [true, true, false]);
  });
  it("words are found in the original and in the upgraded text, as they are typed, and each upgrade once", async () => {
    await add({ original_prompt: "100% menu", upgraded_prompt: "100% menu" });
    await add({ original_prompt: "x", upgraded_prompt: 'the 100% "best", (a) menu', created_at: "2026-12-27T10:00:00Z" });
    await add({ original_prompt: "100 menus" });
    assert.deepEqual(texts(await all({ query: "100%" })), ["100% menu", "x"]);
    assert.deepEqual(texts(await all({ query: '"best", (a)' })), ["x"]);
    assert.deepEqual(texts(await all({ query: "100%", size: 1 })), ["100% menu", "x"]);
  });
  it("one site, one day, one person", async () => {
    await add({ original_prompt: "studio", site: "Dashboard (Manual)" });
    await add({ original_prompt: "claude", site: "claude" });
    await add({ original_prompt: "earlier", site: "claude", created_at: "2026-12-20T10:00:00Z" });
    await add({ original_prompt: "someone else", user: "u2" });
    assert.deepEqual(texts(await all({ site: "studio" })), ["studio"]);
    assert.deepEqual(texts(await all({ site: "claude" })), ["claude", "earlier"]);
    assert.deepEqual(texts(await all({ site: "claude", day: { from: "2026-12-20T00:00:00Z", to: "2026-12-21T00:00:00Z" } })), ["earlier"]);
  });
  it("the biggest improvement first, without those that have no score, and since when", async () => {
    await add({ original_prompt: "+10", score_before: 60, score_after: 70, created_at: "2026-12-01T10:00:00Z" });
    await add({ original_prompt: "+50", score_before: 40, score_after: 90, created_at: "2026-12-02T10:00:00Z" });
    await add({ original_prompt: "none", created_at: "2026-11-01T10:00:00Z" });
    await add({ original_prompt: "half", score_after: 99 });
    await add({ original_prompt: "+10 newer", score_before: 60, score_after: 70, created_at: "2026-12-03T10:00:00Z" });
    const { rows, more, since } = await page({ sort: "jump" });
    assert.deepEqual(texts(rows), ["+50", "+10 newer", "+10"]);
    assert.equal(more, false);
    assert.equal(new Date(since!).getTime(), Date.parse("2026-12-01T10:00:00Z"));
    assert.deepEqual(texts(await all({ sort: "jump", size: 1 })), ["+50", "+10 newer", "+10"]);
  });
  it("the oldest first, page after page, also at the same moment", async () => {
    for (let n = 1; n <= 5; n++) await add({ original_prompt: String(n), created_at: n < 4 ? "2026-12-21T10:00:00.5Z" : `2026-12-2${n}T10:00:00.5Z` });
    const rows = await all({ sort: "old", size: 2 });
    assert.equal(new Set(rows.map((r) => r.id)).size, 5);
    assert.deepEqual(texts(rows).slice(3), ["4", "5"]);
    assert.deepEqual(texts(await all({ sort: "old", size: 2, query: "text" })), []);
  });
  it("the highest score first, page after page, without those that have none", async () => {
    await add({ original_prompt: "80", score_before: 70, score_after: 80, created_at: "2026-12-01T10:00:00Z" });
    await add({ original_prompt: "95", score_before: 94, score_after: 95, created_at: "2026-11-01T10:00:00Z" });
    await add({ original_prompt: "none" });
    await add({ original_prompt: "80 newer", score_before: 10, score_after: 80, created_at: "2026-12-02T10:00:00Z" });
    assert.deepEqual(texts(await all({ sort: "score", size: 1 })), ["95", "80 newer", "80"]);
    assert.deepEqual(texts(await all({ sort: "score", size: 1, query: "80" })), ["80 newer", "80"]);
  });
  it("one strategy", async () => {
    await add({ original_prompt: "short", strategy: "concise" });
    await add({ original_prompt: "long", strategy: "elaborate" });
    assert.deepEqual(texts(await all({ strategy: "concise" })), ["short"]);
    assert.deepEqual(texts(await all({ strategy: "elaborate", sort: "jump" })), []);
  });
  it("it sorts the newest 1,000", async () => {
    await cloud.db.query("insert into optimization_logs (user_id, original_prompt, score_before, score_after, created_at) select 'u1', n::text, 50, 50 + n % 40, '2026-12-28T10:00:00Z'::timestamptz - n * interval '1 hour' from generate_series(1, 1100) n");
    const rows = await all({ sort: "jump" });
    assert.equal(rows.length, 1000);
    assert.ok(Math.max(...rows.map((r) => Number(r.original_prompt))) === 1000);
  });
  it("a part that could not be read is no empty history", async () => {
    cloud.failing = () => 500;
    await assert.rejects(page());
    await assert.rejects(page({ sort: "jump" }));
  });
  it("one upgrade by its id, and null when it is gone, not mine, or no id at all", async () => {
    const mine = await add({ original_prompt: "mine" });
    const other = await add({ user: "u2" });
    const one = (id: string) => oneUpgrade(cloud.as("u1"), "u1", id);
    assert.equal((await one(mine))?.original_prompt, "mine");
    assert.equal(await one(other), null);
    assert.equal(await one("nonsense"), null);
    cloud.failing = () => 500;
    await assert.rejects(one(mine));
  });
  it("deletes one, or all of this person", async () => {
    const [a] = [await add(), await add(), await add({ user: "u2" })];
    assert.equal(await deleteUpgrade(cloud.as("u1"), "u1", a), true);
    assert.equal((await all()).length, 1);
    assert.equal(await clearUpgrades(cloud.as("u1"), "u1"), true);
    assert.deepEqual((await cloud.db.query("select user_id from optimization_logs")).rows, [{ user_id: "u2" }]);
    cloud.failing = () => 500;
    assert.equal(await deleteUpgrade(cloud.as("u1"), "u1", a), false);
    assert.equal(await clearUpgrades(cloud.as("u1"), "u1"), false);
  });
});
