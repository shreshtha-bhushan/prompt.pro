/** The key numbers on Home, counted in the browser: only it knows where the user's days begin. */
export interface Scored { at: number; before: number; after: number }
export interface Overview {
  /** Upgrades of the last 7 days, and of the 7 before */
  week: number;
  weekBefore: number;
  /** The last 30 days, today last */
  days: { from: number; upgrades: number }[];
  /** Days of these 30 with an upgrade */
  active: number;
  inARow: number;
  /** Averages of the last 30 days, and each upgrade's new score, the oldest first */
  score: { before: number; after: number; line: number[] } | null;
}

const DAYS = 30;
const LINE = 24;

export function overview(times: number[], scores: Scored[], now: number): Overview {
  const today = new Date(now);
  const midnight = (away: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - away).getTime();
  const between = (from: number, to: number) => times.filter((t) => t >= midnight(from) && t < midnight(to)).length;
  const days = Array.from({ length: DAYS }, (_, i) => ({ from: midnight(DAYS - 1 - i), upgrades: between(DAYS - 1 - i, DAYS - 2 - i) }));

  let inARow = 0;
  for (let i = between(0, -1) ? 0 : 1; between(i, i - 1); i++) inARow++;

  const own = scores.filter((s) => s.at >= midnight(DAYS - 1)).sort((a, b) => a.at - b.at);
  const mean = (key: "before" | "after") => Math.round(own.reduce((sum, s) => sum + s[key], 0) / own.length);
  return {
    week: between(6, -1), weekBefore: between(13, 6), days, inARow,
    active: days.filter((d) => d.upgrades).length,
    score: own.length ? { before: mean("before"), after: mean("after"), line: own.slice(-LINE).map((s) => s.after) } : null,
  };
}
