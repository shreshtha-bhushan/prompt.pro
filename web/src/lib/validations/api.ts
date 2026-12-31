import { z } from "zod";
import {
  ContextBlockSchema,
  MAX_CONTEXT_BLOCKS,
  MAX_STYLE_LENGTH,
  MAX_TONE_LENGTH,
  MAX_TOTAL_CONTEXT_LENGTH,
} from "../engine/types.ts";

// ── Array Length Constants ─────────────────────────────────────
export const MAX_SYNC_HISTORY_ITEMS = 500;
export const MAX_SYNC_LIBRARY_ITEMS = 500;
export const MAX_SYNC_CONTEXT_ITEMS = 500;
export const MAX_PROMPT_LENGTH = 10000;
export const MAX_SNIPPET_CONTENT_LENGTH = 20000;
export const MAX_SITE_LENGTH = 64;

// ── /api/optimize Schema ───────────────────────────────────────
export const optimizeSchema = z.object({
  mode: z.enum(["quick", "advanced", "max"], {
    message: "mode must be 'quick', 'advanced', or 'max'",
  }),
  prompt: z
    .string({ message: "prompt is required" })
    .min(1, "prompt cannot be empty")
    .max(MAX_PROMPT_LENGTH, `prompt cannot exceed ${MAX_PROMPT_LENGTH} characters`),
});

export type OptimizeInput = z.infer<typeof optimizeSchema>;

// ── /api/upgrade Schema (Legacy & Extension Compatibility) ────
export const upgradeSchema = z.object({
  text: z
    .string({ message: "text is required" })
    .min(1, "prompt text cannot be empty")
    .max(MAX_PROMPT_LENGTH, `prompt text cannot exceed ${MAX_PROMPT_LENGTH} characters`),
  strategy: z.string().max(64).optional().default("enhance"),
  tone: z.string().max(MAX_TONE_LENGTH).nullable().optional(),
  style: z.string().max(MAX_STYLE_LENGTH).nullable().optional(),
  site: z.string().max(MAX_SITE_LENGTH).nullable().optional(),
  contextBlocks: z
    .array(ContextBlockSchema)
    .max(
      MAX_CONTEXT_BLOCKS,
      `contextBlocks cannot exceed ${MAX_CONTEXT_BLOCKS} items`
    )
    .refine(
      (blocks) =>
        blocks.reduce((sum, b) => sum + b.content.length, 0) <=
        MAX_TOTAL_CONTEXT_LENGTH,
      {
        message: `Combined contextBlocks content cannot exceed ${MAX_TOTAL_CONTEXT_LENGTH} characters`,
      }
    )
    .optional(),
  lowTokenEnabled: z.boolean().optional().default(false),
  noFluff: z.boolean().optional().default(true),
  mode: z.enum(["quick", "advanced", "max"]).optional(),
});

export type UpgradeInput = z.infer<typeof upgradeSchema>;

// ── /api/admin/grant-credits Schema ───────────────────────────
export const adminGrantCreditsSchema = z.object({
  profileId: z
    .string({ message: "profileId is required" })
    .min(1, "profileId cannot be empty")
    .max(128, "profileId is invalid"),
  amount: z
    .number({ message: "amount is required" })
    .int("amount must be an integer")
    .min(1, "amount must be at least 1")
    .max(10000, "amount cannot exceed 10,000"),
});

export type AdminGrantCreditsInput = z.infer<typeof adminGrantCreditsSchema>;

// ── /api/extension/sync Schemas ────────────────────────────────
/** Upgrades made on the dashboard have no score, and the extension sends them back as null. */
const syncScoreSchema = z.number().nullish().transform((v) => v ?? 0);

const syncHistoryItemSchema = z.object({
  id: z.string().optional(),
  text: z.string().max(MAX_PROMPT_LENGTH),
  originalText: z.string().max(MAX_PROMPT_LENGTH).optional(),
  score: syncScoreSchema,
  scoreBefore: syncScoreSchema,
  site: z.string().max(100).optional().default("unknown"),
  strategy: z.string().max(50).optional().default("enhance"),
  createdAt: z.string().optional(),
});

const syncSnippetItemSchema = z.object({
  id: z.string().optional(),
  title: z.string().max(200).optional().default("Untitled"),
  text: z.string().max(MAX_SNIPPET_CONTENT_LENGTH),
  createdAt: z.string().optional(),
});

const syncContextItemSchema = z.object({
  id: z.string().optional(),
  title: z.string().max(200).optional().default("Context"),
  content: z.string().max(MAX_SNIPPET_CONTENT_LENGTH),
  active: z.boolean().optional().default(false),
  createdAt: z.string().optional(),
});

export const bulkMergeSchema = z.object({
  action: z.literal("bulkMerge"),
  history: z.array(syncHistoryItemSchema).max(MAX_SYNC_HISTORY_ITEMS, `history array exceeds max length of ${MAX_SYNC_HISTORY_ITEMS}`).optional().default([]),
  library: z.array(syncSnippetItemSchema).max(MAX_SYNC_LIBRARY_ITEMS, `library array exceeds max length of ${MAX_SYNC_LIBRARY_ITEMS}`).optional().default([]),
  contextBlocks: z.array(syncContextItemSchema).max(MAX_SYNC_CONTEXT_ITEMS, `contextBlocks array exceeds max length of ${MAX_SYNC_CONTEXT_ITEMS}`).optional().default([]),
});

export const saveLibrarySchema = z.object({
  action: z.literal("saveLibrary"),
  title: z.string().max(200).optional().default("Untitled"),
  text: z.string().max(MAX_SNIPPET_CONTENT_LENGTH).optional().default(""),
});

export const deleteLibrarySchema = z.object({
  action: z.literal("deleteLibrary"),
  id: z.string().uuid("id must be a saved prompt's id"),
});

export const addContextSchema = z.object({
  action: z.literal("addContext"),
  title: z.string().max(200).optional().default("Context"),
  content: z.string().max(MAX_SNIPPET_CONTENT_LENGTH).optional().default(""),
});

export const deleteContextSchema = z.object({
  action: z.literal("deleteContext"),
  id: z.string().min(1, "id is required"),
});

export const clearHistorySchema = z.object({
  action: z.literal("clearHistory"),
});

/** Older extensions send only the id. The words find copies the device knows under another id. */
export const deleteHistorySchema = z
  .object({
    action: z.literal("deleteHistory"),
    id: z.string().uuid("id must be a history item's id").optional(),
    text: z.string().min(1).max(MAX_PROMPT_LENGTH * 10).optional(), // an upgrade can be longer than a prompt
  })
  .refine((item) => item.id || item.text, { message: "id or text is required" });

export const toggleContextSchema = z.object({
  action: z.literal("toggleContext"),
  id: z.string().optional(),
});

export const syncActionSchema = z.discriminatedUnion("action", [
  bulkMergeSchema,
  saveLibrarySchema,
  deleteLibrarySchema,
  addContextSchema,
  deleteContextSchema,
  clearHistorySchema,
  deleteHistorySchema,
  toggleContextSchema,
]);

export type SyncActionInput = z.infer<typeof syncActionSchema>;

// ── /api/extension/context Schemas ─────────────────────────────
const sourceUrl = z.string().max(500, "source url cannot exceed 500 characters");
/** Where a block was saved from. The patterns match the database rule for source_url. */
const sourceSchema = z.discriminatedUnion("site", [
  z.object({
    site: z.enum(["chatgpt", "claude", "gemini", "grok"]),
    url: sourceUrl
      .regex(/^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|grok\.com)\/[^?#\s]*$/, "source url must be a chat link")
      .nullable(),
  }),
  z.object({
    site: z.literal("web"),
    url: sourceUrl.regex(/^https?:\/\/[^/?#@\s]+(\/[^?#\s]*)?$/, "source url must be a web address without ? or #").nullable(),
  }),
]);

export const contextActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("saveProject"),
    id: z.uuid("id must be a UUID"),
    name: z.string().trim().min(1, "name is required").max(60, "name cannot exceed 60 characters"),
  }),
  z.object({ action: z.literal("deleteProject"), id: z.uuid("id must be a UUID") }),
  z.object({
    action: z.literal("saveBlock"),
    id: z.uuid("id must be a UUID"),
    title: z.string().min(1, "title is required").max(200, "title cannot exceed 200 characters"),
    content: z.string().min(1, "content is required").max(MAX_SNIPPET_CONTENT_LENGTH, `content cannot exceed ${MAX_SNIPPET_CONTENT_LENGTH} characters`),
    projectId: z.uuid("projectId must be a UUID").nullable(),
    source: sourceSchema.nullable().optional(),
    kind: z.literal("rules").nullable().optional(),
  }).refine((block) => !block.kind || block.projectId, "rules need a project"),
  z.object({ action: z.literal("deleteBlock"), id: z.uuid("id must be a UUID") }),
]);

export type ContextAction = z.infer<typeof contextActionSchema>;
