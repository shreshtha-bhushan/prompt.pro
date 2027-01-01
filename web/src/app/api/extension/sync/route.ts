/**
 * PromptPro — /api/extension/sync — Extension History & Snippets Sync Route
 *
 * Security Hardening:
 *   1. Clerk authentication required
 *   2. Scoped strictly to authenticated user's clerk_id
 *   3. Rate limiting (60 requests / 60s)
 *   4. Zod schema validation with hard array length caps (500 items max)
 *   5. Error response sanitization (no DB error message leakage)
 *   6. Strict CORS allowlisting
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { resolveAuthUserId } from "@/lib/auth-resolver";
import { getAdminClient } from "@/lib/supabase/admin";
import { rateLimit, buildRateLimitResponse } from "@/lib/ratelimit";
import { syncActionSchema } from "@/lib/validations/api";
import { getCorsHeaders, handleOptions } from "@/lib/cors";

export const dynamic = "force-dynamic";

/** The extension's calendar shows 13 weeks */
const ACTIVITY_MS = 91 * 24 * 60 * 60 * 1000;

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

    const rateLimitResult = await rateLimit("sync", userId);
    if (!rateLimitResult.success) {
      return buildRateLimitResponse(rateLimitResult, corsHeaders);
    }

    const supabase = getAdminClient();

    // 1. Fetch recent optimization history
    const { data: logs, error: logsError } = await supabase
      .from("optimization_logs")
      .select("id, original_prompt, upgraded_prompt, score_before, score_after, site, strategy, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    // 2. Fetch snippets and context blocks
    const { data: snippets, error: snippetsError } = await supabase
      .from("snippets")
      .select("id, title, content, type, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1000); // the extension knows this number: CLOUD_LIBRARY_LIMIT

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
      .map((s) => ({
        id: s.id,
        title: s.title,
        text: s.content,
        createdAt: s.created_at,
      }));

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
        library,
        contextBlocks,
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
          .eq("user_id", userId);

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

      // Merge Snippets & Context Blocks
      const newSnippets: Array<Record<string, unknown>> = [];
      const { data: existingSnippets } = await supabase
        .from("snippets")
        .select("title, content, type")
        .eq("user_id", userId);

      const snippetSet = new Set(
        (existingSnippets || []).map((s) => `${s.type}:${s.title}:${s.content}`)
      );

      for (const l of library) {
        if (!snippetSet.has(`snippet:${l.title}:${l.text}`)) {
          newSnippets.push({ user_id: userId, title: l.title, content: l.text, type: "snippet" });
        }
      }

      for (const c of contextBlocks) {
        if (!snippetSet.has(`context:${c.title}:${c.content}`)) {
          newSnippets.push({ user_id: userId, title: c.title, content: c.content, type: "context" });
        }
      }

      if (newSnippets.length > 0) {
        const { error } = await supabase.from("snippets").insert(newSnippets);
        if (error) throw error;
      }

      return NextResponse.json({ success: true }, { headers: corsHeaders });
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
