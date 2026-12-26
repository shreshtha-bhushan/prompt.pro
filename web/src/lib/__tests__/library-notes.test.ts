import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deleteProjectWarning, filterNotes, isContextNote, saveErrorMessage } from "../library-notes.ts";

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

  it("explains why a save failed", () => {
    assert.equal(
      saveErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "projects_user_name_idx"' }, "Acme Co"),
      "You already have a project called Acme Co.",
    );
    assert.equal(
      saveErrorMessage({ code: "23503", message: 'violates foreign key constraint "snippets_project_fk"' }, ""),
      "That project no longer exists. Choose another.",
    );
    assert.equal(saveErrorMessage({ message: "Failed to fetch" }, ""), "Couldn't save. Check your connection and try again.");
  });
});
