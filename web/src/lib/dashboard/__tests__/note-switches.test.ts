import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import "../../../../../shared/context-rules.js";
import type { Note } from "../../library-notes.ts";
import { isOn, notesInUse, readSwitches, setSwitch } from "../note-switches.ts";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } });
});
const note = (id: string, project_id: string | null, day = 1): Note => ({ id, type: "context", title: id, content: `text ${id}`, project_id, created_at: `2026-12-0${day}T10:00:00Z` });
const NOTES = [note("a2", "A", 2), note("a1", "A", 1), note("b1", "B"), note("g1", null), { ...note("prompt", null), type: "snippet" }];
const titles = (project: string | null, switches = readSwitches("u1")) => notesInUse(NOTES, project, switches).map((n) => n.title);

describe("which notes an upgrade in Studio uses", () => {
  it("without a choice: on in a project, off in General", () => {
    assert.deepEqual(titles("A"), ["a1", "a2"]);
    assert.deepEqual(titles(null), []);
  });
  it("a project never uses the notes of another place", () => {
    setSwitch("u1", "g1", true);
    assert.deepEqual(titles("A"), ["a1", "a2"]);
    assert.deepEqual(titles("B"), ["b1"]);
    assert.deepEqual(titles(null), ["g1"]);
    assert.deepEqual(titles("gone"), []);
  });
  it("keeps a choice for this person only", () => {
    setSwitch("u1", "a1", false);
    assert.deepEqual(titles("A"), ["a2"]);
    assert.deepEqual(titles("A", readSwitches("u2")), ["a1", "a2"]);
  });
  it("the same places as in the extension", () => {
    const { visibleBlocks } = (globalThis as unknown as { PromptProContext: { visibleBlocks: (blocks: unknown[], id: string | null) => { id: string }[] } }).PromptProContext;
    const blocks = NOTES.filter((n) => n.type === "context").map((n) => ({ id: n.id, projectId: n.project_id }));
    const on = Object.fromEntries(NOTES.map((n) => [n.id, true]));
    for (const place of ["A", "B", null, "gone"]) assert.deepEqual(titles(place, on).sort(), visibleBlocks(blocks, place).map((b) => b.id).sort());
  });
  it("works where the browser keeps nothing", () => {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    setSwitch("u3", "a1", false);
    assert.equal(isOn(NOTES[1], readSwitches("u3")), false);
  });
  it("something broken in the storage is no choice", () => {
    kept.set("promptpro_note_switches:u4", "{");
    assert.equal(isOn(NOTES[1], readSwitches("u4")), true);
  });
});
