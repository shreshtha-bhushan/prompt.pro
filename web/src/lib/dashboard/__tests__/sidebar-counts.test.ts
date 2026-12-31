import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { openCloud, type Cloud } from "./cloud.ts";
import { countThings } from "../sidebar-counts.ts";

describe("the sidebar's numbers", () => {
  let cloud: Cloud;
  let acme = "";
  let beta = "";
  before(async () => {
    cloud = await openCloud();
    const project = async (name: string) => (await cloud.db.query<{ id: string }>("insert into projects (user_id, name) values ('u1', $1) returning id", [name])).rows[0].id;
    acme = await project("Acme");
    beta = await project("Beta");
    await cloud.db.query("insert into snippets (user_id, type, title, content) values ('u1', 'snippet', 'a prompt', 'x'), ('u1', 'context', 'a shared note', 'x'), ('u1', null, 'an old prompt', 'x'), ('u2', 'snippet', 'not mine', 'x')");
    await cloud.db.query("insert into snippets (user_id, type, title, content, project_id) select 'u1', 'context', 'n' || n, 'x', $1 from generate_series(1, 7) n", [acme]);
  });
  after(() => cloud.close());

  it("counts prompts and notes apart, and the notes of each project", async () => {
    const got = await countThings(cloud.as("u1"), "u1");
    assert.equal(got.libraryCount, 2);
    assert.equal(got.generalNotes, 1);
    assert.deepEqual(got.projects, [{ id: acme, name: "Acme", notes: 7 }, { id: beta, name: "Beta", notes: 0 }]);
    assert.equal(got.historyCount, 0);
  });

  it("a project's rules are not one of its notes", async () => {
    await cloud.db.query("insert into snippets (user_id, type, kind, title, content, project_id) values ('u1', 'context', 'rules', 'Rules', '- One', $1)", [beta]);
    const got = await countThings(cloud.as("u1"), "u1");
    assert.deepEqual(got.projects?.map((p) => p.notes), [7, 0]);
    await cloud.db.query("delete from snippets where kind = 'rules'");
  });

  it("stays right when the server gives fewer rows at once than there are", async () => {
    cloud.mostRows = 3;
    const got = await countThings(cloud.as("u1"), "u1");
    cloud.mostRows = 1000;
    assert.equal(got.projects?.find((p) => p.id === acme)?.notes, 7);
    assert.equal(got.generalNotes, 1);
  });

  it("leaves out what could not be read, and never says 0 for it", async () => {
    cloud.failing = (asked) => (asked.path.endsWith("/snippets") ? 500 : 0);
    const got = await countThings(cloud.as("u1"), "u1");
    cloud.failing = () => 0;
    assert.equal(got.libraryCount, undefined);
    assert.equal(got.generalNotes, undefined);
    assert.deepEqual(got.projects?.map((p) => p.notes), [undefined, undefined]);
    assert.equal(got.historyCount, 0);
  });
});
