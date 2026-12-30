/** Rules the panel has in common with the chat pages. They are plain scripts in shared/. */
import '../../../shared/context-rules.js';
import '../../../shared/prompt-variables.js';
import '../../../shared/save-rules.js';
import type { Block } from './chrome';

interface ContextRules {
  visibleBlocks: (blocks: Block[], projectId: string | null) => Block[];
  /** As an AI gets them: text of a web page has a line above it that says it is a quote */
  blocksInUse: (blocks: Block[], projectId: string | null) => Block[];
  /** `words` is "1 note and 2 rules", or empty */
  tally: (blocks: Block[]) => { notes: number; rules: number; words: string };
  asGiven: (block: Block) => Block;
  hostOf: (url: string | null | undefined) => string | null;
  formatAttachment: (projectName: string | null, blocks: Pick<Block, 'title' | 'content'>[]) => string;
}
type Kind = 'contextBlocks' | 'savedPrompts';
interface SaveRules {
  suggestTitle: (text: string) => string;
  limitOf: (limits: object | null, kind: Kind) => number | string | null;
  isLimitReached: (limits: object | null, kind: Kind, count: number) => boolean;
}
export interface Blank { placeholder: string; name: string; defaultValue: string }
interface Variables { parse: (text: string) => Blank[]; fill: (text: string, values: Record<string, string>) => string }
const all = globalThis as unknown as { PromptProVariables: Variables; PromptProContext: ContextRules; PromptProSaveRules: SaveRules };
export const { visibleBlocks, blocksInUse, tally, asGiven, hostOf, formatAttachment } = all.PromptProContext;
export const { parse: blanksIn, fill: fillBlanks } = all.PromptProVariables;
export const { suggestTitle, limitOf, isLimitReached } = all.PromptProSaveRules;

/** What an account can hold. background/account-sync.js has the same numbers. */
export const LONGEST_UPGRADE = 10000;
export const LONGEST_PROMPT = 20000;
