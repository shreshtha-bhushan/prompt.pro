import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { overview } from "../overview.ts";
import { nameFor } from "../name.ts";

const NOW = new Date(2026, 11, 28, 15).getTime();
const on = (daysAgo: number, hour = 12) => new Date(2026, 11, 28 - daysAgo, hour).getTime();

describe("the key numbers on Home", () => {
  it("counts this week and the week before by the user's own days", () => {
    const seen = overview([on(0), on(0), on(6, 0), on(7, 23), on(13), on(14)], [], NOW);
    assert.equal(seen.week, 3);
    assert.equal(seen.weekBefore, 2);
    assert.deepEqual(seen.days.slice(-7).map((d) => d.upgrades), [1, 0, 0, 0, 0, 0, 2]);
    assert.equal(seen.days.length, 30);
  });
  it("the score is the average of 30 days, the oldest upgrade first in its chart", () => {
    const seen = overview([], [{ at: on(1), before: 40, after: 90 }, { at: on(3), before: 20, after: 70 }, { at: on(31), before: 1, after: 1 }], NOW);
    assert.deepEqual(seen.score, { before: 30, after: 80, line: [70, 90] });
    assert.equal(overview([], [], NOW).score, null);
  });
  it("days in a row end today, or yesterday while today has none yet", () => {
    assert.equal(overview([on(0), on(1), on(2), on(4)], [], NOW).inARow, 3);
    assert.equal(overview([on(1), on(2)], [], NOW).inARow, 2);
    assert.equal(overview([on(2), on(3)], [], NOW).inARow, 0);
    assert.equal(overview([on(0), on(0), on(4), on(30)], [], NOW).active, 2);
  });
});

describe("what someone is called", () => {
  it("the full name, then the username, then the email up to the @", () => {
    assert.equal(nameFor({ fullName: "Asha Rao", username: "asha", email: "a@b.c" }), "Asha Rao");
    assert.equal(nameFor({ fullName: " ", username: "asha", email: "a@b.c" }), "asha");
    assert.equal(nameFor({ fullName: null, username: null, email: "bhushan.free@mail.com" }), "bhushan.free");
    assert.equal(nameFor({ fullName: null, username: null, email: null }), null);
  });
});
