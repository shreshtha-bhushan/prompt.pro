/** Library page rules that don't need React. */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Project = { id: string; name: string };
export type Note = {
  id: string;
  type?: string | null;
  title?: string | null;
  content?: string | null;
  project_id?: string | null;
  created_at?: string | null;
};
/** projectId: "all" for every note, null for context blocks shared by all projects, or a project's id. */
export type NoteFilter = { category: string; projectId: string | null; query: string };

export function isContextNote(note: Pick<Note, "type" | "title">): boolean {
  return note.type === "context";
}

export function filterNotes<T extends Note>(notes: T[], { category, projectId, query }: NoteFilter): T[] {
  const q = query.trim().toLowerCase();
  return notes.filter((note) => {
    const isContext = isContextNote(note);
    if (category === "context" && !isContext) return false;
    if (category === "snippet" && isContext) return false;
    if (projectId !== "all" && (!isContext || (note.project_id ?? null) !== projectId)) return false;
    return !q || (note.title || "").toLowerCase().includes(q) || (note.content || "").toLowerCase().includes(q);
  });
}

/** How many blocks go with a project, or null when the server can't be asked. The page may not hold them all. */
export async function countProjectBlocks(supabase: Pick<SupabaseClient, "from">, userId: string, projectId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("snippets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("project_id", projectId);
  return error ? null : count;
}

export function deleteProjectWarning(name: string, blocks: number): string {
  if (blocks === 0) return `Delete ${name}? This can't be undone.`;
  if (blocks === 1) return `Delete ${name} and its 1 block? This can't be undone. Move it first to keep it.`;
  return `Delete ${name} and its ${blocks} blocks? This can't be undone. Move blocks first to keep them.`;
}

export function saveErrorMessage(error: { code?: string; message: string }, projectName: string): string {
  if (error.message.includes("projects_user_name_idx")) return `You already have a project called ${projectName}.`;
  if (error.message.includes("snippets_project_fk")) return "That project no longer exists. Choose another.";
  return "Couldn't save. Check your connection and try again.";
}
