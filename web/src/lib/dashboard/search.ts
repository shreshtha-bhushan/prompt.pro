import type { SupabaseClient } from "@supabase/supabase-js";
import { ago } from "../../ui/lib/format.ts";
import { projectHref } from "./places.ts";
import { headline } from "./titles.ts";

export type HitKind = "page" | "project" | "note" | "prompt" | "upgrade" | "action";
export type Hit = { kind: HitKind; id: string; title: string; hint?: string; href?: string;
  /** The project it belongs to, when its title does not say enough */
  projectId?: string | null };

const MOST = 5;
const SAVED: HitKind[] = ["note", "prompt", "upgrade"];

/** For `ilike`: the words anywhere, and every sign in them as it is typed. The server reads * as %, and offers no way around it, so it stands for one character. */
export const likePattern = (query: string) => `%${query.trim().replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`;

/** The best titles first. Pages, projects and actions without the words are left out; saved things were found by their text. */
export function rankHits(query: string, hits: Hit[]): Hit[] {
  const words = query.trim().toLowerCase();
  if (!words) return hits;
  const place = ({ title, kind }: Hit) => {
    const low = title.toLowerCase();
    const at = low.indexOf(words);
    return at === 0 ? 0 : at > 0 ? (/[\p{L}\p{N}]/u.test(low[at - 1]) ? 2 : 1) : SAVED.includes(kind) ? 3 : 4;
  };
  return hits.map((hit) => ({ hit, at: place(hit) })).filter(({ at }) => at < 4).sort((a, b) => a.at - b.at).map(({ hit }) => hit);
}

type Asked = { data: unknown[] | null; error: unknown };
type Saved = { id: string; title: string | null; project_id: string | null; kind: string | null };
type Upgrade = { id: string; original_prompt: string | null; upgraded_prompt: string | null; created_at: string };

/** Notes, prompts and upgrades with these words, at most five of each. Throws when a part could not be searched. */
export async function findSaved(client: Pick<SupabaseClient, "from">, userId: string, query: string, signal: AbortSignal = new AbortController().signal): Promise<Hit[]> {
  const like = likePattern(query);
  // One question for each column: what is typed then never becomes a part of an or() filter
  const both = async <T extends { id: string }>(columns: string[], ask: (column: string) => PromiseLike<Asked>) => {
    const answers = await Promise.all(columns.map(ask));
    const failed = answers.find((a) => a.error);
    if (failed) throw failed.error;
    return [...new Map(answers.flatMap((a) => (a.data ?? []) as T[]).map((row) => [row.id, row])).values()].slice(0, MOST);
  };
  const snippets = (column: string) => client.from("snippets").select("id,title,project_id,kind").eq("user_id", userId).ilike(column, like).order("created_at", { ascending: false }).limit(MOST).abortSignal(signal);
  const upgraded = (column: string) => client.from("optimization_logs").select("id,original_prompt,upgraded_prompt,created_at").eq("user_id", userId).ilike(column, like).order("created_at", { ascending: false }).limit(MOST).abortSignal(signal);
  const [notes, prompts, upgrades] = await Promise.all([
    both<Saved>(["title", "content"], (column) => snippets(column).eq("type", "context")),
    both<Saved>(["title", "content"], (column) => snippets(column).or("type.is.null,type.neq.context")),
    both<Upgrade>(["original_prompt", "upgraded_prompt"], upgraded),
  ]);
  return [
    ...notes.map((n): Hit => (n.kind === "rules" ? { kind: "note", id: n.id, title: "Rules", projectId: n.project_id, href: `${projectHref(n.project_id)}&id=rules` } : { kind: "note", id: n.id, title: n.title || "Untitled", href: `${projectHref(n.project_id)}&id=${n.id}` })),
    ...prompts.map((p): Hit => ({ kind: "prompt", id: p.id, title: p.title || "Untitled", href: `/dashboard/library?id=${p.id}` })),
    ...upgrades.map((u): Hit => ({ kind: "upgrade", id: u.id, title: headline(u.original_prompt, u.upgraded_prompt), hint: ago(u.created_at), href: `/dashboard/history?id=${u.id}` })),
  ];
}
