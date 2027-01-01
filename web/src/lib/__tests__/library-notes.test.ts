import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { countProjectBlocks, deleteProjectWarning, filterNotes, isContextNote, saveErrorMessage, sourceLabel } from "../library-notes.ts";
import { createContextDb } from "./context-db.ts";
import { pgliteClient } from "./pglite-client.ts";

describe("library notes", () => {
  it("decides what is a context block by the saved type only", () => {
    assert.equal(isContextNote({ type: "snippet", title: "Brand tone stack" }), false);
    assert.equal(isContextNote({ type: null, title: "Claude context" }), false);
    assert.equal(isContextNote({ type: "context", title: "x" }), true);
  });

  it("says what deleting a project removes", () => {
    assert.equal(deleteProjectWarning("Acme Co", 4), "Delete Acme Co and its 4 blocks? This can't be undone. Move blocks first to keep them.");
    assert.equal(deleteProjectWarning("Acme Co", 1), "Delete Acme Co and its 1 block? This can't be undone. Move it first to keep it.");
    assert.equal(deleteProjectWarning("Acme Co", 0), "Delete Acme Co? This can't be undone.");
  });

  it("counts a project's blocks on the server, also those the page has not loaded", async () => {
    const db = await createContextDb();
    const [{ id }] = (await db.query<{ id: string }>("insert into projects (user_id, name) values ('u1', 'Acme') returning id")).rows;
    await db.query("insert into snippets (user_id, type, title, content, project_id) select 'u1', 'context', 'b' || n, 'x', $1 from generate_series(1, 3) n", [id]);
    await db.query("insert into snippets (user_id, type, title, content) values ('u1', 'context', 'shared', 'x')");
    assert.equal(await countProjectBlocks(pgliteClient(db, { maxRows: 1 }), "u1", id), 3);
    assert.equal(await countProjectBlocks(pgliteClient(db, { failTable: "snippets" }), "u1", id), null);
    await db.close();
  });

  it("filters by project, category and search", () => {
    const notes = [
      { id: "voice", type: "context", title: "Voice", content: "Warm", project_id: "acme" },
      { id: "other", type: "context", title: "Other", content: "Cold", project_id: "beta" },
      { id: "shared", type: "context", title: "Playbook", content: "warm up", project_id: null },
      { id: "prompt", type: "snippet", title: "Prompt", content: "Warm", project_id: null },
    ];
    const ids = (f: Partial<Parameters<typeof filterNotes>[1]>) =>
      filterNotes(notes, { category: "all", projectId: "all", query: "", ...f }).map((n) => n.id);
    assert.deepEqual(ids({}), ["voice", "other", "shared", "prompt"]);
    assert.deepEqual(ids({ projectId: "acme" }), ["voice"]);
    assert.deepEqual(ids({ projectId: null }), ["shared"]);
    assert.deepEqual(ids({ category: "snippet" }), ["prompt"]);
    assert.deepEqual(ids({ query: " WARM " }), ["voice", "shared", "prompt"]);
  });

  it("says which chat a block came from, and links to it", () => {
    const note = { id: "n", type: "context", created_at: "2026-12-26T10:00:00Z" };
    assert.deepEqual(sourceLabel({ ...note, source_site: "chatgpt", source_url: "https://chatgpt.com/c/1" }), {
      text: "From ChatGPT, 26 Dec",
      href: "https://chatgpt.com/c/1",
    });
    assert.deepEqual(sourceLabel({ ...note, source_site: "claude", source_url: null }), { text: "From Claude, 26 Dec", href: null });
    assert.equal(sourceLabel({ ...note, source_site: "gemini" })?.text, "From Gemini, 26 Dec");
    assert.equal(sourceLabel({ ...note, source_site: "grok" })?.text, "From Grok, 26 Dec");
    assert.deepEqual(sourceLabel({ ...note, source_site: "web", source_url: "https://www.example.com/pricing" }), { text: "From example.com, 26 Dec", href: "https://www.example.com/pricing" });
    assert.deepEqual(sourceLabel({ ...note, source_site: "web", source_url: null }), { text: "From a web page, 26 Dec", href: null });
    assert.equal(sourceLabel(note), null);
    assert.equal(sourceLabel({ ...note, source_site: "perplexity" }), null);
  });

  it("explains why a save failed", () => {
    assert.equal(
      saveErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "projects_user_name_idx"' }, "Acme Co"),
      "You already have a project called Acme Co.",
    );
    assert.equal(
      saveErrorMessage({ code: "23503", message: 'violates foreign key constraint "snippets_project_fk"' }, ""),
      "That project no longer exists. Choose another.",
    );
    assert.equal(saveErrorMessage({ code: "P0001", message: "PLAN_LIMIT" }, ""), "Your plan has no room for another one. Delete one you no longer need, or get a larger plan.");
    assert.equal(saveErrorMessage({ message: "Failed to fetch" }, ""), "Couldn't save. Check your connection and try again.");
  });
});
