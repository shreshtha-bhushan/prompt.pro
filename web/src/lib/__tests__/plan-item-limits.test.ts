/** The database itself keeps the limits of a plan: the dashboard writes to it directly, without a route of ours in between. */
import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createContextDb } from "./context-db.ts";
import { PLAN_CONFIG, type PlanTier } from "../plans.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Kind = "note" | "prompt";
const TYPE = { note: "context", prompt: "snippet" };
const LIMIT = { note: "contextBlocks", prompt: "savedPrompts" } as const;

describe("plan limits on notes and saved prompts", () => {
  let db: PGlite;
  before(async () => { db = await createContextDb(); });
  beforeEach(() => db.exec("truncate projects, snippets, profiles"));

  const plan = (user: string, tier: PlanTier) =>
    db.query("insert into profiles (clerk_id, plan_tier) values ($1, $2) on conflict (clerk_id) do update set plan_tier = $2", [user, tier]);
  const add = (user: string, kind: Kind, n = 1) => asUser(db, user, (tx) =>
    tx.query("insert into snippets (user_id, title, content, type) select $1, 't', i::text, $2 from generate_series(1, $3) i", [user, TYPE[kind], n]));
  /** As if it was there from before, on a larger plan */
  const have = async (user: string, kind: Kind, n: number) => { await plan(user, "max"); await add(user, kind, n); };
  const held = async (user: string) => (await db.query<{ n: number }>("select count(*)::int n from snippets where user_id = $1", [user])).rows[0].n;

  for (const tier of ["free", "plus"] as const) for (const kind of ["note", "prompt"] as const) {
    it(`${tier} holds exactly as many ${kind}s as the plan says`, async () => {
      const most = PLAN_CONFIG[tier][LIMIT[kind]];
      await plan("A", tier);
      await add("A", kind, most);
      await assert.rejects(add("A", kind), /PLAN_LIMIT/);
      assert.equal(await held("A"), most);
    });
  }

  it("has no limit on Ultra", async () => {
    await plan("A", "max");
    await add("A", "note", 1500);
    await add("A", "prompt", 1500);
    assert.equal(await held("A"), 3000);
  });

  it("gives an account without a profile the Free limits", async () => {
    await assert.rejects(add("A", "note", PLAN_CONFIG.free.contextBlocks + 1), /PLAN_LIMIT/);
  });

  it("counts notes and prompts apart, and every account apart", async () => {
    await add("A", "note", 15);
    await add("A", "prompt", 25);
    await add("B", "note", 15);
  });

  it("counts a prompt from before prompts had a type", async () => {
    await add("A", "prompt", 24);
    const old = () => db.query("insert into snippets (user_id, title, content, type) values ('A', 't', 'c', null)");
    await old();
    await assert.rejects(old(), /PLAN_LIMIT/);
  });

  it("after a move to a smaller plan everything stays and can be edited, moved and deleted, and nothing can be added until there is room", async () => {
    await have("A", "note", 17);
    await plan("A", "free");
    assert.equal(await held("A"), 17);
    await asUser(db, "A", async (tx) => {
      await tx.query("insert into projects (id, user_id, name) values ($1, 'A', 'Acme')", [id(1)]);
      const changed = await tx.query("update snippets set title = 'new', type = 'context', project_id = $1 where user_id = 'A'", [id(1)]);
      assert.equal(changed.affectedRows, 17);
    });
    const dropOne = () => asUser(db, "A", (tx) => tx.query("delete from snippets where id = (select id from snippets where user_id = 'A' limit 1)"));
    for (let left = 17; left > 15; left--) { await assert.rejects(add("A", "note"), /PLAN_LIMIT/); await dropOne(); }
    await assert.rejects(add("A", "note"), /PLAN_LIMIT/); // 15 of 15
    await dropOne();
    await add("A", "note");
  });

  it("does not let a prompt become one note too many", async () => {
    await add("A", "note", 15);
    await add("A", "prompt");
    await assert.rejects(asUser(db, "A", (tx) => tx.query("update snippets set type = 'context' where type = 'snippet'")), /PLAN_LIMIT/);
  });

  it("still says that an id is taken when the same save arrives twice at a full account", async () => {
    await add("A", "note", 14);
    const save = () => asUser(db, "A", (tx) => tx.query("insert into snippets (id, user_id, title, content, type) values ($1, 'A', 't', 'c', 'context')", [id(9)]));
    await save();
    await assert.rejects(save(), (e: { code?: string }) => e.code === "23505");
  });

  it("an admin has no limit, and only the server can make someone one", async () => {
    await plan("A", "free");
    await assert.rejects(asUser(db, "A", (tx) => tx.query("update profiles set is_admin = true")), /permission denied/);
    await db.query("update profiles set is_admin = true where clerk_id = 'A'");
    await add("A", "note", 300);
  });

  describe("add_snippets, for the server", () => {
    type Item = { title: string; content: string; type: string; id?: string };
    const note = (n: number, more: Partial<Item> = {}): Item => ({ title: `n${n}`, content: "c", type: "context", ...more });
    const send = async (items: Item[]) =>
      (await db.query<{ left: number[] }>("select public.add_snippets('A', $1) as left", [JSON.stringify(items)])).rows[0].left;

    it("saves what fits, in order, and answers which did not", async () => {
      await add("A", "note", 13);
      assert.deepEqual(await send([note(1), { ...note(1), type: "snippet" }, note(2), note(3), note(4)]), [3, 4]);
      const { rows } = await db.query<{ title: string }>("select title from snippets where title like 'n%' and type = 'context' order by title");
      assert.deepEqual(rows.map((r) => r.title), ["n1", "n2"]);
    });

    it("saves what is there already, or twice in the list, only once, and never calls it left out", async () => {
      await add("A", "note", 13);
      assert.deepEqual(await send([note(1), note(1), note(2)]), []);
      assert.deepEqual(await send([note(1), note(2), note(3)]), [2]);
      assert.equal(await held("A"), 15);
    });

    it("adds nothing to an account over its limit, and still takes the prompts", async () => {
      await have("A", "note", 17);
      await plan("A", "free");
      assert.deepEqual(await send([note(1), { ...note(1), type: "snippet" }]), [0]);
      assert.equal(await held("A"), 18);
    });

    it("is not for the browser", async () => {
      await assert.rejects(asUser(db, "A", (tx) => tx.query("select public.add_snippets('A', '[]')")), /permission denied/);
    });
  });
});
