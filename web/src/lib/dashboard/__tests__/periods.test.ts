import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buckets, change, summary, type Charge, type Fact, type Range } from "../periods.ts";

const zone = process.env.TZ;
afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });
const at = (iso: string) => Date.parse(iso);
const fact = (iso: string, more: Partial<Fact> = {}): Fact => ({ at: at(iso), site: "ChatGPT", strategy: "enhance", ...more });
const RANGES: Range[] = ["7d", "30d", "90d", "1y"];
const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);

describe("days are the user's own", () => {
  it("23:30 on the 5th in India counts on the 5th", () => {
    process.env.TZ = "Asia/Kolkata";
    const now = new Date(2026, 11, 6, 12).getTime();
    const s = summary([{ ...fact("2026-12-05T18:00:00Z") }], [], "7d", now);
    assert.deepEqual(s.series.filter((b) => b.upgrades).map((b) => b.label), ["Sat 5 Dec"]);
    assert.equal(s.activeDays, 1);
  });
  for (const tz of ["America/New_York", "Asia/Kolkata", "UTC"]) it(`every upgrade is in exactly one bucket, in ${tz}`, () => {
    process.env.TZ = tz;
    const now = new Date(2026, 10, 20, 15).getTime(); // the clocks changed on 1 November in New York
    const facts = Array.from({ length: 365 * 8 }, (_, i) => ({ ...fact("2026-01-01"), at: now - i * 3 * 3600e3 }));
    for (const range of RANGES) {
      const s = summary(facts, null, range, now);
      assert.equal(sum(s.series.map((b) => b.upgrades)), s.upgrades, range);
      assert.equal(sum(s.series.map((b) => b.credits)), s.credits, range);
      const all = buckets(range, now);
      for (const [i, b] of all.entries()) { assert.ok(b.from < b.to); if (i) assert.equal(b.from, all[i - 1].to); assert.equal(new Date(b.from).getHours(), 0); }
      if (s.previous) { assert.equal(sum(s.previous.series), s.previous.upgrades, range); assert.equal(sum(s.previous.creditSeries), s.previous.credits, range); }
    }
  });
  it("by day, day, week and month", () => {
    const now = new Date(2026, 11, 30, 15).getTime();
    assert.deepEqual(RANGES.map((r) => buckets(r, now).length), [7, 30, 13, 13]);
    assert.equal(buckets("90d", now).at(-1)!.label, "24 Dec to 30 Dec");
    assert.equal(buckets("1y", now).at(-1)!.label, "December 2026");
  });
});

describe("what is kept", () => {
  const now = new Date(2026, 11, 30, 15).getTime();
  it("there is no comparison with a time that was deleted", () => {
    assert.ok(summary([], [], "90d", now, 180).previous);
    assert.equal(summary([], [], "1y", now, 180).previous, null);
    assert.equal(summary([], [], "1y", now, 365).previous, null);
  });
  it("one year shows no empty months before that", () => assert.equal(buckets("1y", now, 180).length, 6)); // July to December
});

describe("credits", () => {
  const now = new Date(2026, 11, 30, 15).getTime();
  const facts = [fact("2026-12-29T10:00:00Z", { strategy: "elaborate" }), fact("2026-12-29T11:00:00Z")];
  it("charges are never called estimated", () => {
    const charges: Charge[] = [{ day: "2026-12-29", mode: "advanced", credits: 5, runs: 1 }, { day: "2026-12-20", mode: "max", credits: 10, runs: 1 }];
    const s = summary(facts, charges, "7d", now);
    assert.deepEqual([s.credits, s.estimated, s.modes], [5, false, { quick: 0, advanced: 1, max: 0 }]);
    assert.equal(s.previous?.credits, 10);
  });
  it("in Los Angeles in the evening the ledger is a day ahead: that is today", () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      const evening = Date.parse("2026-12-31T02:00:00Z"); // the 30th, 18:00 there
      const s = summary([{ at: evening - 60_000, site: "claude", strategy: "elaborate" }], [{ day: "2026-12-31", mode: "advanced", credits: 5, runs: 1 }], "7d", evening);
      assert.deepEqual([s.upgrades, s.credits, s.modes?.advanced, s.series.at(-1)?.credits], [1, 5, 1, 5]);
    } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  });
  it("without charges they are, and the modes are unknown", () => {
    const s = summary(facts, null, "7d", now);
    assert.deepEqual([s.credits, s.estimated, s.modes], [6, true, null]);
  });
});

describe("scores and changes", () => {
  const now = new Date(2026, 11, 30, 15).getTime();
  it("averages only upgrades that have both scores", () => {
    const s = summary([fact("2026-12-29T10:00:00Z", { before: 40, after: 80 }), fact("2026-12-29T10:00:00Z", { before: 45, after: 91 }), fact("2026-12-28T10:00:00Z")], [], "7d", now);
    assert.deepEqual(s.score, { before: 43, after: 86 });
    assert.deepEqual(s.series.filter((b) => b.score).length, 1);
    assert.equal(summary([fact("2026-12-29T10:00:00Z")], [], "7d", now).score, null);
  });
  it("from 0 there is no percentage", () => { assert.equal(change(5, 0), null); assert.equal(change(5, 4), 25); assert.equal(change(3, 4), -25); });
});
