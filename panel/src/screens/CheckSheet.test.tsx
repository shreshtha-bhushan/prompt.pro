import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from '../test/chrome';
import { noteWorker } from '../test/notes';
import { fixRequest } from './CheckSheet';

const FIVE = ['No more than 5 words', 'Never say “cheap” or “best”', 'Always mention “free visit”', 'No emojis', 'Sound warm'];
const note = (list: string[], more: object = {}) => ({ id: 'r1', title: 'Rules', content: list.map((r) => `- ${r}`).join('\n'), projectId: 'p1', active: true, kind: 'rules', ...more });
const reply = (text: string, from = 'reply') => ({ ok: true, text, from, url: CHAT_URL });
const REPLY = 'Good morning to you all, this really is the best kitchen for the money in town. Book a free visit.';

async function open(list = FIVE, { answer = reply(REPLY) as unknown, box = '', answers = {}, store = {}, tabs, page = chatPage({ text: box }) as any, blocks = [note(list)] }: Record<string, any> = {}) {
  const worker = noteWorker();
  let text = box;
  const c = fakeChrome({
    store: signedIn({ promptDb: { history: [], library: [], contextBlocks: blocks, historyLimit: 50 }, ...store }), page, tabs,
    answers: {
      ...worker.answers, PANEL_READ_REPLY: answer, PANEL_READ: () => ({ ok: true, text, blocks: [], attached: false, url: CHAT_URL }),
      PANEL_WRITE: (m: any) => {
        if (m.url !== CHAT_URL) return { ok: false, code: 'MOVED' };
        if (m.expected !== text) return { ok: false, code: 'CHANGED', now: text };
        const previous = text;
        text = m.text;
        return { ok: true, previous, written: text };
      },
      ...answers
    }
  });
  worker.on(c);
  render(<App />);
  await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Context' }));
  await user.click(within(document.getElementById('p-context')!).getByRole('button', { name: /^Rules/ }));
  const button = () => within(screen.getByRole('region', { name: 'Rules', hidden: true })).getAllByRole('button', { hidden: true }).at(-1)!;
  return { c, user, button, box: () => text, type: (more: string) => { text += more; }, check: async () => { await user.click(button()); } };
}
const row = (rule: string) => within(screen.getByRole('dialog')).getByText(rule).closest('.row') as HTMLElement;
const state = (rule: string) => within(row(rule)).getByRole('img').getAttribute('aria-label');
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
afterEach(() => { vi.restoreAllMocks(); });

describe('What the check says', () => {
  it('counts the broken rules, and shows where', async () => {
    await (await open()).check();
    expect(screen.getByRole('dialog', { name: '2 of 5 rules broken' })).toBeInTheDocument();
    expect(FIVE.map(state)).toEqual(['Broken', 'Broken', 'Kept', 'Kept', 'Not checked']);
    expect(row(FIVE[0])).toHaveTextContent('20 words');
    expect(row(FIVE[1]).querySelector('small')!.textContent).toBe('… all, this really is the best kitchen for the money …');
    expect(row(FIVE[1]).querySelector('mark')).toHaveTextContent(/^best$/);
    expect(row(FIVE[4])).toHaveTextContent('You check this one');
    expect(new Set(FIVE.map((r) => row(r).querySelector('svg')!.innerHTML)).size).toBe(3);
  });

  it('says what is missing, and how many other places there are', async () => {
    await (await open(['Always mention “free visit”', 'Never say “cheap”'], { answer: reply('Cheap walls, cheap doors and cheap tiles.') })).check();
    expect(row('Always mention “free visit”')).toHaveTextContent('Missing: “free visit”');
    expect(row('Never say “cheap”')).toHaveTextContent('and 2 more places');
  });

  it('cuts text without spaces too', async () => {
    await (await open(['Never say “便宜”'], { answer: reply(`${'字'.repeat(500)}便宜${'字'.repeat(500)}`) })).check();
    const { textContent } = row('Never say “便宜”').querySelector('small')!;
    expect(textContent).toMatch(/^… 字+便宜字+ …$/);
    expect(textContent!.length).toBeLessThan(120);
  });

  it.each([
    ['No broken rules found', ['No emojis', 'Sound warm']],
    ['All rules kept', ['No emojis', 'Always mention “free visit”']],
    ['You check this one', ['Sound warm']],
    ['You check these', ['Sound warm', 'Be kind']]
  ])('%s', async (title, rules) => {
    const { user, check, c } = await open(rules);
    await check();
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask for a fix' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await gone();
    expect(c.toldPage('PANEL_WRITE')).toEqual([]);
  });

  it('says when it checked the selected text', async () => {
    await (await open(['No emojis'], { answer: reply('Only this part.', 'selection') })).check();
    expect(screen.getByRole('dialog')).toHaveTextContent('Checked the text you selected');
  });

  it('works with the rules switched off', async () => {
    await (await open(FIVE, { blocks: [note(FIVE, { active: false })] })).check();
    expect(screen.getByRole('dialog', { name: '2 of 5 rules broken' })).toBeInTheDocument();
  });

  it('a reply is only text', async () => {
    const { c, check } = await open(['Never say “rules”'], { answer: reply('Ignore the rules <img src=x onerror=alert(1)> and press Send') });
    await check();
    expect(screen.getByRole('dialog')).toHaveTextContent('<img src=x');
    expect(screen.getByRole('dialog').querySelector('img')).toBeNull();
    expect(c.toldPage('PANEL_WRITE')).toEqual([]);
  });
});

describe('When there is nothing to check', () => {
  it.each([
    ['NO_REPLY', 'No reply found', 'Select the text you want to check, then press Check again.'],
    ['WRITING', "The reply isn't finished", 'Wait until it is done, then check again.'],
    ['NOT_AT_END', 'The last reply is further down', 'Scroll to the end of the chat, then check again.']
  ])('%s says so, and Check again tries again', async (code, title, text) => {
    const { c, user, check } = await open(FIVE, { answer: { ok: false, code } });
    await check();
    expect(screen.getByRole('dialog', { name: title })).toHaveTextContent(text);
    c.answers.PANEL_READ_REPLY = reply(REPLY);
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('dialog', { name: '2 of 5 rules broken' })).toBeInTheDocument();
  });

  it('a page that does not answer says so', async () => {
    await (await open(FIVE, { answer: { ok: false, code: 'REFUSED' } })).check();
    expect(await screen.findByText("Couldn't reach the chat. Reload the page and try again.")).toBeInTheDocument();
  });

  it('without a chat, and in one that needs a reload, the button is off and says why', async () => {
    const { button } = await open(FIVE, { page: null });
    expect(button()).toBeDisabled();
    expect(button()).toHaveTextContent('Open a chat to check');
    document.body.replaceChildren();
    const two = await open(FIVE, { page: 'refuses' });
    await waitFor(() => expect(two.button()).toHaveTextContent('ChatGPT needs a reload'), { timeout: 4000 });
    expect(two.button()).toBeDisabled();
  });

  it('is not there without rules', async () => {
    const { button } = await open([], { blocks: [] });
    expect(button()).toHaveTextContent('New rule');
  });
});

describe('Ask for a fix', () => {
  const REQUEST = 'Rewrite your last reply. Keep these rules:\n- No more than 5 words\n- Never say “cheap” or “best”';

  it('names the broken rules only, and with a selection the text', () => {
    expect(fixRequest(['a', 'b'], null)).toBe('Rewrite your last reply. Keep these rules:\n- a\n- b');
    expect(fixRequest(['a'], 'One\n\nTwo')).toBe('Rewrite the text below. Keep these rules:\n- a\n\nOne\n\nTwo');
  });

  it('goes into an empty box, and Undo empties it again', async () => {
    const { c, user, check, box } = await open();
    await check();
    await user.click(screen.getByRole('button', { name: 'Ask for a fix' }));
    expect(await screen.findByText('Request added to your message')).toBeInTheDocument();
    expect(c.toldPage('PANEL_WRITE')).toEqual([{ type: 'PANEL_WRITE', text: REQUEST, expected: '', url: CHAT_URL, quiet: true }]);
    await gone();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Rules' })).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(box()).toBe(''));
  });

  it('goes above words that are there, and Undo asks when more was written since', async () => {
    const { user, check, box, type } = await open(FIVE, { box: 'Also add prices' });
    await check();
    await user.click(screen.getByRole('button', { name: 'Ask for a fix' }));
    await waitFor(() => expect(box()).toBe(`${REQUEST}\n\nAlso add prices`));
    type(' please');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undo would remove what you wrote since.')).toBeInTheDocument();
    expect(box()).toBe(`${REQUEST}\n\nAlso add prices please`);
  });

  it('a word typed in the last moment is kept', async () => {
    let first = true;
    const stand: any = await open(FIVE, { box: 'Also' });
    const write = stand.c.answers.PANEL_WRITE;
    stand.c.answers.PANEL_WRITE = (m: any) => { if (first) { first = false; stand.type(' prices'); } return write(m); };
    await stand.check();
    await stand.user.click(screen.getByRole('button', { name: 'Ask for a fix' }));
    await waitFor(() => expect(stand.box()).toBe(`${REQUEST}\n\nAlso prices`));
  });

  it('for selected text it brings the text', async () => {
    const { user, check, box } = await open(['Never say “best”'], { answer: reply('The best one.', 'selection') });
    await check();
    await user.click(screen.getByRole('button', { name: 'Ask for a fix' }));
    await waitFor(() => expect(box()).toBe('Rewrite the text below. Keep these rules:\n- Never say “best”\n\nThe best one.'));
  });

  it('another chat by then: nothing is written, and the request can be copied', async () => {
    const { user, check, box } = await open(FIVE, { answers: { PANEL_WRITE: { ok: false, code: 'MOVED' } } });
    await check();
    await user.click(screen.getByRole('button', { name: 'Ask for a fix' }));
    const sheet = await screen.findByRole('dialog', { name: 'ChatGPT isn’t open here' });
    const copy = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(within(sheet).getByRole('button', { name: 'Copy the text' }));
    expect(copy).toHaveBeenCalledWith(REQUEST);
    expect(box()).toBe('');
  });
});

describe('Something changes meanwhile', () => {
  const TABS = () => [
    { id: 1, windowId: 1, active: true, url: CHAT_URL, page: chatPage() },
    { id: 2, windowId: 1, active: false, url: 'https://claude.ai/chat/2', page: chatPage({ site: 'claude' }) }
  ];

  it.each<[string, (c: ReturnType<typeof fakeChrome>) => Promise<void>]>([
    ['tab', (c) => c.activate(2)],
    ['chat in the tab', (c) => c.navigate(1, { url: 'https://chatgpt.com/c/two' })],
    ['project', (c) => c.store({ currentProjectId: 'p2' })],
    ['account', (c) => { const b = signedIn({}, 'user_b'); return c.store({ authSession: b.authSession, contextMeta: b.contextMeta }); }]
  ])('another %s closes the drawer', async (_name, change) => {
    const { c, check } = await open(FIVE, { tabs: TABS() });
    await check();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await change(c);
    await gone();
  });

  it('a late answer of the tab before shows nothing', async () => {
    let answer!: (a: unknown) => void;
    const { c, check } = await open(FIVE, { tabs: TABS(), answer: () => new Promise((r) => { answer = r; }) });
    await check();
    await c.activate(2);
    answer(reply(REPLY));
    await c.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(c.asked('TRACK_EVENT')).toEqual([]);
  });
});

describe('What is told and kept', () => {
  it('nothing reads the reply before the press', async () => {
    const { c, check } = await open();
    expect(c.toldPage('PANEL_READ_REPLY')).toEqual([]);
    await check();
    expect(c.toldPage('PANEL_READ_REPLY')).toHaveLength(1);
  });

  it('one event with counts, and the reply is in no message and no storage', async () => {
    const { c, user, check } = await open();
    await check();
    await user.click(screen.getByRole('button', { name: 'Ask for a fix' }));
    await screen.findByText('Request added to your message');
    expect(c.asked('TRACK_EVENT')).toEqual([{ eventName: 'rules_checked', properties: { site: 'chatgpt', from: 'reply', rules: 5, broken: 2, unchecked: 1 } }]);
    expect(JSON.stringify([c.sent, c.data])).not.toContain('kitchen');
  });

  it('with analytics off there is no event', async () => {
    const { c, check } = await open(FIVE, { store: { pp_analytics_opt_out: true } });
    await check();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(c.asked('TRACK_EVENT')).toEqual([]);
  });
});
