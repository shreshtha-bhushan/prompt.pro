import type { SupabaseClient } from "@supabase/supabase-js";
import { isPlanLimit } from "../library-notes.ts";

export type SavedPrompt = { state: "saved"; id: string } | { state: "there" } | { state: "full" } | { state: "failed" };

/** Saves a text to the Library, once. The type is the one that the extension's sync takes along. */
export async function savePrompt(client: Pick<SupabaseClient, "from">, userId: string, title: string, content: string): Promise<SavedPrompt> {
  const same = await client.from("snippets").select("content").eq("user_id", userId).eq("title", title).or("type.is.null,type.neq.context");
  if (same.error) return { state: "failed" };
  if (same.data.some((prompt) => prompt.content === content)) return { state: "there" };
  const { data, error } = await client.from("snippets").insert({ user_id: userId, title, content, type: "snippet" }).select("id");
  if (isPlanLimit(error)) return { state: "full" };
  return error || !data?.[0] ? { state: "failed" } : { state: "saved", id: data[0].id };
}
/** For Undo. Answers whether it worked. */
export const unsavePrompt = async (client: Pick<SupabaseClient, "from">, userId: string, id: string) => !(await client.from("snippets").delete().eq("user_id", userId).eq("id", id)).error;
