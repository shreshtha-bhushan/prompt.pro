import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Note } from "../../library-notes.ts";
import { openCloud, type Cloud } from "./cloud.ts";
import { changeRules, findRule, notesOf, readLibrary, rulesOf, saveProject } from "../library.ts";

let cloud: Cloud;
const A = "00000000-0000-4000-8000-0000000000aa";
const B = "00000000-0000-4000-8000-0000000000bb";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mine = () => cloud.as("u1");
const add = (rule: string, n = 1) => changeRules(mine(), "u1", A, (list) => [...list, rule], id(n));
const rows = async () => (await cloud.db.query<Note & { user_id: string }>("select * from snippets order by created_at")).rows;
const put = (content: string, user = "u1", project = A) => cloud.db.query("insert into snippets (id, user_id, type, kind, title, content, project_id) values ($1,$2,'context','rules','Rules',$3,$4)", [id(77), user, content, project]);
/** Runs once, before the first request that `when` picks: somebody else was faster */
const meanwhile = (when: (r: { method: string; path: string }) => boolean, run: () => Promise<unknown>) => {
  const { ask } = cloud;
  let done = false;
  cloud.ask = async (request) => {
    if (!done && when({ method: request.method, path: request.url })) { done = true; await run(); }
    return ask.call(cloud, request);
  };
  return () => { cloud.ask = ask; };
};
before(async () => { cloud = await openCloud(); });
after(() => cloud.close());
beforeEach(async () => {
  cloud.failing = () => 0;
  await cloud.db.query("delete from snippets"); await cloud.db.query("delete from projects");
  await saveProject(mine(), "u1", { id: A, name: "Acme" }, true);
  await saveProject(cloud.as("u2"), "u2", { id: B, name: "Other" }, true);
});

describe("a project's rules", () => {
  it("are one note with a mark, one rule for each line", async () => {
    const first = await add("No emojis");
    assert.ok(first.state === "saved" && first.row?.kind === "rules");
    await add("Never say “cheap”", 2);
    const all = await rows();
    assert.equal(all.length, 1);
    assert.deepEqual([all[0].title, all[0].type, all[0].project_id, all[0].content], ["Rules", "context", A, "- No emojis\n- Never say “cheap”"]);
  });
  it("stand apart from the notes, and General has none", async () => {
    await add("No emojis");
    const { items } = (await readLibrary(mine(), "u1"))!;
    assert.equal(rulesOf(items, A)?.content, "- No emojis");
    assert.deepEqual(notesOf(items, A), []);
    assert.equal(rulesOf(items, null), null);
  });
  it("a rule that another device adds between reading and writing stays", async () => {
    await add("One");
    const stop = meanwhile((r) => r.method === "PATCH", () => cloud.db.query("update snippets set content = content || E'\\n- Theirs'"));
    const answer = await add("Mine");
    stop();
    assert.ok(answer.state === "saved" && answer.row?.content === "- One\n- Theirs\n- Mine");
  });
  it("the first rule on two devices at once makes one note with both", async () => {
    const stop = meanwhile((r) => r.method === "POST", () => put("- Theirs"));
    const answer = await add("Mine");
    stop();
    assert.ok(answer.state === "saved" && answer.row?.content === "- Theirs\n- Mine");
    assert.equal((await rows()).length, 1);
  });
  it("an answer that was lost does not write a rule twice", async () => {
    // The same id is there already, with this very rule
    await add("No emojis", 5);
    const again = await changeRules(mine(), "u1", A, (list) => (list.includes("No emojis") ? null : [...list, "No emojis"]), id(5));
    assert.ok(again.state === "saved" && again.row?.content === "- No emojis");
  });
  it("the last one takes the note along, unless another rule came in the meantime", async () => {
    await add("One");
    const drop = () => changeRules(mine(), "u1", A, (list) => { const at = findRule(list, { text: "One", at: 0 }); return at < 0 ? null : list.toSpliced(at, 1); }, id(9));
    const stop = meanwhile((r) => r.method === "DELETE", () => cloud.db.query("update snippets set content = E'- One\\n- Theirs'"));
    const kept = await drop();
    stop();
    assert.ok(kept.state === "saved" && kept.row?.content === "- Theirs");
    const gone = await changeRules(mine(), "u1", A, () => [], id(9));
    assert.deepEqual(gone, { state: "saved", row: null });
    assert.deepEqual(await rows(), []);
  });
  it("more than an upgrade reads is refused, but it can get shorter", async () => {
    const long = { state: "failed", message: "That’s more rules than an upgrade can read. Shorten or delete one." };
    assert.deepEqual(await changeRules(mine(), "u1", A, () => Array(21).fill("x".repeat(200)), id(1)), long);
    await put(Array(30).fill(`- ${"x".repeat(200)}`).join("\n"));
    assert.deepEqual(await add("One more"), long);
    assert.equal((await changeRules(mine(), "u1", A, (list) => list.slice(1), id(1))).state, "saved");
  });
  it("another account’s are never read or changed", async () => {
    await put("- Theirs", "u2", B);
    assert.equal((await changeRules(mine(), "u1", B, (list) => [...list, "Mine"], id(3))).state, "failed");
    assert.equal((await rows())[0].content, "- Theirs");
  });
  it("says so when it did not work", async () => {
    cloud.failing = () => 500;
    assert.deepEqual(await add("No emojis"), { state: "failed", message: "Couldn't save. Check your connection and try again." });
  });
  it("finds a rule where it is now", () => {
    assert.equal(findRule(["a", "b", "a"], { text: "a", at: 2 }), 2);
    assert.equal(findRule(["x", "a", "b"], { text: "b", at: 1 }), 2);
    assert.equal(findRule(["x"], { text: "b", at: 0 }), -1);
  });
});
