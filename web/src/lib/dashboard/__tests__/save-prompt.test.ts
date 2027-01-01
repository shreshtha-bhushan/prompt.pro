import assert from "node:assert/strict";
import { after, before, beforeEach, it } from "node:test";
import { openCloud, type Cloud } from "./cloud.ts";
import { savePrompt, unsavePrompt } from "../save-prompt.ts";

let cloud: Cloud;
before(async () => { cloud = await openCloud(); });
after(() => cloud.close());
beforeEach(async () => { await cloud.db.query("delete from snippets"); cloud.failing = () => 0; });
const save = (title: string, content: string) => savePrompt(cloud.as("u1"), "u1", title, content);
const rows = async () => (await cloud.db.query("select user_id, title, content, type from snippets")).rows;

it("stores a prompt that the extension's sync takes along", async () => {
  const answer = await save("Menu", "Write about the menu");
  assert.equal(answer.state, "saved");
  assert.deepEqual(await rows(), [{ user_id: "u1", title: "Menu", content: "Write about the menu", type: "snippet" }]);
});
it("the same text is not saved twice, another one with this title is", async () => {
  await save("Menu", "one");
  assert.equal((await save("Menu", "one")).state, "there");
  assert.equal((await save("Menu", "two")).state, "saved");
  assert.equal((await rows()).length, 2);
});
it("a note with the same words is no prompt", async () => {
  await cloud.db.query("insert into snippets (user_id, title, content, type) values ('u1', 'Menu', 'one', 'context')");
  assert.equal((await save("Menu", "one")).state, "saved");
});
it("says when it did not work", async () => {
  cloud.failing = () => 500;
  assert.equal((await save("Menu", "one")).state, "failed");
  cloud.failing = (r) => (r.method === "POST" ? 500 : 0);
  assert.equal((await save("Menu", "one")).state, "failed");
});
it("can be taken back", async () => {
  const answer = await save("Menu", "one");
  assert.ok(answer.state === "saved");
  assert.equal(await unsavePrompt(cloud.as("u2"), "u2", answer.id), true);
  assert.equal((await rows()).length, 1);
  assert.equal(await unsavePrompt(cloud.as("u1"), "u1", answer.id), true);
  assert.equal((await rows()).length, 0);
  cloud.failing = () => 500;
  assert.equal(await unsavePrompt(cloud.as("u1"), "u1", answer.id), false);
});
it("says when the plan has no room, and that it is there when it was saved before", async () => {
  await cloud.db.query("insert into snippets (user_id, title, content, type) select 'u1', 'p' || i, 'c', 'snippet' from generate_series(1, 25) i");
  assert.equal((await save("Menu", "one")).state, "full");
  assert.equal((await save("p1", "c")).state, "there");
});
