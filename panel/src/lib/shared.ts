/** Rules the panel has in common with the chat pages. They are plain scripts in shared/. */
import '../../../shared/context-rules.js';
import '../../../shared/save-rules.js';
import type { Block } from './chrome';

interface ContextRules {
  visibleBlocks: (blocks: Block[], projectId: string | null) => Block[];
  blocksInUse: (blocks: Block[], projectId: string | null) => Block[];
  formatAttachment: (projectName: string | null, blocks: Pick<Block, 'title' | 'content'>[]) => string;
}
type Kind = 'contextBlocks' | 'savedPrompts';
interface SaveRules {
  suggestTitle: (text: string) => string;
  limitOf: (limits: object | null, kind: Kind) => number | string | null;
  isLimitReached: (limits: object | null, kind: Kind, count: number) => boolean;
}
const all = globalThis as unknown as { PromptProContext: ContextRules; PromptProSaveRules: SaveRules };
export const { visibleBlocks, blocksInUse, formatAttachment } = all.PromptProContext;
export const { suggestTitle, limitOf, isLimitReached } = all.PromptProSaveRules;
