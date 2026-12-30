import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Note } from "../../library-notes.ts";
import { openCloud, type Cloud } from "./cloud.ts";
import { addItem, blanksIn, changeItem, clearPrompts, deleteItem, deleteProject, moveNote, promptsOf, notesOf, readLibrary, saveProject } from "../library.ts";

let cloud: Cloud;
const ID = "00000000-0000-4000-8000-000000000001";
const P = "00000000-0000-4000-8000-0000000000aa";
const mine = () => cloud.as("u1");
const words = async () => (await cloud.db.query<Note>("select title, content, type, project_id from snippets order by title")).rows;
before(async () => { cloud = await openCloud(); });
after(() => cloud.close());
beforeEach(async () => { cloud.failing = () => 0; cloud.mostRows = 1000; await cloud.db.query("delete from snippets"); await cloud.db.query("delete from projects"); });
const add = (more: Partial<Parameters<typeof addItem>[2]> = {}) => addItem(mine(), "u1", { id: ID, kind: "note", projectId: null, title: "Voice", content: "Short.", ...more });
const change = (title: string, content: string, base: string) => changeItem(mine(), "u1", ID, { title, content, base });
/** The same as if another tab had done it */
const elsewhere = (content: string) => cloud.db.query("update snippets set content = $1", [content]);

describe("reading", () => {
  it("everything, also with more rows than one answer has, and nothing of anyone else", async () => {
    await cloud.db.query("insert into snippets (user_id, title, content, type) select case when n % 5 = 0 then 'u2' else 'u1' end, 'T' || n, 'x', case when n % 2 = 0 then 'context' else null end from generate_series(1, 50) n");
    await saveProject(mine(), "u1", { id: P, name: "Acme" }, true);
    cloud.mostRows = 7;
    const all = await readLibrary(mine(), "u1");
    assert.equal(all!.items.length, 40);
    assert.equal(promptsOf(all!.items).length, 20);
    assert.deepEqual(all!.projects.map((p) => p.name), ["Acme"]);
  });
  it("null when a part of it could not be read", async () => {
    cloud.failing = (r) => (r.path.includes("projects") ? 500 : 0);
    assert.equal(await readLibrary(mine(), "u1"), null);
  });
  it("prompts are what is no note, the newest first; notes are the oldest first", () => {
    const row = (id: string, type: string | null, created_at: string, project_id: string | null = null): Note => ({ id, type, created_at, project_id });
    const items = [row("a", "snippet", "2026-01-01"), row("b", null, "2026-01-03"), row("n", "context", "2026-01-03"), row("m", "context", "2026-01-01"), row("p", "context", "2026-01-02", P)];
    assert.deepEqual(promptsOf(items).map((i) => i.id), ["b", "a"]);
    assert.deepEqual(notesOf(items, null).map((i) => i.id), ["m", "n"]);
    assert.deepEqual(notesOf(items, P).map((i) => i.id), ["p"]);
  });
});

describe("saving", () => {
  it("a new note, once, also when the answer to the first try was lost", async () => {
    const first = await add();
    assert.equal(first.state, "saved");
    assert.equal((await add()).state, "saved");
    assert.equal((await words()).length, 1);
  });
  it("a prompt has the type that the extension's sync takes along, and no project", async () => {
    await add({ kind: "prompt" });
    assert.deepEqual(await words(), [{ title: "Voice", content: "Short.", type: "snippet", project_id: null }]);
  });
  it("a note into a project that is gone says so", async () => {
    assert.deepEqual(await add({ projectId: P }), { state: "failed", message: "That project no longer exists. Choose another." });
  });
  it("a change, when nobody changed it in between", async () => {
    await add();
    const answer = await change("Voice 2", "Warm.", "Short.");
    assert.ok(answer.state === "saved" && answer.row.title === "Voice 2" && answer.row.content === "Warm.");
  });
  it("not over newer words: it gives them back instead", async () => {
    await add();
    await elsewhere("Newer.");
    const answer = await change("Voice", "Mine.", "Short.");
    assert.ok(answer.state === "changed" && answer.row.content === "Newer.");
    assert.equal((await words())[0].content, "Newer.");
  });
  it("two tabs at the same moment: only one wins", async () => {
    await add();
    const answers = await Promise.all([change("Voice", "One.", "Short."), change("Voice", "Two.", "Short.")]);
    assert.deepEqual(answers.map((a) => a.state).sort(), ["changed", "saved"]);
  });
  it("the same words again are saved, not changed elsewhere", async () => {
    await add();
    await change("Voice", "Warm.", "Short.");
    assert.equal((await change("Voice", "Warm.", "Short.")).state, "saved");
  });
  it("a long text is compared as well, and is not sent in the address", async () => {
    const long = `50% off_now\\ *${"ä".repeat(9000)} end`;
    await add({ content: long });
    cloud.requests.length = 0;
    assert.equal((await change("Voice", "Warm.", long)).state, "saved");
    assert.ok(Math.max(...cloud.requests.map((r) => r.search.length)) < 8000);
    await elsewhere(long.replace("ää", "aa"));
    assert.equal((await change("Voice", "Mine.", long)).state, "changed");
  });
  it("a note that was deleted elsewhere is gone, not made again", async () => {
    assert.equal((await change("Voice", "Mine.", "Short.")).state, "gone");
  });
  it("no connection", async () => {
    await add();
    cloud.failing = () => 500;
    assert.deepEqual(await change("Voice", "Mine.", "Short."), { state: "failed", message: "Couldn't save. Check your connection and try again." });
  });
});

describe("projects", () => {
  it("a name that is taken says so, whatever its capitals", async () => {
    assert.equal(await saveProject(mine(), "u1", { id: P, name: "Acme" }, true), null);
    assert.equal(await saveProject(mine(), "u1", { id: ID, name: "acme" }, true), "You already have a project called acme.");
  });
  it("a second try of the same new project is no second project", async () => {
    await saveProject(mine(), "u1", { id: P, name: "Acme" }, true);
    assert.equal(await saveProject(mine(), "u1", { id: P, name: "Acme" }, true), null);
  });
  it("renames, and says when the project is gone", async () => {
    await saveProject(mine(), "u1", { id: P, name: "Acme" }, true);
    assert.equal(await saveProject(mine(), "u1", { id: P, name: "Acme 2" }, false), null);
    assert.equal(await saveProject(mine(), "u1", { id: ID, name: "X" }, false), "That project no longer exists.");
  });
  it("a note moves, and goes with its project", async () => {
    await saveProject(mine(), "u1", { id: P, name: "Acme" }, true);
    await add();
    assert.equal(await moveNote(mine(), "u1", ID, P), null);
    assert.equal((await words())[0].project_id, P);
    assert.equal(await deleteProject(mine(), "u1", P), true);
    assert.equal((await words()).length, 0);
  });
});

it("deleting prompts leaves every note", async () => {
  await add();
  await add({ id: P, kind: "prompt", title: "Menu" });
  await cloud.db.query("insert into snippets (user_id, title, content, type) values ('u1', 'Old', 'x', null)");
  assert.equal(await clearPrompts(mine(), "u1"), true);
  assert.deepEqual((await words()).map((w) => w.title), ["Voice"]);
  assert.equal(await deleteItem(mine(), "u1", ID), true);
  assert.equal((await words()).length, 0);
  cloud.failing = () => 500;
  assert.equal(await deleteItem(mine(), "u1", ID), false);
});

it("finds what is to be filled in, each word once", () => {
  assert.deepEqual(blanksIn("Write to {{ client }} about {{topic}} for {{client}}. {{}} {single}"), ["client", "topic"]);
});
