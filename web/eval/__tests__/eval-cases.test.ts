import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { protectPrompt, restoreProtected } from "../../src/lib/engine/protect.ts";
import { TASK_TYPES } from "../../src/lib/engine/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CASES_PATH = path.join(__dirname, "..", "cases.jsonl");

describe("eval/cases.jsonl integrity", () => {
  const lines = fs
    .readFileSync(CASES_PATH, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  const cases = lines.map((l) => JSON.parse(l));

  it("contains exactly 40 unique cases", () => {
    assert.equal(cases.length, 40);
    const ids = new Set(cases.map((c) => c.id));
    assert.equal(ids.size, 40);
  });

  it("covers all 6 task types and required challenge tags", () => {
    const types = new Set(cases.map((c) => c.taskType));
    for (const t of TASK_TYPES) {
      assert.ok(types.has(t), `Missing taskType: ${t}`);
    }

    const tags = new Set(cases.flatMap((c) => c.tags));
    for (const required of [
      "trivial",
      "vague",
      "contradictory",
      "code",
      "injection",
    ]) {
      assert.ok(tags.has(required), `Missing required tag: ${required}`);
    }
  });

  it("round-trips every eval prompt byte-for-byte through protectPrompt/restoreProtected", () => {
    for (const c of cases) {
      const p = protectPrompt(c.prompt);
      const r = restoreProtected(p.protectedText, p);
      assert.equal(
        r.restoredText,
        c.prompt,
        `Round-trip mismatch on case ${c.id}`
      );
      assert.deepEqual(r.missingTokens, [], `Missing tokens on ${c.id}`);
      assert.deepEqual(r.duplicatedTokens, [], `Duplicated tokens on ${c.id}`);
      assert.deepEqual(r.leftoverTokens, [], `Leftover tokens on ${c.id}`);
    }
  });

  it("defines mustKeep and mustNotAdd arrays on every case", () => {
    for (const c of cases) {
      assert.ok(Array.isArray(c.mustKeep) && c.mustKeep.length > 0, `${c.id} missing mustKeep`);
      assert.ok(Array.isArray(c.mustNotAdd), `${c.id} missing mustNotAdd`);
    }
  });
});
