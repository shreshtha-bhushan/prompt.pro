import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Note } from "../../library-notes.ts";
import { openCloud, type Cloud } from "./cloud.ts";
import { addItem, arrange, blanksIn, changeItem, clearPrompts, deleteItem, deleteProject, moveNote, promptsOf, notesOf, readLibrary, saveProject } from "../library.ts";
import { readHome } from "../home.ts";
import { countThings } from "../sidebar-counts.ts";

let cloud: Cloud;
const ID = "00000000-0000-4000-8000-000000000001";
const P = "00000000-0000-4000-8000-0000000000aa";
const mine = () => cloud.as("u1");
const words = async () => (await cloud.db.query<Note>("select title, content, type, project_id from snippets order by title")).rows;
// A plan without limits: these tests are about other things
before(async () => { cloud = await openCloud(); await cloud.addUser("u1", { plan: "max" }); });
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
  it("more than 10,000 prompts and notes", async () => {
    await cloud.db.query("insert into snippets (user_id, title, content, type) select 'u1', 'T' || n, 'x', case when n % 2 = 0 then 'context' else 'snippet' end from generate_series(1, 21000) n");
    assert.equal((await readLibrary(mine(), "u1"))!.items.length, 21000);
    assert.equal((await countThings(mine(), "u1")).generalNotes, 10500);
    assert.equal((await readHome(mine(), "u1", Date.now())).notes!.length, 10500);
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
  it("words written after a lost answer are saved too, in the same note", async () => {
    await add();
    const answer = await add({ title: "Voice 2", content: "Short. And warm." });
    assert.ok(answer.state === "saved" && answer.row.content === "Short. And warm.");
    assert.deepEqual((await words()).map((w) => [w.title, w.content]), [["Voice 2", "Short. And warm."]]);
  });
  it("a prompt has the type that the extension's sync takes along, and no project", async () => {
    await add({ kind: "prompt" });
    assert.deepEqual(await words(), [{ title: "Voice", content: "Short.", type: "snippet", project_id: null }]);
  });
  it("a copy keeps where the words are from", async () => {
    const answer = await add({ source: { site: "web", url: "https://example.com/a" } });
    assert.ok(answer.state === "saved" && answer.row.source_site === "web" && answer.row.source_url === "https://example.com/a");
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
  it("a long text with an emoji where it is cut can be saved", async () => {
    const long = `${"a".repeat(199)}😀${"b".repeat(6600)}😀${"c".repeat(199)}`;
    await add({ content: long });
    assert.equal((await change("Voice", `${long}!`, long)).state, "saved");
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
  it("another name after a lost answer is that project's name", async () => {
    await saveProject(mine(), "u1", { id: P, name: "Acme" }, true);
    assert.equal(await saveProject(mine(), "u1", { id: P, name: "Acme web" }, true), null);
    assert.deepEqual((await readLibrary(mine(), "u1"))!.projects.map((p) => p.name), ["Acme web"]);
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

describe("sorting and filtering a list", () => {
  const row = (id: string, title: string, content: string, created_at: string, source_site: string | null = null): Note => ({ id, type: "context", title, content, created_at, source_site });
  const items = [row("b", "Banana", "xx", "2026-01-02"), row("a", "apple", "x", "2026-01-03", "web"), row("c", "Item 10", "xxxx", "2026-01-01", "chatgpt"), row("d", "Item 9", "xxx", "2026-01-04")];
  const ids = (how: Parameters<typeof arrange>[1]) => arrange(items, how).map((i) => i.id).join("");
  it("newest, oldest, by name as people count, longest", () => {
    assert.equal(ids({ sort: "new" }), "dabc");
    assert.equal(ids({ sort: "old" }), "cbad");
    assert.equal(ids({ sort: "name" }), "abdc");
    assert.equal(ids({ sort: "long" }), "cdba");
  });
  it("only those that are on or off, and only the own ones or those from a website", () => {
    const on = (item: Note) => item.id === "a" || item.id === "b";
    assert.equal(ids({ sort: "old", use: "on", on }), "ba");
    assert.equal(ids({ sort: "old", use: "off", on }), "cd");
    assert.equal(ids({ sort: "old", from: "me" }), "bd");
    assert.equal(ids({ sort: "old", from: "web" }), "ca");
    assert.equal(ids({ sort: "old", from: "web", use: "on", on }), "a");
  });
  it("leaves the list it was given alone", () => assert.equal(items.map((i) => i.id).join(""), "bacd"));
});
