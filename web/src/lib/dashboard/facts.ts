/** The upgrades of the last year, without their texts. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanTier } from "../plans.ts";
import type { Fact } from "./periods.ts";
import { readAll } from "./read-all.ts";
import { siteName } from "./rows.ts";

export const MOST_FACTS = 10_000;
const DAY = 24 * 60 * 60 * 1000;
interface Row { created_at: string; site: string | null; strategy: string | null; score_before?: number | null; score_after?: number | null }

/** The newest first. Without Plus or Ultra the scores stay on the server. Throws when they could not be read. */
export async function getUpgradeFacts(client: Pick<SupabaseClient, "from">, userId: string, tier: PlanTier): Promise<{ facts: Fact[]; complete: boolean }> {
  const scores = tier !== "free";
  const since = new Date(Date.now() - 366 * DAY).toISOString();
  const read = await readAll<Row>((from, to) => client.from("optimization_logs").select(`created_at,site,strategy${scores ? ",score_before,score_after" : ""}`).eq("user_id", userId).gte("created_at", since)
    .order("created_at", { ascending: false }).order("id").range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>, MOST_FACTS);
  if (!read) throw new Error("Upgrades unavailable");
  return {
    complete: read.complete,
    facts: read.rows.map((row) => ({
      at: Date.parse(row.created_at), site: siteName(row.site) || "Other", strategy: row.strategy ?? "",
      ...(scores && typeof row.score_before === "number" && !!row.score_after && { before: row.score_before, after: row.score_after }),
    })),
  };
}
