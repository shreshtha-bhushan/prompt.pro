import assert from "node:assert/strict";
import { beforeEach, it } from "node:test";
import { putDraft, takeDraft } from "../draft.ts";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } });
});

it("a text is handed over once", () => {
  putDraft("u1", "write a poem", "p1");
  assert.deepEqual(takeDraft("u1"), { text: "write a poem", projectId: "p1" });
  assert.equal(takeDraft("u1"), null);
});
it("nobody else gets it", () => {
  putDraft("u1", "secret", null);
  assert.equal(takeDraft("u2"), null);
});
it("also where the browser keeps nothing", () => {
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get() { throw new Error("blocked"); } });
  putDraft("u1", "write a poem", null);
  assert.deepEqual(takeDraft("u1"), { text: "write a poem", projectId: null });
  assert.equal(takeDraft("u1"), null);
});
it("something broken in the storage is no draft", () => {
  kept.set("promptpro_draft:u1", "{");
  assert.equal(takeDraft("u1"), null);
});
