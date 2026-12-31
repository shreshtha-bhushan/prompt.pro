import { it } from "node:test";
import assert from "node:assert/strict";
import { getUpgradeFacts } from "../facts.ts";

/** A table that gives at most 1,000 rows for one question, as Supabase does */
function table(rows: number) {
  const asked: string[] = [];
  const all = Array.from({ length: rows }, (_, i) => ({ created_at: new Date(Date.UTC(2026, 11, 30) - i * 1000).toISOString(), site: "dashboard (manual)", strategy: "role", score_before: 40, score_after: 80 }));
  const client = { from: () => { const step: Record<string, unknown> = {}; for (const name of ["eq", "gte", "order"]) step[name] = () => step; step.select = (c: string) => { asked.push(c); return step; }; step.range = async (a: number, b: number) => ({ data: all.slice(a, Math.min(b + 1, a + 1000)), error: null }); return step; } };
  return { client: client as never, asked };
}
it("reads past the first 1,000", async () => {
  const got = await getUpgradeFacts(table(2300).client, "u1", "plus");
  assert.equal(got.facts.length, 2300);
  assert.equal(got.complete, true);
  assert.deepEqual(got.facts[0], { at: Date.UTC(2026, 11, 30), site: "Studio", strategy: "role", before: 40, after: 80 });
});
it("stops at the newest 10,000 and says so", async () => {
  const got = await getUpgradeFacts(table(10_500).client, "u1", "max");
  assert.deepEqual([got.facts.length, got.complete], [10_000, false]);
});
it("on Free the scores do not leave the server", async () => {
  const { client, asked } = table(3);
  const got = await getUpgradeFacts(client, "u1", "free");
  assert.ok(!JSON.stringify(got).match(/before|after/));
  assert.ok(asked.every((c) => !c.includes("score")));
});
it("what could not be read is an error, not an empty page", async () => {
  const client = { from: () => { const s: Record<string, unknown> = {}; for (const n of ["select", "eq", "gte", "order"]) s[n] = () => s; s.range = async () => ({ data: null, error: { message: "x" } }); return s; } };
  await assert.rejects(getUpgradeFacts(client as never, "u1", "plus"));
});
