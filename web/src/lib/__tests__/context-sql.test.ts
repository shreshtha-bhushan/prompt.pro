import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createContextDb } from "./context-db.ts";

const PROJECT = "11111111-1111-4111-8111-111111111111";

describe("projects migration", () => {
  let db: PGlite;

  beforeEach(async () => {
    db = await createContextDb();
    await asUser(db, "A", (tx) => tx.query("insert into projects (id, user_id, name) values ($1, 'A', 'Acme Co')", [PROJECT]));
  });

  it("hides another account's project", async () => {
    const mine = await asUser(db, "A", (tx) => tx.query("select * from projects"));
    const theirs = await asUser(db, "B", (tx) => tx.query("select * from projects"));
    assert.equal(mine.rows.length, 1);
    assert.equal(theirs.rows.length, 0);
  });

  it("refuses a project made for someone else", async () => {
    await assert.rejects(
      asUser(db, "B", (tx) => tx.query("insert into projects (user_id, name) values ('A', 'Planted')")),
      /row-level security/,
    );
  });

  it("refuses a block pointing at another account's project", async () => {
    await assert.rejects(
      asUser(db, "B", (tx) =>
        tx.query("insert into snippets (user_id, title, content, type, project_id) values ('B', 't', 'c', 'context', $1)", [PROJECT])),
      /snippets_project_fk/,
    );
  });

  it("refuses 'acme co' when 'Acme Co' exists, but only in the same account", async () => {
    await assert.rejects(
      asUser(db, "A", (tx) => tx.query("insert into projects (user_id, name) values ('A', ' acme co ')")),
      /projects_user_name_idx/,
    );
    await asUser(db, "B", (tx) => tx.query("insert into projects (user_id, name) values ('B', 'Acme Co')"));
  });

  it("refuses a blank or 61-character name", async () => {
    for (const name of ["", "   ", "x".repeat(61)]) {
      await assert.rejects(
        asUser(db, "A", (tx) => tx.query("insert into projects (user_id, name) values ('A', $1)", [name])),
        /check constraint/,
      );
    }
    await asUser(db, "A", (tx) => tx.query("insert into projects (user_id, name) values ('A', $1)", ["x".repeat(60)]));
  });

  it("refuses a saved prompt in a project", async () => {
    await assert.rejects(
      asUser(db, "A", (tx) =>
        tx.query("insert into snippets (user_id, title, content, type, project_id) values ('A', 't', 'c', 'snippet', $1)", [PROJECT])),
      /snippets_project_context_only/,
    );
  });

  it("deletes a project's blocks and no others", async () => {
    const add = (title: string, project: string | null) =>
      asUser(db, "A", (tx) =>
        tx.query("insert into snippets (user_id, title, content, type, project_id) values ('A', $1, 'c', 'context', $2)", [title, project]));
    await add("one", PROJECT);
    await add("two", PROJECT);
    await add("outside", null);
    await asUser(db, "A", (tx) => tx.query("delete from projects where id = $1", [PROJECT]));
    const left = await db.query<{ title: string }>("select title from snippets");
    assert.deepEqual(left.rows, [{ title: "outside" }]);
  });
});

describe("snippet source migration", () => {
  let db: PGlite;

  beforeEach(async () => { db = await createContextDb(); });

  const save = (site: string | null, url: string | null) =>
    asUser(db, "A", (tx) =>
      tx.query("insert into snippets (user_id, title, content, type, source_site, source_url) values ('A', 't', 'c', 'context', $1, $2)", [site, url]));

  it("accepts a chat link on each of the four sites", async () => {
    await save("chatgpt", "https://chatgpt.com/c/1");
    await save("chatgpt", "https://chat.openai.com/c/1");
    await save("claude", "https://claude.ai/chat/1");
    await save("gemini", "https://gemini.google.com/app/1");
    await save("grok", "https://grok.com/c/1");
    await save("claude", null);
  });

  it("refuses javascript:, http:, other sites, chatgpt.com.evil.example, and links with ? or #", async () => {
    for (const url of [
      "javascript:alert(1)",
      "http://chatgpt.com/c/1",
      "https://www.perplexity.ai/search/1",
      "https://chatgpt.com.evil.example/c/1",
      "https://chatgpt.com/c/1?model=x",
      "https://chatgpt.com/c/1#top",
      "https://chatgpt.com/c/1 2",
      `https://chatgpt.com/${"x".repeat(481)}`,
    ]) {
      await assert.rejects(save("chatgpt", url), /snippets_source_url_safe/, url);
    }
  });

  it("refuses a link without a site, and an unknown site", async () => {
    await assert.rejects(save(null, "https://chatgpt.com/c/1"), /snippets_source_url_safe/);
    await assert.rejects(save("perplexity", null), /snippets_source_site_known/);
  });
});
