import assert from "node:assert/strict";
import { it } from "node:test";
import type { Note } from "../../library-notes.ts";
import { exportName, exportText } from "../export.ts";

const note = (more: Partial<Note>): Note => ({ id: "n", type: "context", title: "Voice", content: "Warm.\nShort sentences.", project_id: "A", created_at: "2026-12-01T10:00:00Z", ...more });
const NOW = new Date(2026, 11, 30, 15).getTime();

it("has the rules, then every note with its source", () => {
  assert.equal(exportText("Acme", [
    note({ id: "r", kind: "rules", title: "Rules", content: "- No emojis\n- Never say “cheap”" }),
    note({}),
    note({ title: "Prices", content: "  Lunch 12\r\nDinner 24\n", source_site: "web", source_url: "https://example.com/menu" }),
    note({ title: "Plan", content: "Ship it.", source_site: "chatgpt", source_url: "https://chatgpt.com/c/1" }),
  ], NOW), [
    "Acme", "Exported from PromptPro on 30 December 2026", "",
    "RULES", "- No emojis", "- Never say “cheap”", "",
    "Voice", "Warm.", "Short sentences.", "",
    "Prices", "From https://example.com/menu", "Lunch 12", "Dinner 24", "",
    "Plan", "From https://chatgpt.com/c/1", "Ship it.", "",
  ].join("\r\n"));
});
it("a note without a title still has a line of its own", () => {
  assert.match(exportText("Acme", [note({ title: null })], NOW), /\r\nUntitled\r\nWarm\./);
});
it("the file has a name that every system takes", () => {
  assert.equal(exportName('Acme: "Q1" / plan?'), "Acme Q1 plan.txt");
  assert.equal(exportName("???"), "PromptPro notes.txt");
  assert.equal(exportName("CON"), "CON notes.txt");
  assert.equal(exportName("  Acme.  "), "Acme.txt");
  assert.equal(exportName("Ångström 東京"), "Ångström 東京.txt");
  const long = exportName("x".repeat(200));
  assert.equal(long.length, 80);
  assert.ok(long.endsWith(".txt"));
  assert.ok(!/\p{Surrogate}/u.test(exportName("😀".repeat(60))));
});
