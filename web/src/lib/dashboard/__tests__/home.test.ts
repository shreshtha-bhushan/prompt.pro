import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calendarStart, dayOf, readHome, timesSince } from "../home.ts";

/** Answers each table's questions in turn and remembers them */
function fake(answers: Record<string, { data?: unknown; count?: number; error?: unknown }[]>) {
  const asked: { table: string; steps: unknown[][] }[] = [];
  const from = (table: string) => {
    const one = { table, steps: [] as unknown[][] };
    asked.push(one);
    const answer = answers[table].shift() ?? { data: [] };
    const step: object = new Proxy({}, { get: (_t, name) => name === "then" ? (ok: (a: unknown) => void) => ok({ data: null, error: null, ...answer }) : (...args: unknown[]) => { one.steps.push([name, ...args]); return step; } });
    return step;
  };
  return { client: { from } as never, asked };
}
const has = (steps: unknown[][], ...step: unknown[]) => steps.some((s) => JSON.stringify(s) === JSON.stringify(step));

describe("what Home reads", () => {
  it("six upgrades, the times of 13 weeks, and the notes without their text", async () => {
    const row = { id: "a", created_at: "2026-12-28T10:00:00Z" };
    const { client, asked } = fake({ optimization_logs: [{ data: [row] }, { data: [{ created_at: row.created_at, score_before: 40, score_after: 82 }, { created_at: row.created_at, score_before: null, score_after: null }] }], snippets: [{ data: [{ id: "n", project_id: null }] }, { data: [] }] });
    const home = await readHome(client, "u1", new Date("2026-12-28T15:00:00Z").getTime());
    assert.deepEqual(home, { recent: [row], times: [Date.parse(row.created_at), Date.parse(row.created_at)], scores: [{ at: Date.parse(row.created_at), before: 40, after: 82 }], notes: [{ id: "n", project_id: null }] });
    for (const { steps } of asked) assert.ok(has(steps, "eq", "user_id", "u1"));
    assert.ok(!JSON.stringify(asked.filter((a) => a.table === "snippets")).includes("content"));
    assert.ok(has(asked.find((a) => a.table === "snippets")!.steps, "select", "id,project_id,kind,source_site"));
  });
  it("one part that can't be read leaves the others", async () => {
    const { client } = fake({ optimization_logs: [{ error: { message: "x" } }, { data: [] }], snippets: [{ error: { message: "x" } }] });
    assert.deepEqual(await readHome(client, "u1", Date.now()), { recent: null, times: [], scores: [], notes: null });
  });
});

describe("more than 1,000 upgrades", () => {
  it("the total is a count, and the squares get every time", async () => {
    const time = "2026-12-28T10:00:00Z";
    const { client, asked } = fake({ optimization_logs: [{ count: 1200 }, { data: Array(1000).fill({ created_at: time }) }, { data: Array(200).fill({ created_at: time }) }, { data: [] }] });
    const got = await timesSince(client, "u1", 0);
    assert.equal(got?.total, 1200);
    assert.equal(got?.times.length, 1200);
    assert.ok(has(asked[0].steps, "select", "id", { count: "exact", head: true }));
  });
});

it("the calendar begins on a Monday, 13 weeks with this one", () => {
  const start = new Date(calendarStart(new Date(2026, 11, 30, 15).getTime()));
  assert.deepEqual([start.getDay(), start.getHours(), start.getDate(), start.getMonth()], [1, 0, 5, 9]);
});
it("a day in an address is the user's own day", () => assert.equal(dayOf(new Date(2026, 0, 5).getTime()), "2026-01-05"));
