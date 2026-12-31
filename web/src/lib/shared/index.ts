/**
 * What the extension and the website have in common. The files beside this one are copies of those in the extension's
 * `shared/` folder: the website's build can't read outside `web/`. A test compares them.
 */
import "./context-rules.js";
import "./find-notes.js";
import "./rule-check.js";

export interface Given { title: string; content: string }
/** `kept` of `of` paragraphs are read, where the note is too long for all of it */
export interface Fit extends Given { used: number; size: number; kept?: number; of?: number }
interface Source { site: string; url: string | null }

const all = globalThis as unknown as {
  PromptProContext: {
    /** As an AI gets it: text of a web page has a line above it that says it is a quote */
    asGiven: <T extends Given & { source?: Source | null }>(block: T) => T;
    hostOf: (url: string | null | undefined) => string | null;
  };
  PromptProFind: {
    rank: <T extends Partial<Record<"title" | "content", string | null>>>(query: string, notes: T[], most?: number) => { note: T; hits: string[] }[];
    excerpt: (text: string, hits: string[], size?: number) => [text: string, isMatch: boolean][];
    /** What an upgrade of `query` reads of each note */
    fit: (query: string, blocks: Given[]) => Fit[];
    LIMITS: { notes: number; each: number; all: number };
  };
  PromptProRules: { parse: (content: string) => string[]; format: (rules: string[]) => string; how: (rule: string) => string };
};
export const { asGiven, hostOf } = all.PromptProContext;
export const { rank, excerpt, fit: fits, LIMITS } = all.PromptProFind;
export const { parse: parseRules, format: formatRules, how: howChecked } = all.PromptProRules;
