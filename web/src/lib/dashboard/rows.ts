import type { SupabaseClient } from "@supabase/supabase-js";
import { STRATEGIES } from "../../ui/lib/strategies.ts";
import { likePattern } from "./search.ts";

type Db = Pick<SupabaseClient, "from">;
type Row = { id: string };
export interface Upgrade {
  id: string;
  site: string | null;
  strategy: string | null;
  original_prompt: string | null;
  upgraded_prompt: string | null;
  score_before: number | null;
  score_after: number | null;
  created_at: string;
}
/** `since`: with the biggest improvement first, how far back the comparison goes */
export interface Page<T> { rows: T[]; more: boolean; since?: string }

const COLUMNS = "id,site,strategy,original_prompt,upgraded_prompt,score_before,score_after,created_at";
const TABLE = "optimization_logs";
export const PAGE_ROWS = 100;
/** The database has no column for the improvement, so this many are compared here. */
const COMPARED = 1000;

/** The sites one can filter by. Studio stores its upgrades as "Dashboard (Manual)". */
export const SITES = [
  { value: "chatgpt", label: "ChatGPT", like: "chatgpt" },
  { value: "claude", label: "Claude", like: "claude" },
  { value: "gemini", label: "Gemini", like: "gemini" },
  { value: "grok", label: "Grok", like: "grok" },
  { value: "studio", label: "Studio", like: "dashboard%" },
];
const OTHER_NAMES: Record<string, string> = { deepseek: "DeepSeek", unknown: "" };
export function siteName(site: string | null): string {
  const low = (site ?? "").toLowerCase();
  if (low.startsWith("dashboard")) return "Studio";
  return SITES.find((s) => s.value === low)?.label ?? OTHER_NAMES[low] ?? (site ?? "").charAt(0).toUpperCase() + (site ?? "").slice(1);
}

const STRATEGY_NAMES: Record<string, string> = { ...Object.fromEntries(STRATEGIES.map((s) => [s.value, s.label])), role: "Expert", cot: "Chain of thought", fewshot: "Examples" };
export const strategyName = (strategy: string | null) => STRATEGY_NAMES[strategy ?? ""] ?? "";

/** From midnight to midnight where the user is. Null when it is no day. */
export function dayRange(day: string | null): { from: string; to: string } | null {
  const [, year, month, date] = (/^(\d{4})-(\d\d)-(\d\d)$/.exec(day ?? "") ?? []).map(Number);
  const from = new Date(year, month - 1, date);
  if (from.getMonth() !== month - 1 || from.getDate() !== date) return null;
  return { from: from.toISOString(), to: new Date(year, month - 1, date + 1).toISOString() };
}

/** The last `days` days with today, from midnight to midnight where the user is */
export function lastDays(days: number, now: number): { from: string; to: string } {
  const at = new Date(now);
  const day = (n: number) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n).toISOString();
  return { from: day(1 - days), to: day(1) };
}

/**
 * The rows on screen with news from the server. New ones go on top. `fresh` is the newest part of the list, so a row that
 * stands above its last one and is not in it was deleted elsewhere. `hidden` rows are being deleted here.
 */
export function mergeRows<T extends Row>(shown: T[], fresh: T[], hidden: ReadonlySet<string>): T[] {
  const read = new Set(fresh.map((row) => row.id));
  const last = shown.findLastIndex((row) => read.has(row.id));
  // As far as it was read again, the new answer is right, also about the order
  return [...fresh, ...shown.slice(last + 1)].filter((row) => !hidden.has(row.id));
}

const NONE: ReadonlySet<string> = new Set();
/** The list after its newest part was read again. Older rows stay, unless that would leave a gap between them and the new ones. */
export function renew<T extends Row>(shown: Page<T>, fresh: Page<T>): Page<T> {
  const known = new Set(shown.rows.map((row) => row.id));
  if (!fresh.more || !fresh.rows.some((row) => known.has(row.id))) return fresh;
  return { ...shown, rows: mergeRows(shown.rows, fresh.rows, NONE) };
}

/** `jump`: the biggest improvement first. `score`: the highest score first. Both leave out what has no score. */
export type Sort = "new" | "old" | "jump" | "score";
export interface Asked {
  query?: string;
  /** A value of `SITES` */
  site?: string;
  /** A value of `STRATEGIES` */
  strategy?: string;
  sort?: Sort;
  day?: { from: string; to: string } | null;
  /** The last row there is. The page begins after it. */
  after?: Upgrade;
  size?: number;
}
type Dated = Pick<Upgrade, "id" | "created_at">;
type Scored = Dated & Pick<Upgrade, "score_before" | "score_after">;
const newestFirst = (a: Dated, b: Dated) => (a.created_at !== b.created_at ? (a.created_at < b.created_at ? 1 : -1) : a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
const gain = (row: Scored) => row.score_after! - row.score_before!;
const highestFirst = (a: Scored, b: Scored) => b.score_after! - a.score_after! || newestFirst(a, b);
const biggestFirst = (a: Scored, b: Scored) => gain(b) - gain(a) || newestFirst(a, b);

/** One page of the history. It continues after a row, not after a number of rows, so new upgrades shift nothing. Throws when it could not be read. */
export async function nextPage(client: Db, userId: string, { query = "", site = "", strategy = "", sort = "new", day, after, size = PAGE_ROWS }: Asked, signal: AbortSignal = new AbortController().signal): Promise<Page<Upgrade>> {
  const like = query.trim() && likePattern(query);
  const where = SITES.find((s) => s.value === site)?.like;
  type Question = ReturnType<typeof base>;
  const base = (columns: string) => client.from(TABLE).select(columns).eq("user_id", userId);
  // One question for each column: what is typed then never becomes a part of an or() filter. The first `most` of both are among the first `most` of each.
  const first = async <T extends Dated>(columns: string, most: number, compare: (a: T, b: T) => number, narrow: (question: Question) => Question) => {
    const ascending = sort === "old";
    const answers = await Promise.all((like ? ["original_prompt", "upgraded_prompt"] : [""]).map((column) => {
      let question = base(columns);
      if (column) question = question.ilike(column, like);
      if (where) question = question.ilike("site", where);
      if (strategy) question = question.eq("strategy", strategy);
      if (day) question = question.gte("created_at", day.from).lt("created_at", day.to);
      question = narrow(question);
      if (sort === "score") question = question.order("score_after", { ascending: false });
      return question.order("created_at", { ascending }).order("id", { ascending }).limit(most).abortSignal(signal);
    }));
    const rows = new Map(answers.flatMap(({ data, error }) => { if (error) throw error; return data as unknown as T[]; }).map((row) => [row.id, row]));
    return [...rows.values()].sort(compare).slice(0, most);
  };

  if (sort !== "jump") {
    const compare = sort === "score" ? highestFirst : sort === "old" ? (a: Upgrade, b: Upgrade) => newestFirst(b, a) : newestFirst;
    const rows = await first<Upgrade>(COLUMNS, size + 1, compare, (question) => {
      const scored = sort === "score" ? question.not("score_after", "is", null) : question;
      if (!after) return scored;
      const than = sort === "old" ? "gt" : "lt";
      const same = `created_at.eq."${after.created_at}",id.${than}.${after.id}`;
      const later = `created_at.${than}."${after.created_at}"`;
      const score = `score_after.eq.${after.score_after}`;
      return scored.or(sort === "score" ? `score_after.lt.${after.score_after},and(${score},${later}),and(${score},${same})` : `${later},and(${same})`);
    });
    return { rows: rows.slice(0, size), more: rows.length > size };
  }

  const compared = await first<Scored>("id,score_before,score_after,created_at", COMPARED, newestFirst, (question) => question.not("score_before", "is", null).not("score_after", "is", null));
  const since = compared.at(-1)?.created_at;
  const left = compared.sort(biggestFirst).filter((row) => !after || biggestFirst(after, row) < 0);
  const ids = left.slice(0, size).map((row) => row.id);
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / PAGE_ROWS) }, (_, i) => base(COLUMNS).in("id", ids.slice(i * PAGE_ROWS, (i + 1) * PAGE_ROWS)).abortSignal(signal)));
  const rows = parts.flatMap(({ data, error }) => { if (error) throw error; return data as unknown as Upgrade[]; });
  return { rows: rows.sort(biggestFirst), more: left.length > size, since };
}

const ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
/** Null when it is gone. Throws when that could not be asked. */
export async function oneUpgrade(client: Db, userId: string, id: string): Promise<Upgrade | null> {
  if (!ID.test(id)) return null;
  const { data, error } = await client.from(TABLE).select(COLUMNS).eq("user_id", userId).eq("id", id).limit(1);
  if (error) throw error;
  return (data as unknown as Upgrade[])[0] ?? null;
}

/** Answers whether it worked. */
export const deleteUpgrade = async (client: Db, userId: string, id: string) => !(await client.from(TABLE).delete().eq("user_id", userId).eq("id", id)).error;
export const clearUpgrades = async (client: Db, userId: string) => !(await client.from(TABLE).delete().eq("user_id", userId)).error;
