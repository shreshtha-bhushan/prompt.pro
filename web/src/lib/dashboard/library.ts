/** Saved prompts, notes and projects: reading and changing them. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isContextNote, saveErrorMessage, type Note, type Project } from "../library-notes.ts";
import { readAll } from "./read-all.ts";

type Db = Pick<SupabaseClient, "from">;
export interface Library { items: Note[]; projects: Project[] }
export type Kind = "prompt" | "note";

const COLUMNS = "id,type,title,content,project_id,created_at,source_site,source_url";
/** As much of a text as goes into an address without a server on the way refusing it */
const LONGEST_FILTER = 6000;
const NOT_SAVED = saveErrorMessage({ message: "" }, "");

/** All of it, or null when a part could not be read. */
export async function readLibrary(client: Db, userId: string): Promise<Library | null> {
  const [items, projects] = await Promise.all([
    readAll<Note>((from, to) => client.from("snippets").select(COLUMNS).eq("user_id", userId).order("created_at", { ascending: false }).order("id").range(from, to)),
    readAll<Project>((from, to) => client.from("projects").select("id,name").eq("user_id", userId).order("created_at").order("id").range(from, to)),
  ]);
  return items && projects && { items: items.rows, projects: projects.rows };
}

const byAge = (a: Note, b: Note) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id);
/** The newest first */
export const promptsOf = (items: Note[]) => items.filter((item) => !isContextNote(item)).sort((a, b) => byAge(b, a));
/** The notes of one place, the oldest first: that is the order in which an upgrade reads them. Null is General. */
export const notesOf = (items: Note[], projectId: string | null) => items.filter((item) => isContextNote(item) && (item.project_id ?? null) === projectId).sort(byAge);

/** `changed`: somebody saved other words in between, and `row` has them. `gone`: it was deleted. */
export type Saved = { state: "saved"; row: Note } | { state: "changed"; row: Note } | { state: "gone" } | { state: "failed"; message: string };
const failed = (error: { message: string } | null): Saved => ({ state: "failed", message: error ? saveErrorMessage(error, "") : NOT_SAVED });
const one = (client: Db, userId: string, id: string) => client.from("snippets").select(COLUMNS).eq("user_id", userId).eq("id", id);

/** The id comes from here, so that a second try can't save it twice. */
export async function addItem(client: Db, userId: string, { id, kind, projectId, title, content }: { id: string; kind: Kind; projectId: string | null; title: string; content: string }): Promise<Saved> {
  const note = kind === "note";
  const { data, error } = await client.from("snippets").insert({ id, user_id: userId, title, content, type: note ? "context" : "snippet", project_id: note ? projectId : null }).select(COLUMNS);
  if (data?.[0]) return { state: "saved", row: data[0] };
  const there = error?.code === "23505" ? (await one(client, userId, id)).data?.[0] : null;
  return there ? { state: "saved", row: there } : failed(error);
}

const forLike = (text: string) => text.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_");
/** Saves only if the text is still the one that the change began with. */
export async function changeItem(client: Db, userId: string, id: string, { title, content, base }: { title: string; content: string; base: string }): Promise<Saved> {
  const change = client.from("snippets").update({ title, content }).eq("user_id", userId).eq("id", id);
  if (encodeURIComponent(base).length <= LONGEST_FILTER) change.eq("content", base);
  else {
    // The whole text is compared first, and its beginning and end once more in the change itself
    const { data, error } = await one(client, userId, id);
    if (error) return failed(error);
    if (data[0] && data[0].content !== base) return { state: "changed", row: data[0] };
    change.like("content", `${forLike(base.slice(0, 200))}%${forLike(base.slice(-200))}`);
  }
  const { data, error } = await change.select(COLUMNS);
  if (error) return failed(error);
  if (data[0]) return { state: "saved", row: data[0] };
  const now = await one(client, userId, id);
  if (now.error) return failed(now.error);
  const row = now.data[0];
  if (!row) return { state: "gone" };
  return { state: row.title === title && row.content === content ? "saved" : "changed", row };
}

const worked = async (question: PromiseLike<{ error: unknown }>) => !(await question).error;
export const deleteItem = (client: Db, userId: string, id: string) => worked(client.from("snippets").delete().eq("user_id", userId).eq("id", id));
export const clearPrompts = (client: Db, userId: string) => worked(client.from("snippets").delete().eq("user_id", userId).or("type.is.null,type.neq.context"));
/** The database deletes the project's notes with it. */
export const deleteProject = (client: Db, userId: string, id: string) => worked(client.from("projects").delete().eq("user_id", userId).eq("id", id));

/** Answers what went wrong, or null. */
export async function moveNote(client: Db, userId: string, id: string, projectId: string | null): Promise<string | null> {
  const { data, error } = await client.from("snippets").update({ project_id: projectId }).eq("user_id", userId).eq("id", id).select("id");
  return error ? saveErrorMessage(error, "") : data.length ? null : "This note was deleted.";
}
/** Answers what went wrong, or null. */
export async function saveProject(client: Db, userId: string, { id, name }: Project, isNew: boolean): Promise<string | null> {
  const table = client.from("projects");
  const { data, error } = await (isNew ? table.insert({ id, user_id: userId, name }) : table.update({ name }).eq("user_id", userId).eq("id", id)).select("id");
  if (!error) return data.length ? null : "That project no longer exists.";
  if (isNew && error.code === "23505") {
    const there = await client.from("projects").select("name").eq("user_id", userId).eq("id", id);
    if (there.data?.[0]?.name === name) return null; // the answer to the first try was lost
  }
  return saveErrorMessage(error, name);
}

/** The words between {{ and }}, each once */
export const blanksIn = (text: string) => [...new Set([...text.matchAll(/\{\{([^{}]*)\}\}/g)].map((found) => found[1].trim()).filter(Boolean))];
