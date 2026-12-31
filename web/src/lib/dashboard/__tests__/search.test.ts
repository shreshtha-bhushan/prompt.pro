import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { openCloud, type Cloud } from "./cloud.ts";
import { findSaved, likePattern, rankHits, type Hit } from "../search.ts";

const page = (title: string): Hit => ({ kind: "page", id: title, title });

describe("the order of hits", () => {
  it("a title that starts with the words comes first, then a word that does, then any place", () => {
    const hits = ["Unhistorical", "My history", "History", "Library"].map(page);
    assert.deepEqual(rankHits(" hist ", hits).map((h) => h.title), ["History", "My history", "Unhistorical"]);
  });
  it("something saved that was found by its text stays, at the end", () => {
    const hits: Hit[] = [{ kind: "prompt", id: "1", title: "Newsletter" }, { kind: "prompt", id: "2", title: "Menu plan" }];
    assert.deepEqual(rankHits("menu", hits).map((h) => h.id), ["2", "1"]);
  });
  it("without words everything stays as it was", () => {
    assert.equal(rankHits("  ", [page("b"), page("a")]).map((h) => h.title).join(), "b,a");
  });
});

describe("what is saved", () => {
  let cloud: Cloud;
  before(async () => { cloud = await openCloud(); });
  after(() => cloud.close());
  beforeEach(async () => { await cloud.db.query("delete from snippets"); await cloud.db.query("delete from optimization_logs"); cloud.requests.length = 0; cloud.failing = () => 0; });
  const save = (title: string, content = "text", type: string | null = "snippet", user = "u1") => cloud.db.query("insert into snippets (user_id, title, content, type) values ($1,$2,$3,$4)", [user, title, content, type]);
  const find = async (query: string) => (await findSaved(cloud.as("u1"), "u1", query)).map((h) => h.title);

  for (const typed of ["100%", "a_b", "a\\b", "a,b", 'a"b)', "(x)", "a.b:c"]) {
    it(`${typed} is searched as it is typed`, async () => {
      await save(`with ${typed} in it`);
      await save("with 100 or axb or ab or a b in it");
      assert.deepEqual(await find(typed), [`with ${typed} in it`]);
    });
  }
  it("a * stands for one character, because the server would read it as many", () => {
    assert.equal(likePattern("a*b"), "%a_b%");
  });
  it("finds in titles and in texts, each thing once", async () => {
    await save("Menu", "the menu of today"); await save("Newsletter", "about the menu"); await save("Voice", "menu words", "context"); await save("Old", "menu", null);
    await cloud.db.query("insert into optimization_logs (user_id, original_prompt, upgraded_prompt) values ('u1', $1, 'Plan the menu')", ["\n  write about food \nsecond line"]);
    const hits = await findSaved(cloud.as("u1"), "u1", "menu");
    assert.deepEqual(hits.map((h) => `${h.kind}: ${h.title}`).sort(), ["note: Voice", "prompt: Menu", "prompt: Newsletter", "prompt: Old", "upgrade: Write about food"]);
  });
  it("a project's rules say whose they are and open the rules", async () => {
    const { rows: [p] } = await cloud.db.query<{ id: string }>("insert into projects (user_id, name) values ('u1','Acme rules') returning id");
    await cloud.db.query("insert into snippets (user_id, title, content, type, kind, project_id) values ('u1','Rules','- No emojis','context','rules',$1)", [p.id]);
    const [hit] = await findSaved(cloud.as("u1"), "u1", "emojis");
    assert.deepEqual([hit.kind, hit.title, hit.projectId, hit.href], ["note", "Rules", p.id, `/dashboard/library?project=${p.id}&id=rules`]);
  });
  it("gives at most five of each kind", async () => {
    for (let i = 0; i < 8; i++) await save(`menu ${i}`, "menu");
    assert.equal((await find("menu")).length, 5);
  });
  it("asks for this user's things only, in every question", async () => {
    await save("menu of someone else", "menu", "snippet", "u2");
    assert.deepEqual(await find("menu"), []);
    assert.ok(cloud.requests.length > 0);
    for (const r of cloud.requests) assert.match(r.search, /user_id=eq\.u1/);
  });
  it("what is typed never reaches an or() filter", async () => {
    await find("zebra,type.eq.context");
    for (const r of cloud.requests) for (const part of r.search.split("&")) if (/^\??or=/.test(part)) assert.doesNotMatch(part, /zebra/);
  });
  it("says so when the server can't answer", async () => {
    cloud.failing = (r) => (r.path.endsWith("optimization_logs") ? 500 : 0);
    await assert.rejects(find("menu"));
  });
  it("leads to the thing itself", async () => {
    const { rows: [p] } = await cloud.db.query<{ id: string }>("insert into projects (user_id, name) values ('u1','P') returning id");
    await cloud.db.query("insert into snippets (user_id, title, content, type, project_id) values ('u1','menu note','x','context',$1)", [p.id]);
    await save("menu general", "x", "context"); await save("menu prompt");
    const hrefs = Object.fromEntries((await findSaved(cloud.as("u1"), "u1", "menu")).map((h) => [h.title, h.href!.replace(h.id, "ID").replace(p.id, "P")]));
    assert.deepEqual(hrefs, { "menu note": "/dashboard/library?project=P&id=ID", "menu general": "/dashboard/library?project=general&id=ID", "menu prompt": "/dashboard/library?id=ID" });
  });
});
