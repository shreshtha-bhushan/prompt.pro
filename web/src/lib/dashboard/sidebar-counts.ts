import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "./read-all.ts";

export type ProjectCount = { id: string; name: string; notes?: number };
/** What could not be read is left out, so that nobody sees a 0 that is not true. */
export type Counts = { historyCount?: number; libraryCount?: number; generalNotes?: number; projects?: ProjectCount[] };

export async function countThings(client: Pick<SupabaseClient, "from">, userId: string): Promise<Counts> {
  const [upgrades, prompts, notes, projects] = await Promise.all([
    client.from("optimization_logs").select("id", { count: "exact", head: true }).eq("user_id", userId),
    client.from("snippets").select("id", { count: "exact", head: true }).eq("user_id", userId).or("type.is.null,type.neq.context"),
    readAll<{ project_id: string | null; kind: string | null }>((from, to) => client.from("snippets").select("project_id,kind").eq("user_id", userId).eq("type", "context").order("id").range(from, to), Infinity),
    readAll<{ id: string; name: string }>((from, to) => client.from("projects").select("id,name").eq("user_id", userId).order("created_at").order("id").range(from, to), Infinity),
  ]);
  const notesOf = (id: string | null) => (notes ? notes.rows.filter((n) => n.kind !== "rules" && (n.project_id ?? null) === id).length : undefined);
  return {
    historyCount: upgrades.error ? undefined : upgrades.count ?? undefined,
    libraryCount: prompts.error ? undefined : prompts.count ?? undefined,
    generalNotes: notesOf(null),
    projects: projects?.rows.map((p) => ({ id: p.id, name: p.name, notes: notesOf(p.id) })),
  };
}
