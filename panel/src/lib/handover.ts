import { SITES, type SiteId } from './chat';
import { writeToChat } from './write';

export const NEW_CHAT: Record<SiteId, string> = {
  chatgpt: 'https://chatgpt.com/', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app', grok: 'https://grok.com/'
};

export interface Pack {
  from: SiteId | null;
  next: string;
  /** The rules note, one rule on each line, as it is stored */
  rules: string;
  notes: { title: string; content: string }[];
  reply: { text: string; from: 'reply' | 'selection' } | null;
}

/** What the other AI gets. The first line is known to quiet() in content/panel-bridge.js: Autocomplete reads none of this. */
export function packText({ from, next, rules, notes, reply }: Pack): string {
  const name = from ? SITES[from] : 'another chat';
  return [
    `I am continuing work from ${name}.`,
    next.trim() && `Next step\n${next.trim()}`,
    rules.trim() && `Rules\n${rules.trim()}`,
    ...notes.map((n) => `${n.title}\n${n.content}`),
    reply?.text.trim() && `${reply.from === 'reply' ? 'Last reply' : 'Selected text'} in ${name}\n${reply.text.trim()}`
  ].filter(Boolean).join('\n\n');
}

export type Handed = { ok: true; tabId: number } | { ok: false; code: 'DRAFT' | 'NO_BOX' | 'CLOSED' | 'STOPPED' | 'REFUSED'; tabId?: number };
interface Read { ok: boolean; site?: SiteId; hasBox?: boolean; text: string; attached: boolean; url: string }

const LOOK_MS = 400;
/** A new chat can put an old draft back a moment after it opened. */
const CALM_LOOKS = 3;
const PATIENCE_MS = 30_000;
/** Some sites draw their message box a second time, and drop what was in it. */
const KEPT_MS = 1200;
const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

/**
 * Opens a new chat and puts the text in its message box, only while that box is empty. Nothing is sent.
 * `tabId` is a chat that was opened by an earlier try. Never throws.
 */
export async function handOver({ to, text, stop, tabId }: { to: SiteId; text: string; stop: AbortSignal; tabId?: number }): Promise<Handed> {
  const exists = async (id: number) => chrome.tabs.get(id).then(() => true, () => false);
  const read = async (id: number): Promise<Read | null> => {
    try {
      const answer: Read | undefined = await chrome.tabs.sendMessage(id, { type: 'PANEL_READ' }, { frameId: 0 });
      return answer?.ok && answer.site === to && answer.hasBox ? answer : null;
    } catch { return null; } // it is still loading, or asks for a sign-in
  };
  const isEmpty = (r: Read) => !r.text.trim() && !r.attached;

  let id = tabId;
  if (id !== undefined && await exists(id)) await chrome.tabs.update(id, { active: true }).catch(() => {});
  else {
    try { id = (await chrome.tabs.create({ url: NEW_CHAT[to] })).id; } catch { /* below */ }
    if (id === undefined) return { ok: false, code: 'CLOSED' };
  }

  let calm = 0;
  let last: Read | null = null;
  for (const end = Date.now() + PATIENCE_MS; calm < CALM_LOOKS;) {
    if (stop.aborted) return { ok: false, code: 'STOPPED' };
    if (!(await exists(id))) return { ok: false, code: 'CLOSED' };
    const now = await read(id);
    if (now && !isEmpty(now)) return { ok: false, code: 'DRAFT', tabId: id };
    calm = !now ? 0 : last?.url === now.url ? calm + 1 : 1;
    last = now;
    if (calm >= CALM_LOOKS) break;
    if (Date.now() > end) return { ok: false, code: 'NO_BOX', tabId: id };
    await wait(LOOK_MS);
  }

  for (let tries = 0; tries < 2; tries++) {
    if (stop.aborted) return { ok: false, code: 'STOPPED' };
    // The page looks once more itself, in the moment it writes
    const answer = await writeToChat({ tabId: id, url: last!.url, text, expected: last!.text, quiet: true });
    if (!answer.ok) return answer.code === 'CHANGED' ? { ok: false, code: 'DRAFT', tabId: id } : { ok: false, code: 'REFUSED', tabId: id };
    await wait(KEPT_MS);
    const now = await read(id);
    // Not empty: it is there, perhaps with more words. Another address: it was sent already.
    if (now && (!isEmpty(now) || now.url !== last!.url)) return { ok: true, tabId: id };
    if (now) last = now;
    else if (!(await exists(id))) return { ok: false, code: 'CLOSED' };
  }
  return { ok: false, code: 'REFUSED', tabId: id };
}
