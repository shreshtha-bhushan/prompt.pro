import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeChrome } from '../test/chrome';
import { handOver, packText } from './handover';

const PACK = { from: 'chatgpt' as const, next: 'Draw the kitchen', rules: '- No emojis\n- Sound warm', notes: [{ title: 'Voice', content: 'Warm.' }, { title: 'Dates', content: 'March.' }], reply: { text: 'We measure\nevery wall.', from: 'reply' as const } };

describe('the text another AI gets', () => {
  it('has every part under its own name', () => {
    expect(packText(PACK)).toBe('I am continuing work from ChatGPT.\n\nNext step\nDraw the kitchen\n\nRules\n- No emojis\n- Sound warm\n\nVoice\nWarm.\n\nDates\nMarch.\n\nLast reply in ChatGPT\nWe measure\nevery wall.');
  });
  it('leaves no heading for a part that is left out', () => {
    expect(packText({ from: null, next: '  ', rules: '', notes: [], reply: null })).toBe('I am continuing work from another chat.');
  });
  it('says when it is text the user selected', () => {
    expect(packText({ ...PACK, next: '', rules: '', notes: [], reply: { text: 'Hi', from: 'selection' } })).toBe('I am continuing work from ChatGPT.\n\nSelected text in ChatGPT\nHi');
  });
});

/** A new chat in tab 100. `box` is what its message box holds, or null while it has none. */
function newChat() {
  const chat = { box: '' as string | null, url: 'https://claude.ai/new', gone: false, drops: 0, writes: [] as string[], site: 'claude', reads: 0, onRead: (_n: number) => {} };
  const c = fakeChrome();
  c.api.tabs.get = (async () => { if (chat.gone) throw new Error('No tab'); return { id: 100, url: chat.url }; }) as any;
  c.api.tabs.sendMessage = (async (_id: number, m: any) => {
    if (m.type === 'PANEL_READ') chat.onRead(++chat.reads);
    if (chat.gone || chat.box === null) throw new Error('Receiving end does not exist.');
    if (m.type === 'PANEL_READ') return { ok: true, text: chat.box, blocks: [], attached: false, url: chat.url, site: chat.site, hasBox: true };
    if (m.url !== chat.url) return { ok: false, code: 'MOVED' };
    if (m.expected !== chat.box) return { ok: false, code: 'CHANGED', now: chat.box };
    expect(m.quiet).toBe(true);
    chat.writes.push(m.text);
    if (chat.drops-- > 0) return { ok: true, previous: '', written: m.text };
    chat.box = m.text;
    return { ok: true, previous: '', written: m.text };
  }) as any;
  return { chat, c };
}

describe('opening a new chat', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const go = async (more: object = {}, ms = 60_000) => {
    const done = handOver({ to: 'claude', text: 'Pack', stop: new AbortController().signal, ...more });
    await vi.advanceTimersByTimeAsync(ms);
    return done;
  };

  it('puts the text in the empty box, once', async () => {
    const { chat, c } = newChat();
    expect(await go()).toEqual({ ok: true, tabId: 100 });
    expect([c.opened, chat.writes, chat.box]).toEqual([['https://claude.ai/new'], ['Pack'], 'Pack']);
  });
  it('waits while the page loads', async () => {
    const { chat } = newChat(); chat.box = null;
    chat.onRead = (n) => { if (n === 12) chat.box = ''; };
    expect(await go()).toEqual({ ok: true, tabId: 100 });
  });
  it('never touches a draft, also one that comes back a moment later', async () => {
    const { chat } = newChat(); chat.onRead = (n) => { if (n === 3) chat.box = 'My old draft'; };
    expect(await go()).toEqual({ ok: false, code: 'DRAFT', tabId: 100 });
    expect([chat.writes, chat.box]).toEqual([[], 'My old draft']);
  });
  it('never touches words typed between the last look and the writing', async () => {
    const { chat, c } = newChat(); const send = c.api.tabs.sendMessage;
    c.api.tabs.sendMessage = (async (id: number, m: any) => { if (m.type === 'PANEL_WRITE') chat.box = 'typed'; return send(id, m); }) as any;
    expect(await go()).toEqual({ ok: false, code: 'DRAFT', tabId: 100 });
    expect(chat.box).toBe('typed');
  });
  it('writes once more when the site dropped the text, and not a third time', async () => {
    const a = newChat(); a.chat.drops = 1;
    expect(await go()).toEqual({ ok: true, tabId: 100 }); expect(a.chat.writes).toEqual(['Pack', 'Pack']);
    const b = newChat(); b.chat.drops = 9;
    expect(await go()).toEqual({ ok: false, code: 'REFUSED', tabId: 100 }); expect(b.chat.writes).toHaveLength(2);
  });
  it('does not write again into the chat the message was sent in', async () => {
    const { chat, c } = newChat(); const send = c.api.tabs.sendMessage;
    c.api.tabs.sendMessage = (async (id: number, m: any) => { const a = await send(id, m); if (m.type === 'PANEL_WRITE') { chat.box = ''; chat.url = 'https://claude.ai/chat/1'; } return a; }) as any;
    expect(await go()).toEqual({ ok: true, tabId: 100 }); expect(chat.writes).toHaveLength(1);
  });
  it('writes nothing after it was stopped', async () => {
    const { chat } = newChat(); const stop = new AbortController(); chat.onRead = (n) => { if (n === 2) stop.abort(); };
    expect(await go({ stop: stop.signal })).toEqual({ ok: false, code: 'STOPPED' }); expect(chat.writes).toEqual([]);
  });
  it('says so when the tab was closed, and when there is no message box', async () => {
    const a = newChat(); a.chat.box = null; a.chat.onRead = (n) => { if (n === 3) a.chat.gone = true; };
    expect(await go()).toEqual({ ok: false, code: 'CLOSED' });
    const b = newChat(); b.chat.box = null;
    expect(await go()).toEqual({ ok: false, code: 'NO_BOX', tabId: 100 });
  });
  it('gives nothing to another site that the page went to', async () => {
    const { chat } = newChat(); chat.site = 'gemini';
    expect(await go()).toMatchObject({ ok: false, code: 'NO_BOX' }); expect(chat.writes).toEqual([]);
  });
  it('uses the tab of the try before', async () => {
    const { c } = newChat();
    expect(await go({ tabId: 7 })).toEqual({ ok: true, tabId: 7 }); expect(c.opened).toEqual([]);
  });
});
