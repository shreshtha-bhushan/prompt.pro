/**
 * PromptPro — /api/extension/sync — Extension History & Snippets Sync Route
 *
 * Security Hardening:
 *   1. Clerk authentication required
 *   2. Scoped strictly to authenticated user's clerk_id
 *   3. Rate limiting (60 requests / 60s)
 *   4. Zod schema validation with hard array length caps for one request. An account can hold more: see `after`.
 *   5. Error response sanitization (no DB error message leakage)
 *   6. Strict CORS allowlisting
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { resolveAuthUserId } from "@/lib/auth-resolver";
import { getAdminClient } from "@/lib/supabase/admin";
import { rateLimit, buildRateLimitResponse } from "@/lib/ratelimit";
import { syncActionSchema } from "@/lib/validations/api";
import { PAGE_ROWS, pageStart, readPage } from "@/lib/pages";
import { isPlanLimit } from "@/lib/library-notes";
import { getCorsHeaders, handleOptions } from "@/lib/cors";

export const dynamic = "force-dynamic";

/** The extension's calendar shows 13 weeks */
const ACTIVITY_MS = 91 * 24 * 60 * 60 * 1000;

type Db = ReturnType<typeof getAdminClient>;
type PromptRow = { id: string; title: string; content: string; created_at: string };
const toPrompt = (s: PromptRow) => ({ id: s.id, title: s.title, text: s.content, createdAt: s.created_at });
const readPrompts = (supabase: Db, userId: string, after: string) => readPage<PromptRow>(
  (id) => supabase.from("snippets").select("id, title, content, created_at").eq("user_id", userId).eq("type", "snippet").gt("id", id).order("id").limit(PAGE_ROWS),
  after
);

type NewItem = { title: string; content: string; type: "snippet" | "context" };
/** Adds those that the account does not have and that its plan has room for. Answers the places of those without room. */
async function addItems(supabase: Db, userId: string, items: NewItem[]): Promise<number[]> {
  if (items.length === 0) return [];
  const { data, error } = await supabase.rpc("add_snippets", { p_user_id: userId, p_items: items });
  if (!error) return data;
  if (error.code !== "PGRST202") throw error;
  // The database does not know this function yet, and has no limits either
  const added = await supabase.from("snippets").insert(items.map((item) => ({ ...item, user_id: userId })));
  if (added.error) throw added.error;
  return [];
}

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(request: NextRequest) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const userId = await resolveAuthUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: "unauthorized", code: "AUTH_REQUIRED" },
        { status: 401, headers: corsHeaders }
      );
    }

    // An account of any size comes in parts. Older extensions don't ask for them and get the newest 1,000.
    const after = pageStart(request.url);
    const rateLimitResult = await rateLimit(after ? "syncPage" : "sync", userId);
    if (!rateLimitResult.success) {
      return buildRateLimitResponse(rateLimitResult, corsHeaders);
    }

    if (after === undefined) return NextResponse.json({ error: "invalid_request", code: "VALIDATION_FAILED" }, { status: 400, headers: corsHeaders });

    const supabase = getAdminClient();
    if (after) {
      const { rows, next } = await readPrompts(supabase, userId, after);
      return NextResponse.json({ success: true, library: rows.map(toPrompt), next }, { headers: corsHeaders });
    }

    // 1. Fetch recent optimization history
    const { data: logs, error: logsError } = await supabase
      .from("optimization_logs")
      .select("id, original_prompt, upgraded_prompt, score_before, score_after, site, strategy, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    // 2. Fetch snippets and context blocks
    const page = after === "" ? await readPrompts(supabase, userId, after) : null;
    const { data: snippets, error: snippetsError } = page ? { data: [], error: null } : await supabase
      .from("snippets")
      .select("id, title, content, type, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (logsError || snippetsError) {
      console.error("[Sync GET DB Error]", logsError || snippetsError);
    }
    // The popup takes an item missing from the answer as deleted, so an empty list must mean an empty account
    if (logsError || snippetsError) throw logsError || snippetsError;

    // 3. When the recent upgrades were, for the calendar. Without it, the rest still syncs.
    const { data: times, error: timesError } = await supabase
      .from("optimization_logs")
      .select("created_at")
      .eq("user_id", userId)
      .gte("created_at", new Date(Date.now() - ACTIVITY_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(1000);
    if (timesError) console.error("[Sync GET Activity Error]", timesError);

    const history = (logs || []).map((log) => ({
      id: log.id,
      text: log.upgraded_prompt,
      score: log.score_after,
      originalText: log.original_prompt,
      scoreBefore: log.score_before,
      site: log.site,
      strategy: log.strategy,
      createdAt: log.created_at,
    }));

    const library = (snippets || [])
      .filter((s) => s.type === "snippet")
      .map(toPrompt);

    const contextBlocks = (snippets || [])
      .filter((s) => s.type === "context")
      .map((s) => ({
        id: s.id,
        title: s.title,
        content: s.content,
        active: false,
        createdAt: s.created_at,
      }));

    return NextResponse.json(
      {
        success: true,
        history,
        ...(page ? { library: page.rows.map(toPrompt), next: page.next } : { library, contextBlocks }),
        ...(timesError ? {} : { activity: (times || []).map((log) => new Date(log.created_at).getTime()) }),
      },
      { headers: corsHeaders }
    );
  } catch (error: unknown) {
    console.error("[Sync GET Error]", error);
    return NextResponse.json(
      { error: "sync_fetch_failed", message: "Failed to retrieve sync data.", code: "SYNC_GET_ERROR" },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function POST(request: NextRequest) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const userId = await resolveAuthUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: "unauthorized", code: "AUTH_REQUIRED" },
        { status: 401, headers: corsHeaders }
      );
    }

    const rateLimitResult = await rateLimit("sync", userId);
    if (!rateLimitResult.success) {
      return buildRateLimitResponse(rateLimitResult, corsHeaders);
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "invalid_json", detail: "Request body must be valid JSON", code: "INVALID_JSON" },
        { status: 400, headers: corsHeaders }
      );
    }

    const parseResult = syncActionSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: "invalid_request",
          detail: parseResult.error.issues[0]?.message || "Validation failed",
          code: "VALIDATION_FAILED",
        },
        { status: 400, headers: corsHeaders }
      );
    }

    const actionData = parseResult.data;
    const supabase = getAdminClient();

    // ── Bulk Merge Action ─────────────────────────────────────
    if (actionData.action === "bulkMerge") {
      const { history, library, contextBlocks } = actionData;

      // Merge History
      if (history.length > 0) {
        const { data: existingLogs } = await supabase
          .from("optimization_logs")
          .select("id, upgraded_prompt, site, original_prompt")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }); // at most 1,000 rows come back, and the extension sends its newest

        const existingMap = new Map((existingLogs || []).map((l) => [l.upgraded_prompt, l]));
        const newLogs: Array<Record<string, unknown>> = [];
        const updatePromises: PromiseLike<unknown>[] = [];

        for (const h of history) {
          const existing = existingMap.get(h.text);
          if (!existing) {
            newLogs.push({
              user_id: userId,
              original_prompt: h.originalText || h.text,
              upgraded_prompt: h.text,
              score_before: h.scoreBefore || 0,
              score_after: h.score || 0,
              site: h.site || "unknown",
              strategy: h.strategy || "enhance",
            });
          } else {
            const updates: Record<string, unknown> = {};
            if (h.site && h.site !== "extension" && (existing.site === "extension" || !existing.site)) {
              updates.site = h.site;
            }
            if (
              h.originalText &&
              h.originalText !== "Synced from Extension" &&
              (existing.original_prompt === "Synced from Extension" || !existing.original_prompt)
            ) {
              updates.original_prompt = h.originalText;
            }

            if (Object.keys(updates).length > 0) {
              updatePromises.push(
                supabase.from("optimization_logs").update(updates).eq("id", existing.id)
              );
            }
          }
        }

        if (newLogs.length > 0) {
          const { error } = await supabase.from("optimization_logs").insert(newLogs);
          if (error) throw error;
        }
        if (updatePromises.length > 0) {
          await Promise.all(updatePromises);
        }
      }

      // Merge prompts and notes. What the plan has no room for stays on the device.
      const left = await addItems(supabase, userId, [
        ...library.map((l) => ({ title: l.title, content: l.text, type: "snippet" as const })),
        ...contextBlocks.map((c) => ({ title: c.title, content: c.content, type: "context" as const })),
      ]);
      const notSaved = {
        library: left.filter((place) => place < library.length),
        contextBlocks: left.filter((place) => place >= library.length).map((place) => place - library.length),
      };

      return NextResponse.json({ success: true, notSaved }, { headers: corsHeaders });
    }

    if (actionData.action === "clearHistory") {
      const { error } = await supabase.from("optimization_logs").delete().eq("user_id", userId);
      if (error) throw error;
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    if (actionData.action === "deleteHistory") {
      const ids = new Set(actionData.id ? [actionData.id] : []);
      if (actionData.text) {
        // Compared here: as a filter, a long prompt would not fit in the request's address
        const { data: logs, error } = await supabase
          .from("optimization_logs")
          .select("id, upgraded_prompt")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }); // at most 1,000 rows come back
        if (error) throw error;
        for (const log of logs || []) if (log.upgraded_prompt === actionData.text) ids.add(log.id);
      }
      if (ids.size > 0) {
        const { error } = await supabase.from("optimization_logs").delete().eq("user_id", userId).in("id", [...ids]);
        if (error) throw error;
      }
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    if (actionData.action === "saveLibrary") {
      const { error } = await supabase.from("snippets").insert({
        user_id: userId,
        title: actionData.title || "Untitled",
        content: actionData.text || "",
        type: "snippet",
      });
      if (isPlanLimit(error)) return NextResponse.json({ error: "conflict", code: "PLAN_LIMIT" }, { status: 409, headers: corsHeaders });
      if (error) throw error;
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    if (actionData.action === "deleteLibrary") {
      // A prompt made into a context note keeps its id, and an old popup copy still holds it
      const { error } = await supabase.from("snippets").delete().eq("id", actionData.id).eq("user_id", userId).eq("type", "snippet");
      if (error) throw error;
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    if (actionData.action === "addContext") {
      const { error } = await supabase.from("snippets").insert({
        user_id: userId,
        title: actionData.title || "Context",
        content: actionData.content || "",
        type: "context",
      });
      if (isPlanLimit(error)) return NextResponse.json({ error: "conflict", code: "PLAN_LIMIT" }, { status: 409, headers: corsHeaders });
      if (error) throw error;
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    if (actionData.action === "deleteContext") {
      await supabase.from("snippets").delete().eq("id", actionData.id).eq("user_id", userId);
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    if (actionData.action === "toggleContext") {
      return NextResponse.json({ success: true }, { headers: corsHeaders });
    }

    return NextResponse.json({ error: "unknown_action", code: "INVALID_ACTION" }, { status: 400, headers: corsHeaders });
  } catch (error: unknown) {
    console.error("[Sync POST Error]", error);
    return NextResponse.json(
      { error: "sync_mutation_failed", message: "Failed to update synchronized data.", code: "SYNC_POST_ERROR" },
      { status: 500, headers: corsHeaders }
    );
  }
}
