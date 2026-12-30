import '../../../shared/find-notes.js';
import type { Block } from './chrome';

/** `kept` of `of` paragraphs are read, where the note is too long for all of it */
export interface Fit { title: string; content: string; used: number; size: number; kept?: number; of?: number }
export interface Found { note: Block; hits: string[] }
interface Find {
  rank: (query: string, notes: Block[], most?: number) => Found[];
  excerpt: (text: string, hits: string[], size?: number) => [text: string, isMatch: boolean][];
  fit: (query: string, blocks: { title: string; content: string }[]) => Fit[];
  LIMITS: { notes: number; each: number; all: number };
}
/** The service worker cuts the notes of an upgrade with the same `fit` */
export const { rank, excerpt, fit: fits, LIMITS } = (globalThis as unknown as { PromptProFind: Find }).PromptProFind;
