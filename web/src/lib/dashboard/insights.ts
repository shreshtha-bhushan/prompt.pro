/** Sentences from the user's own numbers. Each is only said when there is enough behind it. */
import { mean, type Charge, type Fact } from "./periods.ts";
import { strategyName } from "./rows.ts";

const FEW = 3;
const DAY = 864e5;

function most<T>(all: Map<T, number>): [T, number] | null {
  const [first, second] = [...all].sort((a, b) => b[1] - a[1]);
  return first && first[1] > (second?.[1] ?? 0) ? first : null;
}
const tally = <T>(facts: Fact[], of: (f: Fact) => T) => facts.reduce((all, f) => all.set(of(f), (all.get(of(f)) ?? 0) + 1), new Map<T, number>());

export function insights(facts: Fact[]): string[] {
  if (facts.length < FEW) return [];
  const said: string[] = [];

  const sites = tally(facts, (f) => f.site);
  const site = sites.size > 1 && most(sites);
  if (site) said.push(`You upgrade most in ${site[0]}: ${Math.round((100 * site[1]) / facts.length)}% of all.`);

  const scored = facts.filter((f) => f.before !== undefined && f.after !== undefined);
  const score = scored.length >= FEW ? mean(scored) : null;
  if (score && score.after > score.before) said.push(`A prompt gains ${score.after - score.before} points on average, from ${score.before} to ${score.after}.`);

  const enough = [...tally(scored, (f) => strategyName(f.strategy))].filter(([name, n]) => name && n >= FEW);
  if (enough.length > 1) {
    const best = most(new Map(enough.map(([name]) => { const s = mean(scored.filter((f) => strategyName(f.strategy) === name))!; return [name, s.after - s.before]; })));
    if (best && best[1] > 0) said.push(`${best[0]} gains the most: ${best[1]} points on average.`);
  }

  const day = facts.length >= 8 && most(tally(facts, (f) => new Date(f.at).toLocaleDateString("en-GB", { weekday: "long" })));
  if (day) said.push(`${day[0]} is your busiest day.`);
  return said;
}

/** How fast credits are used, over the last 30 UTC days or since the first use. `emptyAt`: when they end, unless they are renewed before. */
export function pace(charges: Charge[] | null, left: number, resetAt: string | null, now: number): { perDay: number; emptyAt: number | null } | null {
  const ago = (c: Charge) => Math.floor(now / DAY) - Date.parse(c.day) / DAY;
  const recent = (charges ?? []).filter((c) => ago(c) >= 0 && ago(c) < 30);
  const used = recent.reduce((sum, c) => sum + c.credits, 0);
  const days = Math.max(0, ...recent.map(ago)) + 1;
  if (used <= 0 || days < 7) return null;
  const perDay = used / days;
  const emptyAt = now + (left / perDay) * DAY;
  return { perDay, emptyAt: resetAt && emptyAt >= Date.parse(resetAt) ? null : emptyAt };
}
