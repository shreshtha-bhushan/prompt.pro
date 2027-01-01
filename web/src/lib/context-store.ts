/**
 * Projects and context blocks for one account.
 *
 * Callers pass the admin client, which bypasses row-level security, so every query here
 * must filter by user_id. Block queries also match type = 'context', so that they can
 * never touch a saved prompt, which lives in the same table.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "./dashboard/read-all.ts";
import { isPlanLimit } from "./library-notes.ts";
import { PAGE_ROWS, readPage } from "./pages.ts";
import type { ContextAction } from "./validations/api.ts";

export type Project = { id: string; name: string; createdAt: string };
export type Source = { site: "chatgpt" | "claude" | "gemini" | "grok" | "web"; url: string | null };
export type Block = { id: string; title: string; content: string; projectId: string | null; createdAt: string; source: Source | null; kind: "rules" | null };
/** `complete` is false when there were more rows than returned: a missing row was then not deleted. */
export type ContextData = { projects: Project[]; blocks: Block[]; complete: boolean };
export type ContextCode = "NAME_TAKEN" | "PROJECT_GONE" | "ID_TAKEN" | "RULES_EXIST" | "PLAN_LIMIT";
export type ContextResult = { ok: true } | { ok: false; code: ContextCode };

type Client = Pick<SupabaseClient, "from">;
type DbError = { code?: string; message: string };

const MAX_ROWS = 1000;

const PROJECT = "id, name, created_at";
const BLOCK = "id, title, content, project_id, created_at, source_site, source_url, kind";
type ProjectRow = { id: string; name: string; created_at: string };
type BlockRow = { id: string; title: string; content: string; project_id: string | null; created_at: string; source_site: Source["site"] | null; source_url: string | null; kind: "rules" | null };
const toProject = (p: ProjectRow): Project => ({ id: p.id, name: p.name, createdAt: p.created_at });
const toBlock = (b: BlockRow): Block => ({
  id: b.id,
  title: b.title,
  content: b.content,
  projectId: b.project_id,
  createdAt: b.created_at,
  source: b.source_site ? { site: b.source_site, url: b.source_url } : null,
  kind: b.kind ?? null,
});

/** One part of an account of any size. The projects come with the first. Throws when a read fails. */
export async function readContextPage(client: Client, userId: string, after: string): Promise<{ projects?: Project[]; blocks: Block[]; next: string | null }> {
  const [projects, blocks] = await Promise.all([
    after ? undefined : readAll<ProjectRow>((from, to) => client.from("projects").select(PROJECT).eq("user_id", userId).order("created_at").order("id").range(from, to), Infinity),
    readPage<BlockRow>((id) => client.from("snippets").select(BLOCK).eq("user_id", userId).eq("type", "context").gt("id", id).order("id").limit(PAGE_ROWS), after),
  ]);
  if (projects === null) throw new Error("projects could not be read");
  return { ...(projects && { projects: projects.rows.map(toProject) }), blocks: blocks.rows.map(toBlock), next: blocks.next };
}

/** For extensions from before the parts: the newest 1,000. Throws when a read fails: an empty list would make the extension delete everything it holds. */
export async function readContext(client: Client, userId: string): Promise<ContextData> {
  const [projects, blocks] = await Promise.all([
    client
      .from("projects")
      .select(PROJECT, { count: "exact" })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_ROWS),
    client
      .from("snippets")
      .select(BLOCK, { count: "exact" })
      .eq("user_id", userId)
      .eq("type", "context")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_ROWS),
  ]);
  if (projects.error) throw projects.error;
  if (blocks.error) throw blocks.error;

  // Newest first in the query, so that a capped answer drops the oldest rows
  return {
    projects: projects.data.map(toProject).reverse(),
    blocks: blocks.data.map(toBlock).reverse(),
    complete: projects.count === projects.data.length && blocks.count === blocks.data.length,
  };
}

/** Undefined means the error is not one the user can act on. */
function toCode(error: DbError): ContextCode | undefined {
  if (isPlanLimit(error)) return "PLAN_LIMIT";
  if (error.code === "23503") return "PROJECT_GONE";
  if (error.code === "23505" && error.message.includes("snippets_one_rules_note_idx")) return "RULES_EXIST";
  if (error.code === "23505") return error.message.includes("projects_user_name_idx") ? "NAME_TAKEN" : "ID_TAKEN";
}

export async function changeContext(client: Client, userId: string, action: ContextAction): Promise<ContextResult> {
  const isBlock = action.action === "saveBlock" || action.action === "deleteBlock";
  const table = isBlock ? "snippets" : "projects";
  const own: Record<string, string> = { id: action.id, user_id: userId };
  if (isBlock) own.type = "context";

  if (action.action === "deleteProject" || action.action === "deleteBlock") {
    let query = client.from(table).delete();
    for (const [column, value] of Object.entries(own)) query = query.eq(column, value);
    const { error } = await query;
    if (error) throw error;
    return { ok: true };
  }

  const values =
    action.action === "saveBlock"
      ? { title: action.title, content: action.content, project_id: action.projectId }
      : { name: action.name };

  const update = () => {
    let query = client.from(table).update(values);
    for (const [column, value] of Object.entries(own)) query = query.eq(column, value);
    return query.select("id");
  };
  const fail = (error: DbError): ContextResult => {
    const code = toCode(error);
    if (!code) throw error;
    return { ok: false, code };
  };

  // Not an upsert on id: that could overwrite another account's row
  const updated = await update();
  if (updated.error) return fail(updated.error);
  if (updated.data.length > 0) return { ok: true };

  // The source and the kind are written here only, so that an edit keeps them
  const source = action.action === "saveBlock" ? action.source : null;
  const origin = source ? { source_site: source.site, source_url: source.url } : {};
  const mark = action.action === "saveBlock" && action.kind ? { kind: action.kind } : {};
  const { error } = await client.from(table).insert({ ...own, ...values, ...origin, ...mark });
  if (!error) return { ok: true };
  const code = toCode(error);
  if (code !== "ID_TAKEN" && code !== "RULES_EXIST") return fail(error);

  // Either the same create arrived twice, or the row is not this account's to change, or the project has other rules
  const again = await update();
  if (again.error) return fail(again.error);
  return again.data.length > 0 ? { ok: true } : { ok: false, code };
}
