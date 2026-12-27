import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createBillingDb } from "./billing-db.ts";

const root = new URL("../../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const id = (name: string) => `user_${name.padEnd(27, "0")}`;
const [ANN, BOB, ANN_NEW, BOB_NEW] = ["ann", "bob", "annNew", "bobNew"].map(id);
const PEOPLE = [
  { email: "ann@example.com", old: ANN, new: ANN_NEW },
  { email: "Bob@example.com", old: BOB, new: BOB_NEW },
];

/** The script as someone would run it: with the people filled in and the rehearsal line set. */
function script(people: object[], rehearsal = false): string {
  let sql = read("scripts/move-clerk-users.sql");
  for (const [from, to] of [
    [/'\[\n.*\n  \]'/, `'${JSON.stringify(people)}'`],
    [/rehearsal constant boolean := true/, `rehearsal constant boolean := ${rehearsal}`],
  ] as const) {
    assert.match(sql, from);
    sql = sql.replace(from, () => to);
  }
  return sql;
}

describe("moving people to new Clerk ids", () => {
  let db: PGlite;
  const dump = async () => {
    const out: Record<string, unknown[]> = {};
    for (const t of ["profiles", "projects", "snippets", "optimization_logs", "credit_ledger", "credit_reservations"])
      out[t] = (await db.query(`select * from ${t} order by id`)).rows;
    return out;
  };
  const profile = (clerkId: string, email: string) =>
    db.query("insert into profiles (id, email, clerk_id) values (gen_random_uuid(), $1, $2)", [email, clerkId]);

  beforeEach(async () => {
    db = await createBillingDb();
    await db.exec("alter table snippets add column title text, add column content text, add column type text");
    await db.exec(read("supabase/migrations/20261227074240_projects.sql"));
    for (const [user, email] of [[ANN, "ann@example.com"], [BOB, "bob@example.com"]]) {
      await profile(user, email);
      const { rows } = await db.query<{ id: string }>("insert into projects (user_id, name) values ($1, 'Acme') returning id", [user]);
      await db.query("insert into snippets (user_id, title, content, type, project_id) values ($1, 'a', 'a', 'context', $2), ($1, 'b', 'b', 'snippet', null)", [user, rows[0].id]);
      await db.query("insert into optimization_logs (user_id) values ($1)", [user]);
      await db.query("insert into credit_ledger (profile_clerk_id, delta, reason) values ($1, -1, 'quick_optimize')", [user]);
      await db.query("insert into credit_reservations (clerk_id, request_id, request_hash, mode, cost, status) values ($1, 'r', 'h', 'quick', 1, 'settled')", [user]);
    }
  });

  it("moves every row, and changes nothing but the id", async () => {
    const before = await dump();
    await db.exec(script(PEOPLE));
    assert.deepEqual(await dump(), JSON.parse(JSON.stringify(before).replaceAll(ANN, ANN_NEW).replaceAll(BOB, BOB_NEW), (_, v) =>
      typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : v));
  });

  it("can be undone by swapping the ids", async () => {
    const before = await dump();
    await db.exec(script(PEOPLE));
    await db.exec(script(PEOPLE.map((p) => ({ ...p, old: p.new, new: p.old }))));
    assert.deepEqual(await dump(), before);
  });

  it("changes nothing in a rehearsal, which is how the file is saved", async () => {
    const before = await dump();
    await assert.rejects(db.exec(script(PEOPLE, true)), /REHEARSAL WORKED[^]*2 snippets, 1 history, 1 credit entries/);
    assert.deepEqual(await dump(), before);
    assert.match(read("scripts/move-clerk-users.sql"), /rehearsal constant boolean := true/);
  });

  it("sets aside the empty profile that signing in made", async () => {
    await profile(ANN_NEW, "ann@example.com");
    await db.exec(script(PEOPLE));
    const { rows } = await db.query<{ clerk_id: string }>("select clerk_id from profiles where email = 'ann@example.com' order by clerk_id");
    assert.deepEqual(rows.map((r) => r.clerk_id).sort(), [`set-aside:${ANN_NEW}`, ANN_NEW].sort());
  });

  const refusals: [string, RegExp, (() => Promise<unknown>) | null, object[]?][] = [
    ["the email is another person's", /No profile has the id/, null, [PEOPLE[0], { ...PEOPLE[1], email: "ann@example.com" }]],
    ["an id is not a Clerk id", /Each person needs/, null, [{ ...PEOPLE[0], new: "user_NEW" }]],
    ["an id is there twice", /in the list twice/, null, [PEOPLE[0], { ...PEOPLE[1], new: ANN_NEW }]],
    ["nobody is listed", /Nobody to move/, null, []],
    ["the new account already has notes", /already has 1 rows in snippets/, () => db.query("insert into snippets (user_id) values ($1)", [BOB_NEW])],
    ["the new account is another person's", /someone else/, () => profile(BOB_NEW, "carol@example.com")],
    ["someone pays through Whop", /Whop subscription/, () => db.query("update profiles set whop_membership_id = 'mem' where clerk_id = $1", [BOB])],
    ["an upgrade is under way", /upgrade under way/, () => db.query("update credit_reservations set status = 'reserved' where clerk_id = $1", [BOB])],
    ["a newer table also holds the id", /1 rows in later still have the old id/, () => db.exec(`create table later (owner text); insert into later values ('${BOB}')`)],
  ];
  for (const [when, message, prepare, people = PEOPLE] of refusals) {
    it(`moves nobody when ${when}`, async () => {
      await prepare?.();
      const before = await dump();
      await assert.rejects(db.exec(script(people)), message);
      assert.deepEqual(await dump(), before);
    });
  }
});
