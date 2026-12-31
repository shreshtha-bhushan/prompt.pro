import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createContextDb } from "./context-db.ts";
import { pgliteClient } from "./pglite-client.ts";
import { changeContext, readContext } from "../context-store.ts";
import { contextActionSchema } from "../validations/api.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const project = (n: number, name: string) => ({ action: "saveProject", id: id(n), name }) as const;
const block = (n: number, title: string, projectId: string | null = null, content = "text") =>
  ({ action: "saveBlock", id: id(n), title, content, projectId }) as const;

const rules = (n: number, projectId: string | null, content = "- short") => ({ ...block(n, "Rules", projectId, content), kind: "rules" }) as const;

describe("context store", () => {
  let db: PGlite;
  let client: ReturnType<typeof pgliteClient>;
  const rows = async (table: string) => (await db.query<Record<string, unknown>>(`select * from ${table} order by id`)).rows;

  before(async () => { db = await createContextDb(); client = pgliteClient(db); });
  beforeEach(() => db.exec("truncate projects, snippets"));

  it("returns only this account's projects and context blocks, oldest first", async () => {
    await db.query(`insert into projects (id, user_id, name) values ($1, 'A', 'Acme Co'), ($2, 'B', 'Other')`, [id(1), id(2)]);
    await db.query(
      `insert into snippets (id, user_id, title, content, type, project_id, created_at) values
       ($1, 'A', 'newer', 'c', 'context', $6, '2026-02-01'), ($2, 'A', 'older', 'c', 'context', null, '2026-01-01'),
       ($3, 'A', 'prompt', 'c', 'snippet', null, '2026-01-01'), ($4, 'B', 'theirs', 'c', 'context', null, '2026-01-01'),
       ($5, 'A', 'newest', 'c', 'context', null, '2026-03-01')`,
      [id(11), id(12), id(13), id(14), id(15), id(1)],
    );
    const data = await readContext(client, "A");
    assert.deepEqual(data.projects.map((p) => [p.id, p.name]), [[id(1), "Acme Co"]]);
    assert.deepEqual(data.blocks.map((b) => [b.title, b.projectId]), [["older", null], ["newer", id(1)], ["newest", null]]);
    assert.equal(data.blocks[0].content, "c");
    assert.ok(data.blocks[0].createdAt && data.projects[0].createdAt);
    assert.equal(data.complete, true);
  });

  it("is incomplete when the server caps the rows", async () => {
    for (const n of [1, 2, 3]) await changeContext(client, "A", block(n, `b${n}`));
    const data = await readContext(pgliteClient(db, { maxRows: 2 }), "A");
    assert.equal(data.blocks.length, 2);
    assert.equal(data.complete, false);
  });

  it("is complete and empty for a new account", async () => {
    assert.deepEqual(await readContext(client, "A"), { projects: [], blocks: [], complete: true });
  });

  it("throws when either read fails", async () => {
    await assert.rejects(readContext(pgliteClient(db, { failTable: "projects" }), "A"));
    await assert.rejects(readContext(pgliteClient(db, { failTable: "snippets" }), "A"));
  });

  it("refuses another account's id for all four actions", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    await changeContext(client, "A", block(2, "Voice", id(1)));
    const saved = [await rows("projects"), await rows("snippets")];
    assert.deepEqual(await changeContext(client, "B", project(1, "Stolen")), { ok: false, code: "ID_TAKEN" });
    assert.deepEqual(await changeContext(client, "B", block(2, "Stolen")), { ok: false, code: "ID_TAKEN" });
    await changeContext(client, "B", { action: "deleteProject", id: id(1) });
    await changeContext(client, "B", { action: "deleteBlock", id: id(2) });
    assert.deepEqual([await rows("projects"), await rows("snippets")], saved);
  });

  it("makes one row when the same create is sent twice", async () => {
    const twice = [project(1, "Acme Co"), project(1, "Acme Co"), block(2, "Voice", id(1)), block(2, "Voice", id(1))];
    for (const action of twice) assert.deepEqual(await changeContext(client, "A", action), { ok: true });
    assert.equal((await rows("projects")).length, 1);
    assert.equal((await rows("snippets")).length, 1);
  });

  it("renames a project, and edits and moves a block", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    await changeContext(client, "A", block(2, "Voice"));
    assert.deepEqual(await changeContext(client, "A", project(1, "Acme Inc")), { ok: true });
    assert.deepEqual(await changeContext(client, "A", block(2, "Tone", id(1), "new")), { ok: true });
    const data = await readContext(client, "A");
    assert.equal(data.projects[0].name, "Acme Inc");
    assert.deepEqual([data.blocks[0].title, data.blocks[0].content, data.blocks[0].projectId], ["Tone", "new", id(1)]);
  });

  it("reports NAME_TAKEN and PROJECT_GONE for new and existing rows", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    await changeContext(client, "A", project(2, "Beta"));
    await changeContext(client, "A", block(3, "Voice"));
    const taken = { ok: false, code: "NAME_TAKEN" };
    const gone = { ok: false, code: "PROJECT_GONE" };
    assert.deepEqual(await changeContext(client, "A", project(4, "acme co")), taken);
    assert.deepEqual(await changeContext(client, "A", project(2, "ACME CO")), taken);
    assert.deepEqual(await changeContext(client, "A", block(5, "New", id(99))), gone);
    assert.deepEqual(await changeContext(client, "A", block(3, "Voice", id(99))), gone);
  });

  it("throws on any other database error instead of reporting success", async () => {
    await assert.rejects(changeContext(pgliteClient(db, { failTable: "snippets" }), "A", block(1, "x")));
    await assert.rejects(changeContext(pgliteClient(db, { failTable: "snippets" }), "A", { action: "deleteBlock", id: id(1) }));
  });

  it("cannot change a saved prompt through a block action", async () => {
    await db.query("insert into snippets (id, user_id, title, content, type) values ($1, 'A', 'prompt', 'keep', 'snippet')", [id(1)]);
    assert.deepEqual(await changeContext(client, "A", block(1, "x")), { ok: false, code: "ID_TAKEN" });
    await changeContext(client, "A", { action: "deleteBlock", id: id(1) });
    assert.deepEqual((await rows("snippets")).map((r) => [r.title, r.content, r.type]), [["prompt", "keep", "snippet"]]);
  });

  it("recreates a block that was deleted elsewhere, and deleting twice succeeds", async () => {
    await changeContext(client, "A", block(1, "Voice"));
    for (let i = 0; i < 2; i++) assert.deepEqual(await changeContext(client, "A", { action: "deleteBlock", id: id(1) }), { ok: true });
    assert.deepEqual(await changeContext(client, "A", block(1, "Voice v2")), { ok: true });
    assert.equal((await readContext(client, "A")).blocks[0].title, "Voice v2");
  });
});

describe("context source", () => {
  let db: PGlite;
  let client: ReturnType<typeof pgliteClient>;
  const source = { site: "chatgpt", url: "https://chatgpt.com/c/1" } as const;
  const first = async () => (await readContext(client, "A")).blocks[0];

  const rows = async (table: string) => (await db.query<Record<string, unknown>>(`select * from ${table} order by id`)).rows;

  before(async () => { db = await createContextDb(); client = pgliteClient(db); });
  beforeEach(() => db.exec("truncate projects, snippets"));

  it("stores the source on create and returns it", async () => {
    await changeContext(client, "A", { ...block(1, "Voice"), source });
    assert.deepEqual((await first()).source, source);
  });

  it("keeps the source when the block is edited without one", async () => {
    await changeContext(client, "A", { ...block(1, "Voice"), source });
    await changeContext(client, "A", block(1, "Tone"));
    await changeContext(client, "A", { ...block(1, "Tone"), source: null });
    assert.deepEqual([(await first()).title, (await first()).source], ["Tone", source]);
  });

  it("keeps the first source when an edit sends another", async () => {
    await changeContext(client, "A", { ...block(1, "Voice"), source });
    await changeContext(client, "A", { ...block(1, "Tone"), source: { site: "claude", url: null } });
    assert.deepEqual((await first()).source, source);
  });

  it("returns source null for older blocks", async () => {
    await changeContext(client, "A", block(1, "Voice"));
    assert.equal((await first()).source, null);
  });

  it("stores a project's rules and returns their kind, null for other notes", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    assert.deepEqual(await changeContext(client, "A", rules(2, id(1))), { ok: true });
    await changeContext(client, "A", block(3, "Voice", id(1)));
    assert.deepEqual((await readContext(client, "A")).blocks.map((b) => [b.title, b.kind]), [["Rules", "rules"], ["Voice", null]]);
  });

  it("writes the kind on create only: an edit neither loses nor gives it", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    await changeContext(client, "A", rules(2, id(1)));
    await changeContext(client, "A", block(2, "Rules", id(1), "- new"));
    let [note] = (await readContext(client, "A")).blocks;
    assert.deepEqual([note.kind, note.content], ["rules", "- new"]);
    await changeContext(client, "A", { action: "deleteBlock", id: id(2) });
    await changeContext(client, "A", block(3, "Voice", id(1)));
    await changeContext(client, "A", { ...rules(3, id(1)), title: "Voice" });
    [note] = (await readContext(client, "A")).blocks;
    assert.equal(note.kind, null);
  });

  it("answers RULES_EXIST for a second rules note, and makes one row when the same one is sent twice", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    for (let i = 0; i < 2; i++) assert.deepEqual(await changeContext(client, "A", rules(2, id(1))), { ok: true });
    assert.deepEqual(await changeContext(client, "A", rules(3, id(1), "- second")), { ok: false, code: "RULES_EXIST" });
    assert.deepEqual((await rows("snippets")).map((r) => [r.id, r.content]), [[id(2), "- short"]]);
  });

  it("does not change another account's rules", async () => {
    await changeContext(client, "A", project(1, "Acme Co"));
    await changeContext(client, "A", rules(2, id(1)));
    const saved = await rows("snippets");
    assert.deepEqual(await changeContext(client, "B", rules(2, id(1), "- theirs")), { ok: false, code: "ID_TAKEN" });
    assert.deepEqual(await changeContext(client, "B", block(2, "Rules", null, "- theirs")), { ok: false, code: "ID_TAKEN" });
    assert.deepEqual(await rows("snippets"), saved);
  });

  it("schema takes rules only with a project, and messages from older extensions", () => {
    const passes = (value: object) => contextActionSchema.safeParse(value).success;
    assert.equal(passes(rules(1, id(2))), true);
    assert.equal(passes(rules(1, null)), false);
    assert.equal(passes({ ...block(1, "x"), kind: null }), true);
    assert.equal(passes({ ...block(1, "x", id(2)), kind: "other" }), false);
    assert.equal(passes(block(1, "x")), true);
  });

  it("schema refuses a link to another site, and accepts url null", () => {
    const ok = (value: unknown) => contextActionSchema.safeParse({ ...block(1, "x"), source: value }).success;
    assert.ok(ok(source));
    assert.ok(ok({ site: "grok", url: null }));
    assert.ok(ok(null));
    assert.ok(!ok({ site: "chatgpt", url: "https://chatgpt.com.evil.example/c/1" }));
    assert.ok(!ok({ site: "chatgpt", url: "https://chatgpt.com/c/1?q=x" }));
    assert.ok(!ok({ site: "chatgpt", url: `https://chatgpt.com/${"x".repeat(481)}` }));
    assert.ok(!ok({ site: "perplexity", url: null }));
    for (const url of ["https://example.com/pricing", "http://example.com", "https://medium.com/@asha/post", null]) assert.ok(ok({ site: "web", url }), String(url));
    for (const url of ["javascript:alert(1)", "https://asha:pw@example.com/", "https://example.com/?token=1", "https://example.com/#a", `https://example.com/${"x".repeat(481)}`, undefined]) assert.ok(!ok({ site: "web", url }), url);
    const parsed = contextActionSchema.parse({ ...block(1, "x"), source }) as { source?: unknown };
    assert.deepEqual(parsed.source, source);
  });
});

describe("contextActionSchema", () => {
  const ok = (v: unknown) => contextActionSchema.safeParse(v).success;

  it("rejects an id that is not a UUID, a 201-character title and 20,001 characters", () => {
    assert.ok(ok(block(1, "x".repeat(200), null, "y".repeat(20000))));
    assert.ok(!ok({ ...block(1, "x"), id: "ctx_123" }));
    assert.ok(!ok(block(1, "x".repeat(201))));
    assert.ok(!ok(block(1, "x", null, "y".repeat(20001))));
    assert.ok(!ok(block(1, "x", "ctx_1")));
    assert.ok(!ok({ action: "saveBlock", id: id(1), title: "x", content: "y" })); // projectId must be stated
  });

  it("trims project names to 1-60 characters", () => {
    assert.equal((contextActionSchema.parse(project(1, "  Acme Co ")) as { name: string }).name, "Acme Co");
    assert.ok(!ok(project(1, "   ")));
    assert.ok(!ok(project(1, "x".repeat(61))));
  });
});
