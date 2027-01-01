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
  source_site?: string | null;
  source_url?: string | null;
  /** "rules": the one note of a project that holds its rules, one on each line */
  kind?: string | null;
};
/** projectId: "all" for every note, null for context blocks shared by all projects, or a project's id. */
export type NoteFilter = { category: string; projectId: string | null; query: string };

export function isContextNote(note: Pick<Note, "type" | "title">): boolean {
  return note.type === "context";
}

const SITE_NAMES = new Map([
  ["chatgpt", "ChatGPT"],
  ["claude", "Claude"],
  ["gemini", "Gemini"],
  ["grok", "Grok"],
]);

const isWeb = (url: string | null | undefined) => { try { return /^https?:$/.test(new URL(url ?? "").protocol); } catch { return false; } };
/** "example.com", as the extension says it in shared/context-rules.js */
function hostOf(url: string | null | undefined): string {
  return (isWeb(url) && new URL(url!).host.replace(/^www\./, "")) || "a web page";
}

/** "From ChatGPT, 26 Dec", on the viewer's own day like the other Library dates. Null without a known site. */
export function sourceLabel(note: Note): { text: string; href: string | null } | null {
  const site = note.source_site === "web" ? hostOf(note.source_url) : SITE_NAMES.get(note.source_site ?? "");
  if (!site) return null;
  const saved = new Date(note.created_at || Date.now());
  const month = saved.toLocaleDateString("en-US", { month: "short" });
  return { text: `From ${site}, ${saved.getDate()} ${month}`, href: isWeb(note.source_url) ? note.source_url! : null };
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

/** The database refused it because the plan is full: see the plan_item_limits migration. */
export const isPlanLimit = (error: { message: string } | null) => error?.message === "PLAN_LIMIT";

export function saveErrorMessage(error: { code?: string; message: string }, projectName: string): string {
  if (error.message.includes("projects_user_name_idx")) return `You already have a project called ${projectName}.`;
  if (error.message.includes("snippets_project_fk")) return "That project no longer exists. Choose another.";
  if (isPlanLimit(error)) return "Your plan has no room for another one. Delete one you no longer need, or get a larger plan.";
  return "Couldn't save. Check your connection and try again.";
}
