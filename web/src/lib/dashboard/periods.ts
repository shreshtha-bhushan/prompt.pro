/** Counts upgrades by the user's own days. The server sends facts; only the browser knows the time zone. */
import { shortDate } from "../../ui/lib/format.ts";
import type { OptimizationMode } from "../plans.ts";
import { upgradeCost } from "./costs.ts";

export interface Fact { at: number; site: string; strategy: string; before?: number; after?: number }
/** What the credit ledger says about one day and mode. Its days are UTC days. */
export interface Charge { day: string; mode: OptimizationMode; credits: number; runs: number }
export type Range = "7d" | "30d" | "90d" | "1y";
export const DAYS: Record<Range, number> = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 };

/** From `from` up to, but without, `to`. `tick`: the short name on an axis. */
export interface Bucket { from: number; to: number; label: string; tick: string }
interface Score { before: number; after: number }
interface Counted extends Bucket { upgrades: number; credits: number; score: Score | null }
export interface Summary {
  upgrades: number;
  credits: number;
  /** The credits are worked out from the strategies, because the ledger could not be read */
  estimated: boolean;
  modes: Record<OptimizationMode, number> | null;
  score: Score | null;
  activeDays: number;
  days: number;
  series: Counted[];
  current: Fact[];
  /** Null when the period before is not kept any more */
  previous: { upgrades: number; credits: number; score: Score | null; activeDays: number; series: number[]; creditSeries: number[] } | null;
}

/** Midnight here, some days from the day of `now` */
const day = (now: number, away: number) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + away).getTime(); };
const weekday = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short" });

/** Whole days: one for each of 7 or 30 days, one for each week of 90 days, one for each month of a year. */
export function buckets(range: Range, now: number, kept = 365): Bucket[] {
  const days = Math.min(DAYS[range], kept);
  const make = (from: number, to: number): Bucket => {
    const last = to - 1;
    const label = range === "90d" ? `${shortDate(from, now)} to ${shortDate(last, now)}` : range === "1y" ? new Date(from).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : `${weekday(from)} ${shortDate(from, now)}`;
    return { from, to, label, tick: range === "1y" ? new Date(from).toLocaleDateString("en-GB", { month: "short" }) : shortDate(from, now) };
  };
  const all: Bucket[] = [];
  if (range === "1y") {
    for (let from = day(now, 1 - days), end = day(now, 1); from < end;) {
      const d = new Date(from);
      const to = Math.min(end, new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime());
      all.push(make(from, to));
      from = to;
    }
    return all;
  }
  const step = range === "90d" ? 7 : 1;
  for (let end = 1; end > 1 - days; end -= step) all.unshift(make(day(now, Math.max(1 - days, end - step)), day(now, end)));
  return all;
}

export const mean = (facts: Fact[]): Score | null => {
  const scored = facts.filter((f) => f.before !== undefined && f.after !== undefined);
  const average = (key: "before" | "after") => Math.round(scored.reduce((sum, f) => sum + f[key]!, 0) / scored.length);
  return scored.length ? { before: average("before"), after: average("after") } : null;
};
const local = (utcDay: string) => { const [y, m, d] = utcDay.split("-").map(Number); return new Date(y, m - 1, d).getTime(); };
const within = <T>(all: T[], time: (one: T) => number, from: number, to: number) => all.filter((one) => time(one) >= from && time(one) < to);

export function summary(facts: Fact[], charges: Charge[] | null, range: Range, now: number, kept = 365): Summary {
  // In the evening west of London the ledger has tomorrow's date already
  const today = day(now, 0);
  const paidOn = (c: Charge) => Math.min(local(c.day), today);
  const count = (parts: { from: number; to: number }[]) => {
    const from = parts[0].from;
    const to = parts.at(-1)!.to;
    const own = within(facts, (f) => f.at, from, to);
    const paid = charges && within(charges, paidOn, from, to);
    const cost = (f: Fact[], c: Charge[] | null) => (c ? c.reduce((sum, one) => sum + one.credits, 0) : f.reduce((sum, one) => sum + upgradeCost(one.strategy), 0));
    return {
      own, paid, upgrades: own.length, credits: cost(own, paid), score: mean(own), activeDays: new Set(own.map((f) => day(f.at, 0))).size,
      parts: parts.map((part) => { const mine = within(own, (f) => f.at, part.from, part.to); return { upgrades: mine.length, score: mean(mine), credits: cost(mine, paid && within(paid, paidOn, part.from, part.to)) }; }),
    };
  };
  const now1 = buckets(range, now, kept);
  const { own, paid, parts, ...figures } = count(now1);
  const days = DAYS[range];
  const before = kept >= days * 2 ? count(now1.map((b) => ({ from: day(b.from, -days), to: day(b.to, -days) }))) : null;
  return {
    ...figures, days, estimated: !charges, current: own,
    modes: paid && paid.reduce((sum, c) => ({ ...sum, [c.mode]: sum[c.mode] + c.runs }), { quick: 0, advanced: 0, max: 0 }),
    series: now1.map((b, i) => ({ ...b, ...parts[i] })),
    previous: before && { upgrades: before.upgrades, credits: before.credits, score: before.score, activeDays: before.activeDays, series: before.parts.map((p) => p.upgrades), creditSeries: before.parts.map((p) => p.credits) },
  };
}

/** In percent. From nothing there is none. */
export const change = (now: number, before: number) => (before > 0 ? Math.round((100 * (now - before)) / before) : null);
