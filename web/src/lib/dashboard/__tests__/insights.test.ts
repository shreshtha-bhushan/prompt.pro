import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { insights, pace } from "../insights.ts";
import { strategyName } from "../rows.ts";
import type { Fact } from "../periods.ts";

const NOW = new Date(2026, 11, 30, 15).getTime(); // a Wednesday
const DAY = 864e5;
const fact = (days: number, more: Partial<Fact> = {}): Fact => ({ at: NOW - days * DAY, site: "ChatGPT", strategy: "enhance", ...more });
const times = (n: number, one: (i: number) => Fact) => Array.from({ length: n }, (_, i) => one(i));

describe("insights", () => {
  it("names the site that is used most, with its share", () => {
    assert.deepEqual(insights([fact(0), fact(1), fact(2), fact(3, { site: "Claude" })]), ["You upgrade most in ChatGPT: 75% of all."]);
  });
  it("says nothing about a site when two are equal, or when there is only one", () => {
    assert.deepEqual(insights([fact(0), fact(1), fact(2, { site: "Claude" }), fact(3, { site: "Claude" })]), []);
    assert.deepEqual(insights(times(4, fact)), []);
  });
  it("says nothing from fewer than 3 upgrades", () => {
    assert.deepEqual(insights([fact(0), fact(1)]), []);
    assert.deepEqual(insights([]), []);
  });
  it("says how much the score rises", () => {
    assert.deepEqual(insights(times(3, (i) => fact(i, { before: 40, after: 81 }))), ["A prompt gains 41 points on average, from 40 to 81."]);
    assert.deepEqual(insights(times(3, (i) => fact(i, { before: 80, after: 78 }))), []); // no gain is not praised
  });
  it("names the strategy with the largest gain, when at least two have 3 scores each", () => {
    const some = [...times(3, (i) => fact(i, { before: 40, after: 60 })), ...times(3, (i) => fact(i, { strategy: "role", before: 40, after: 90 }))];
    assert.ok(insights(some).includes(`${strategyName("role")} gains the most: 50 points on average.`));
    assert.ok(!insights(some.slice(0, 5)).some((s) => s.includes("the most:")));
  });
  it("names the busiest weekday from 8 upgrades on", () => {
    const all = [...times(5, () => fact(0)), fact(1), fact(2), fact(3)];
    assert.ok(insights(all).includes("Wednesday is your busiest day."));
    assert.ok(!insights(all.slice(1)).some((s) => s.includes("busiest")));
  });
});

describe("pace", () => {
  const utc = (days: number) => new Date(NOW - days * DAY).toISOString().slice(0, 10);
  const paid = (days: number, credits: number) => ({ day: utc(days), mode: "quick" as const, credits, runs: 1 });
  it("is the average of the last 30 days, and tells when the credits end before they are renewed", () => {
    const p = pace([paid(0, 100), paid(29, 200), paid(40, 999)], 50, new Date(NOW + 20 * DAY).toISOString(), NOW)!;
    assert.equal(p.perDay, 10);
    assert.equal(p.emptyAt, NOW + 5 * DAY);
  });
  it("has no end when they are renewed first", () => {
    assert.equal(pace([paid(0, 100), paid(29, 200)], 500, new Date(NOW + 20 * DAY).toISOString(), NOW)!.emptyAt, null);
  });
  it("counts from the first day of someone new, and says nothing before a week has passed", () => {
    assert.equal(pace([paid(0, 30), paid(9, 70)], 500, null, NOW)!.perDay, 10);
    assert.equal(pace([paid(0, 30), paid(3, 70)], 500, null, NOW), null);
  });
  it("is unknown without the ledger or without use", () => {
    assert.equal(pace(null, 500, null, NOW), null);
    assert.equal(pace([], 500, null, NOW), null);
    assert.equal(pace([paid(0, 0), paid(20, 0)], 500, null, NOW), null);
  });
});
