/** Saved prompts, notes and projects: reading and changing them. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isContextNote, saveErrorMessage, type Note, type Project } from "../library-notes.ts";
import { formatRules, LIMITS, parseRules } from "../shared/index.ts";
import { readAll } from "./read-all.ts";

type Db = Pick<SupabaseClient, "from">;
export interface Library { items: Note[]; projects: Project[] }
export type Kind = "prompt" | "note";

const COLUMNS = "id,type,title,content,project_id,created_at,source_site,source_url,kind";
/** As much of a text as goes into an address without a server on the way refusing it */
const LONGEST_FILTER = 6000;
const NOT_SAVED = saveErrorMessage({ message: "" }, "");

/** All of it, or null when a part could not be read. */
export async function readLibrary(client: Db, userId: string): Promise<Library | null> {
  const [items, projects] = await Promise.all([
    readAll<Note>((from, to) => client.from("snippets").select(COLUMNS).eq("user_id", userId).order("created_at", { ascending: false }).order("id").range(from, to), Infinity),
    readAll<Project>((from, to) => client.from("projects").select("id,name").eq("user_id", userId).order("created_at").order("id").range(from, to), Infinity),
  ]);
  return items && projects && { items: items.rows, projects: projects.rows };
}

const byAge = (a: Note, b: Note) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id);
/** The newest first */
export const promptsOf = (items: Note[]) => items.filter((item) => !isContextNote(item)).sort((a, b) => byAge(b, a));
export const isRules = (note: Note) => note.kind === "rules";
/** The notes of one place without its rules, the oldest first: that is the order in which an upgrade reads them. Null is General. */
export const notesOf = (items: Note[], projectId: string | null) => items.filter((item) => isContextNote(item) && !isRules(item) && (item.project_id ?? null) === projectId).sort(byAge);
export type Sort = "new" | "old" | "name" | "long";
interface Arranged { sort: Sort; use?: "" | "on" | "off"; on?: (item: Note) => boolean; from?: "" | "me" | "web" }
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
/** For the eye only: an upgrade still reads the notes in the order of `notesOf`. */
export function arrange(items: Note[], { sort, use, on, from }: Arranged): Note[] {
  const left = items.filter((item) => (!use || !on || on(item) === (use === "on")) && (!from || !!item.source_site === (from === "web")));
  if (sort === "name") return left.sort((a, b) => byName.compare(a.title ?? "", b.title ?? "") || byAge(a, b));
  if (sort === "long") return left.sort((a, b) => (b.content ?? "").length - (a.content ?? "").length || byAge(a, b));
  return left.sort(sort === "old" ? byAge : (a, b) => byAge(b, a));
}
/** General has none */
export const rulesOf = (items: Note[], projectId: string | null) => (projectId && items.find((item) => isRules(item) && item.project_id === projectId)) || null;

/** `changed`: somebody saved other words in between, and `row` has them. `gone`: it was deleted. */
export type Saved = { state: "saved"; row: Note } | { state: "changed"; row: Note } | { state: "gone" } | { state: "failed"; message: string };
const failed = (error: { message: string } | null): Saved => ({ state: "failed", message: error ? saveErrorMessage(error, "") : NOT_SAVED });
const one = (client: Db, userId: string, id: string) => client.from("snippets").select(COLUMNS).eq("user_id", userId).eq("id", id);

/** The id comes from here, so that a second try can't save it twice. What was written since the first one is saved with it. */
export async function addItem(client: Db, userId: string, { id, kind, projectId, title, content, source }: { id: string; kind: Kind; projectId: string | null; title: string; content: string; source?: { site: string; url: string | null } }): Promise<Saved> {
  const note = kind === "note";
  const { data, error } = await client.from("snippets").insert({ id, user_id: userId, title, content, type: note ? "context" : "snippet", project_id: note ? projectId : null, ...(source && { source_site: source.site, source_url: source.url }) }).select(COLUMNS);
  if (data?.[0]) return { state: "saved", row: data[0] };
  const there: Note | null = error?.code === "23505" ? (await one(client, userId, id)).data?.[0] ?? null : null;
  if (!there) return failed(error);
  return there.title === title && there.content === content ? { state: "saved", row: there } : changeItem(client, userId, id, { title, content, base: there.content ?? "" });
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
    // Half an emoji at a cut would never match
    change.like("content", `${forLike(base.slice(0, 200).replace(/[\uD800-\uDBFF]$/, ""))}%${forLike(base.slice(-200).replace(/^[\uDC00-\uDFFF]/, ""))}`);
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

/** Where a rule is now. The list may have changed on another device since it was on the screen. */
export const findRule = (list: string[], { text, at }: { text: string; at: number }) => (list[at] === text ? at : list.indexOf(text));

const TRIES = 5;
/**
 * Changes a project's rules as they are now on the server, not as they were on the screen. When somebody else was faster,
 * `edit` runs again on theirs; null from it means there is nothing to change. Without rules there is no note, so `row` is null.
 */
export async function changeRules(client: Db, userId: string, projectId: string, edit: (list: string[]) => string[] | null, newId: string): Promise<{ state: "saved"; row: Note | null } | { state: "failed"; message: string }> {
  const table = () => client.from("snippets");
  const no = (message = NOT_SAVED) => ({ state: "failed" as const, message });
  for (let i = 0; i < TRIES; i++) {
    const { data, error } = await table().select(COLUMNS).eq("user_id", userId).eq("project_id", projectId).eq("kind", "rules");
    if (error) return no();
    const old: Note | null = data[0] ?? null;
    const was = old?.content ?? "";
    const list = edit(parseRules(was));
    if (!list) return { state: "saved", row: old };
    const content = formatRules(list);
    if (!content) {
      if (!old) return { state: "saved", row: null };
      const gone = await table().delete().eq("user_id", userId).eq("id", old.id).eq("content", was).select("id");
      if (gone.error) return no();
      if (gone.data.length) return { state: "saved", row: null };
      continue;
    }
    if (content.length > LIMITS.each && content.length > was.length) return no("That’s more rules than an upgrade can read. Shorten or delete one.");
    if (old) {
      const answer = await changeItem(client, userId, old.id, { title: old.title || "Rules", content, base: was });
      if (answer.state === "saved" || answer.state === "failed") return answer;
      continue;
    }
    const made = await table().insert({ id: newId, user_id: userId, title: "Rules", content, type: "context", kind: "rules", project_id: projectId }).select(COLUMNS);
    if (made.data?.[0]) return { state: "saved", row: made.data[0] };
    // Another device made the note first, or the answer to the first try was lost
    if (made.error?.code !== "23505") return no(made.error ? saveErrorMessage(made.error, "") : undefined);
  }
  return no();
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
    // The answer to the first try was lost
    if (there.data?.[0]) return there.data[0].name === name ? null : saveProject(client, userId, { id, name }, false);
  }
  return saveErrorMessage(error, name);
}

/** The words between {{ and }}, each once */
export const blanksIn = (text: string) => [...new Set([...text.matchAll(/\{\{([^{}]*)\}\}/g)].map((found) => found[1].trim()).filter(Boolean))];
