import { useCallback, useEffect, useRef } from 'react';
import { FillSheet } from '../screens/FillSheet';
import { CopyButton } from '../ui/CopyButton';
import { useSheet } from '../ui/surfaces';
import { useToast } from '../ui/Toast';
import { SITES, siteOf, useChat, type SiteId } from './chat';
import type { Refusal } from './chrome';
import { blanksIn } from './shared';

/** One conversation in one tab */
export interface Place { tabId: number | null; url: string; site: SiteId | null }
/** `quiet`: whether Autocomplete was kept from the message before. See quiet() in content/panel-bridge.js */
export interface Written { ok: true; previous: string; written: string; quiet?: boolean; undo: () => Promise<Answered> }
export type Answered = Written | (Refusal & { now?: string });

/**
 * The only way the panel changes a message. The page looks whether its text is still `expected` and the conversation
 * still `url`, and changes nothing when one is not. Never throws.
 */
export async function writeToChat({ tabId, url, text, expected, quiet }: { tabId: number | null; url: string; text: string; expected: string; quiet?: boolean }): Promise<Answered> {
  if (tabId === null) return { ok: false, code: 'MOVED' };
  let answer: Answered | undefined;
  try { answer = await chrome.tabs.sendMessage(tabId, { type: 'PANEL_WRITE', text, expected, url, quiet }, { frameId: 0 }); } catch { /* the tab is gone */ }
  if (!answer) return { ok: false, code: 'NO_PAGE' };
  if (!answer.ok) return answer;
  const { previous, written, quiet: before } = answer;
  return { ...answer, undo: () => writeToChat({ tabId, url, text: previous, expected: written, quiet: before }) };
}

/** The address without what comes after ? and #, as the page says it */
export const bare = (url: string | undefined) => { try { const { origin, pathname } = new URL(url ?? ''); return origin + pathname; } catch { return ''; } };
const REFUSED = "Couldn't change the message. Copy the text instead.";

interface Put { place: Place; text: string; expected: string; why: string; label: string; title?: string; quiet?: boolean }

/** Changes a message, and asks the user where that needs them. */
export function useWrite() {
  const chat = useChat();
  const now = useRef(chat);
  useEffect(() => { now.current = chat; });
  const sheet = useSheet();
  const toast = useToast();

  return useCallback(function use() {
    /** This text belongs to another chat than the one that is open. */
    async function elsewhere(place: Place, text: string) {
      const tab = place.tabId === null ? null : await chrome.tabs.get(place.tabId).catch(() => null);
      sheet.open(`${place.site ? SITES[place.site] : 'That chat'} isn’t open here`, <Elsewhere place={place} text={text} windowId={tab && bare(tab.url) === place.url ? tab.windowId : null} />);
    }

    /** Resolves to what was written, also when the user had to say "anyway" first. Not at all when they keep their message. */
    async function put(job: Put, done: (written: Written) => void | Promise<void>): Promise<void> {
      const { place, text, expected, quiet } = job;
      if (now.current.tabId !== place.tabId || bare(now.current.url) !== place.url) return elsewhere(place, text);
      const answer = await writeToChat({ ...place, text, expected, quiet });
      if (answer.ok) return done(answer);
      if (answer.code === 'MOVED') return elsewhere(place, text);
      if (answer.code === 'NO_BOX') return toast('There is no message box on this page.', undefined, 'bad');
      if (answer.code !== 'CHANGED') return toast(REFUSED, undefined, 'bad');
      // "Anyway" means the text that is there now. If more is written meanwhile, it asks again.
      sheet.open(job.title ?? 'Your message changed', <Changed why={job.why} label={job.label} onAnyway={() => { sheet.close(); void put({ ...job, expected: answer.now ?? '' }, done); }} />);
    }

    const undo = (place: Place, { previous, written, quiet }: Written) => () => {
      void put({ place, text: previous, expected: written, quiet, why: 'Undo would remove what you wrote since.', label: 'Undo anyway' }, () => {});
    };

    /** Puts a request about a reply above what the user has written. Autocomplete gets none of it. Words that came in the last moment stay too. */
    async function addAbove({ place, text, expected }: Pick<Put, 'place' | 'text' | 'expected'>, done: (written: Written) => void): Promise<void> {
      const whole = (words: string) => (words.trim() ? `${text}\n\n${words}` : text);
      for (let tries = 0, words = expected; tries < 3; tries++) {
        if (now.current.tabId !== place.tabId || bare(now.current.url) !== place.url) return elsewhere(place, text);
        const answer = await writeToChat({ ...place, text: whole(words), expected: words, quiet: true });
        if (answer.ok) return done(answer);
        if (answer.code === 'MOVED') return elsewhere(place, text);
        if (answer.code === 'NO_BOX') return toast('There is no message box on this page.', undefined, 'bad');
        // Stop if it is in the box after all: it must not come twice
        if (answer.code !== 'CHANGED' || answer.now === undefined || answer.now.includes(text)) break;
        words = answer.now;
      }
      toast(REFUSED, undefined, 'bad');
    }

    return {
      put,
      undo,
      addAbove,
      /** Puts a text in the open chat. When there is a message, the user is asked first. `done` gets the Undo. */
      async insert(text: string, done: (undo: () => void, site: string) => void | Promise<void>) {
        const { tabId, site, send } = now.current;
        const read = await send<{ text: string; url: string }>('PANEL_READ');
        if (!read.ok || tabId === null) return toast("Couldn't reach the chat. Reload the page and try again.", undefined, 'bad');
        const place = { tabId, url: read.url, site };
        return put({ place, text, expected: read.text.trim() ? '' : read.text, title: 'Your chat has a message', why: 'Inserting this text removes your message.', label: 'Replace anyway' }, (w) => done(undo(place, w), site ? SITES[site] : ''));
      },
      /** Asks for the {{blanks}} in a text first, when it has any. */
      fill(text: string, button: string, run: (text: string) => void) {
        if (!blanksIn(text).length) return run(text);
        sheet.open('Fill in the blanks', <FillSheet text={text} button={button} onFill={(filled) => { sheet.close(); run(filled); }} />);
      }
    };
  }, [sheet, toast])();
}

/** Puts a text in the chat that is open, with Undo, after asking for its blanks. */
export function useInsert() {
  const { site, state } = useChat();
  const write = useWrite();
  const toast = useToast();
  const ready = site !== null && state === 'ready';
  const button = ready ? `Insert in ${SITES[site]}` : 'Open a chat to insert';
  /** `done` can say so in the button first. Undo comes when it has. */
  const busy = useRef(false); // two quick presses are one: the second would undo to the first
  const insert = (text: string, done?: () => void | Promise<void>) => {
    if (busy.current) return;
    write.fill(text, button, (filled) => {
      const free = () => { busy.current = false; };
      busy.current = true;
      void write.insert(filled, async (undo, name) => {
        busy.current = true; // also after someone was asked first
        await done?.();
        free();
        toast(`Inserted in ${name}`, undo);
      }).then(free, free);
    });
  };
  return { ready, button, insert };
}

function Changed({ why, label, onAnyway }: { why: string; label: string; onAnyway: () => void }) {
  const sheet = useSheet();
  return <>
    <p className="soft">{why}</p>
    <button type="button" className="cta wide" onClick={sheet.close}>Keep my message</button>
    <button type="button" className="ghost wide next" onClick={onAnyway}>{label}</button>
  </>;
}

/** `windowId` is given while the tab still shows that conversation. */
function Elsewhere({ place, text, windowId }: { place: Place; text: string; windowId: number | null }) {
  const sheet = useSheet();
  const name = place.site ? SITES[place.site] : 'another chat';
  return <>
    <p className="soft">This text belongs to a message in {name}. {windowId === null ? 'That chat was closed or shows something else, so copy the text.' : 'You can go back to that chat, or copy the text.'}</p>
    {windowId !== null && <button type="button" className="cta wide" onClick={() => {
      sheet.close();
      void chrome.tabs.update(place.tabId!, { active: true });
      void chrome.windows.update(windowId, { focused: true });
    }}>Go to that chat</button>}
    <CopyButton text={text} label="Copy the text" className={windowId === null ? 'cta wide' : 'ghost wide next'} />
  </>;
}

export const siteIn = (upgrade: { siteId?: string; url?: string }): SiteId | null => (upgrade.siteId && upgrade.siteId in SITES ? (upgrade.siteId as SiteId) : siteOf(upgrade.url));
