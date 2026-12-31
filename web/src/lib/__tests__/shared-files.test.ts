import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { excerpt, fits, formatRules, howChecked, LIMITS, parseRules, rank } from "../shared/index.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("the extension's rules in the website", () => {
  const copies = readdirSync(new URL("../shared/", import.meta.url)).filter((name) => name.endsWith(".js"));
  it("there are three", () => assert.deepEqual(copies.sort(), ["context-rules.js", "find-notes.js", "rule-check.js"]));
  for (const name of copies) {
    it(`${name} is the same as the extension's`, () => {
      assert.ok(read(`../shared/${name}`) === read(`../../../../shared/${name}`), `Copy shared/${name} to web/src/lib/shared/${name}. The website's build can't read files outside web/.`);
    });
  }
  it("can be used", () => {
    assert.deepEqual(parseRules("- No emojis\n\n• Never say “cheap”"), ["No emojis", "Never say “cheap”"]);
    assert.equal(formatRules(["No emojis", " "]), "- No emojis");
    assert.equal(howChecked("No emojis"), "Looks for emojis");
    assert.equal(LIMITS.all, 12000);
    assert.deepEqual(rank("our prices", [{ id: "a", title: "Price list", content: "Lunch 12" }, { id: "b", title: "Voice", content: "Warm" }]).map((f) => f.note.id), ["a"]);
    assert.ok(excerpt("Lunch price 12", ["pric"]).some(([text, hit]) => hit && text === "price"));
    assert.equal(fits("", [{ title: "A", content: "x".repeat(5000) }])[0].used, 4000);
  });
});
