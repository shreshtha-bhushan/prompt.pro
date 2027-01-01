/** What Home shows of the upgrades and notes. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scored } from "./overview.ts";
import { readAll } from "./read-all.ts";
import { nextPage, type Upgrade } from "./rows.ts";

type Db = Pick<SupabaseClient, "from">;
export interface NotePlace { id: string; project_id: string | null; kind?: string | null; source_site?: string | null }
/** A part that could not be read is null, never empty. */
export interface Home { recent: Upgrade[] | null; times: number[] | null; scores: Scored[] | null; notes: NotePlace[] | null }

const LOGS = "optimization_logs";
const DAY = 24 * 60 * 60 * 1000;
/** Supabase gives no more for one question. With this many, there may be others. */
export const FIRST_TIMES = 1000;
/** 13 weeks and a day: the server does not know where midnight is for the user */
const DAYS = 92;

export async function readHome(client: Db, userId: string, now: number): Promise<Home> {
  const [recent, times, notes] = await Promise.all([
    nextPage(client, userId, { size: 6 }).then((page) => page.rows, () => null),
    client.from(LOGS).select("created_at,score_before,score_after").eq("user_id", userId).gte("created_at", new Date(now - DAYS * DAY).toISOString()).order("created_at", { ascending: false }).limit(FIRST_TIMES),
    readAll<NotePlace>((from, to) => client.from("snippets").select("id,project_id,kind,source_site").eq("user_id", userId).eq("type", "context").order("id").range(from, to), Infinity),
  ]);
  return { recent, times: times.data && toTimes(times.data), scores: times.data && toScores(times.data), notes: notes && notes.rows };
}
type Row = { created_at: string; score_before: number | null; score_after: number | null };
const toScores = (rows: Row[]) => rows.flatMap((r) => (r.score_before === null || r.score_after === null ? [] : [{ at: Date.parse(r.created_at), before: r.score_before, after: r.score_after }]));
const toTimes = (rows: { created_at: string }[]) => rows.map((row) => Date.parse(row.created_at));

/** For accounts with more than the first question gave: the counted total, and the time of each. Null when it could not be read. */
export async function timesSince(client: Db, userId: string, since: number): Promise<{ total: number; times: number[] } | null> {
  const from = new Date(since).toISOString();
  const [{ count, error }, all] = await Promise.all([
    client.from(LOGS).select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", from),
    readAll<{ created_at: string }>((a, b) => client.from(LOGS).select("created_at").eq("user_id", userId).gte("created_at", from).order("created_at", { ascending: false }).order("id").range(a, b)),
  ]);
  return error || count === null || !all ? null : { total: count, times: toTimes(all.rows) };
}

/** Where the calendar begins: the Monday 12 weeks before this week's */
export function calendarStart(now: number): number {
  const today = new Date(now);
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) - 12 * 7).getTime();
}
/** The user's own day, as History's address has it */
export function dayOf(time: number): string {
  const day = new Date(time);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}
