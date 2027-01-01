import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from '../test/chrome';

const BLOCKS = [{ title: 'React stack', content: 'Next.js and TypeScript.' }];
const NOTES = [{ id: 'n1', ...BLOCKS[0], projectId: 'p1', active: true }];
const store = (more: object = {}) => signedIn({ promptDb: { history: [], library: [], contextBlocks: NOTES, historyLimit: 50 }, ...more });
const COST = { quick: 1, advanced: 5, max: 10 } as const;

type Options = NonNullable<Parameters<typeof fakeChrome>[0]>;
/** A panel whose service worker stores upgrades as background/upgrades.js does. Tests decide how each one goes on. */
async function open({ text = 'write a post', ...options }: Options & { text?: string } = {}) {
  let next = 0;
  let box = text;
  const c = fakeChrome({ store: store(), page: chatPage({ text, score: 40 }), ...options });
  const all = () => (c.data.upgrades ?? []) as any[];
  const change = (id: string, f: (u: any) => object | null) => c.api.storage.local.set({ upgrades: all().flatMap((u) => (u.id === id ? [f(u)].filter(Boolean) : [u])) });
  const worker = {
    PANEL_READ: () => ({ ok: true, text: box, blocks: BLOCKS, url: CHAT_URL }),
    START_UPGRADE: async ({ forAccount, ...p }: any) => {
      const id = `u${++next}`;
      await c.api.storage.local.set({ upgrades: [...all(), { ...p, id, owner: forAccount, cost: p.basic ? 0 : COST[p.mode as keyof typeof COST], state: 'sent', left: false, startedAt: Date.now() }] });
      return { ok: true, id };
    },
    LEAVE_UPGRADE: async ({ id }: any) => {
      const u = all().find((x) => x.id === id);
      await change(id, (x) => (x.state === 'sent' ? { ...x, left: true } : null));
      return { ok: true, sent: u?.state === 'sent', cost: u?.cost ?? 0 };
    },
    CLOSE_UPGRADE: async ({ id }: any) => { await change(id, () => null); return { ok: true }; },
    PANEL_WRITE: ({ text: to, expected, url }: any) => {
      if (url !== CHAT_URL) return { ok: false, code: 'MOVED' };
      if (expected !== box) return { ok: false, code: 'CHANGED', now: box };
      const previous = box;
      box = to;
      return { ok: true, previous, written: to };
    }
  };
  for (const [type, answer] of Object.entries(worker)) if (!(type in c.answers)) c.answers[type] = answer;
  const view = render(<App />);
  await c.settle();
  const user = userEvent.setup();
  return {
    c, user, view, all,
    get box() { return box; },
    type: (now: string) => { box = now; return c.say({ text: now }); },
    press: async () => { await user.click(screen.getByRole('button', { name: /^Upgrade/ })); await c.settle(); },
    finish: (rewritten = 'Write a better post.', more: object = {}) => act(async () => {
      const u = all().at(-1);
      await change(u.id, (x) => ({ ...x, state: 'done', result: { rewritten, score: { before: 40, after: 91 }, contextUsed: x.blocks.map((b: any) => b.title) }, ...more }));
      if (u.left) await change(u.id, () => null);
    }),
    end: (state: 'failed' | 'lost', error: object) => act(async () => { await change(all().at(-1).id, (x) => ({ ...x, state, error })); }),
    page: () => screen.queryByRole('region', { name: 'Upgrade' }),
    waiting: () => screen.queryByText('Upgrading your message'),
    paper: () => document.querySelector<HTMLElement>('.push .paper')!
  };
}
const replace = () => screen.getByRole('button', { name: 'Replace message' });
beforeEach(() => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });
afterEach(() => { vi.useRealTimers(); });

describe('Upgrade: starting', () => {
  it('sends what is in the box now, with its notes and the choices', async () => {
    const p = await open({ answers: { PANEL_READ: () => ({ ok: true, text: 'write a newer post', blocks: BLOCKS, url: CHAT_URL }) } });
    await p.press();
    expect(p.c.asked('START_UPGRADE')).toEqual([{
      tabId: 1, url: CHAT_URL, siteId: 'chatgpt', projectId: 'p1', projectName: 'PromptPro', blocks: BLOCKS, text: 'write a newer post',
      strategy: 'enhance', tone: 'professional', mode: 'quick', basic: false, forAccount: 'user_a'
    }]);
  });

  it('waits at once, and says what goes into it', async () => {
    let answer!: (v: unknown) => void;
    const p = await open({ answers: { PANEL_READ: () => new Promise((r) => { answer = r; }) } });
    await p.press();
    expect(p.waiting()).toBeInTheDocument();
    expect(screen.getByText('Enhance, Quick, professional tone')).toBeInTheDocument();
    await act(async () => answer({ ok: true, text: 'write a post', blocks: BLOCKS, url: CHAT_URL }));
    expect(p.waiting()).toBeInTheDocument();
  });

  it('left before it was sent: nothing is started', async () => {
    let answer!: (v: unknown) => void;
    const p = await open({ answers: { PANEL_READ: () => new Promise((r) => { answer = r; }) } });
    await p.press();
    await p.user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Stopped.')).toBeInTheDocument();
    await act(async () => answer({ ok: true, text: 'write a post', blocks: [], url: CHAT_URL }));
    await p.c.settle();
    expect(p.c.asked('START_UPGRADE')).toEqual([]);
  });

  it.each([
    [{ PANEL_READ: { ok: true, text: '  ', blocks: [], url: CHAT_URL } }, 'Write a message first.'],
    [{ PANEL_READ: { ok: false, code: 'NO_PAGE' } }, "Couldn't read your message. Reload the page and try again."],
    [{ START_UPGRADE: { ok: false, code: 'TOO_LONG', message: 'Prompt too long (max 10,000 characters)' } }, 'Prompt too long (max 10,000 characters)']
  ])('says why it could not start', async (answers, words) => {
    const p = await open({ answers });
    await p.press();
    expect(await screen.findByText(words)).toBeInTheDocument();
    await waitFor(() => expect(p.waiting()).toBeNull());
  });

  it('the result comes from what is stored', async () => {
    const p = await open();
    await p.press();
    await p.finish();
    expect(p.waiting()).toBeNull();
    expect(p.paper()).toHaveTextContent('Write a better post.');
    expect(p.page()).toHaveTextContent('ChatGPT · Enhance');
    expect(p.page()).toHaveTextContent('prompt score');
  });
});

describe('Upgrade: leaving and coming back', () => {
  it.each([['quick', '1 credit'], ['advanced', '5 credits']])('[R] Back while waiting in %s leaves it, and says the cost', async (mode, cost) => {
    const p = await open({ store: store({ selectedOptimizeMode: mode }) });
    await p.press();
    await p.user.click(screen.getByRole('button', { name: 'Back' }));
    expect(p.c.asked('LEAVE_UPGRADE')).toEqual([{ id: 'u1', forAccount: 'user_a' }]);
    expect(await screen.findByText(`Still finishing. This may use ${cost}.`)).toBeInTheDocument();
    await p.finish();
    await p.c.settle();
    expect(p.paper()).toBeNull(); // also not while the page leaves
    await waitFor(() => expect(p.waiting()).toBeNull());
    expect(p.paper()).toBeNull();
    expect(p.c.toldPage('PANEL_WRITE')).toEqual([]);
    expect(p.c.asked('CLOSE_UPGRADE')).toEqual([]);
  });

  it('[R] one that was not sent just stops', async () => {
    const p = await open({ answers: { LEAVE_UPGRADE: { ok: true, sent: false, cost: 0 } } });
    await p.press();
    await p.user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Stopped.')).toBeInTheDocument();
  });

  it('[R] the panel closes and opens again: still waiting, then the result', async () => {
    const p = await open();
    await p.press();
    p.view.unmount();
    render(<App />);
    await p.c.settle();
    expect(p.waiting()).toBeInTheDocument();
    await p.finish();
    expect(p.paper()).toHaveTextContent('Write a better post.');
  });

  it('[R] after leaving first, Home is there', async () => {
    const p = await open();
    await p.press();
    await p.user.click(screen.getByRole('button', { name: 'Back' }));
    p.view.unmount();
    render(<App />);
    await p.c.settle();
    expect(p.waiting()).toBeNull();
    expect(screen.getByRole('region', { name: 'Your message' })).toBeInTheDocument();
  });

  it('[R] what changes while it runs changes only the next one', async () => {
    const p = await open();
    await p.press();
    await p.c.store({ currentProjectId: 'p2', selectedOptimizeMode: 'advanced', settings: { defaultStrategy: 'concise', defaultTone: 'casual' }, promptDb: { history: [], library: [], contextBlocks: [], historyLimit: 50 } });
    await p.finish();
    expect(p.page()).toHaveTextContent('ChatGPT · Enhance');
    expect(p.page()).toHaveTextContent('Used 1 note');
    expect(p.page()).toHaveTextContent('Next.js and TypeScript.');
    expect(p.page()).toHaveTextContent('Each change uses 1 credit.');
    await p.user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: /Concise/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Project: Harbor Studio. Change project' })).toBeInTheDocument();
  });

  it('[R] another account signs in: its own Home, and nothing else', async () => {
    const p = await open();
    await p.press();
    await p.c.store({ ...signedIn({}, 'user_b') });
    expect(p.waiting()).toBeNull();
    await p.finish();
    expect(p.paper()).toBeNull();
    expect(screen.getByRole('region', { name: 'Your message' })).toBeInTheDocument();
  });

  it('Back from the result lets it go', async () => {
    const p = await open();
    await p.press();
    await p.finish();
    await p.user.click(screen.getByRole('button', { name: 'Back' }));
    expect(p.c.asked('CLOSE_UPGRADE')).toEqual([{ id: 'u1', forAccount: 'user_a' }]);
    expect(p.c.asked('LEAVE_UPGRADE')).toEqual([]);
  });
});

describe('Upgrade: when it does not work', () => {
  it('lost: says so, with the balance from the server', async () => {
    const p = await open();
    await p.press();
    await p.end('lost', { code: 'NO_ANSWER', message: "We couldn't get this upgrade back." });
    expect(screen.getByRole('heading', { name: "We couldn't get this upgrade back" })).toBeInTheDocument();
    expect(p.page()).toHaveTextContent('Try again looks for it once more. You won’t pay twice. You have 342 credits.');
    await p.user.click(screen.getByRole('button', { name: 'Try again' }));
    await p.c.settle();
    expect(p.c.asked('START_UPGRADE')).toHaveLength(2);
    expect(p.c.asked('START_UPGRADE')[1]).toMatchObject({ text: 'write a post', mode: 'quick', basic: false, blocks: BLOCKS, tabId: 1, url: CHAT_URL });
    expect(p.waiting()).toBeInTheDocument();
  });

  it.each([['gone from the server', 'RESULT_GONE', 0], ['too old', 'NO_ANSWER', 11 * 60 * 1000]])('lost, and %s: says that trying again is a new upgrade, and what it costs', async (_why, code, age) => {
    const p = await open();
    await p.press();
    await p.end('lost', { code, message: '' });
    await act(async () => { await p.c.api.storage.local.set({ upgrades: p.all().map((u: any) => ({ ...u, startedAt: u.startedAt - age })) }); });
    expect(p.page()).toHaveTextContent('It may have used 1 credit. Trying again uses 1 more. You have 342 credits.');
  });

  it('while it runs, the worker is asked to go on, also when the panel is seen again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const p = await open();
    await act(() => vi.advanceTimersByTimeAsync(40_000));
    expect(p.c.asked('RESUME_UPGRADES')).toHaveLength(0);
    await p.press();
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(p.c.asked('RESUME_UPGRADES')).toHaveLength(2);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(p.c.asked('RESUME_UPGRADES')).toHaveLength(3);
    await p.finish();
    await act(() => vi.advanceTimersByTimeAsync(40_000));
    expect(p.c.asked('RESUME_UPGRADES')).toHaveLength(3);
    vi.useRealTimers();
  });

  it('says to the worker when the notes are in the message already', async () => {
    const p = await open({ answers: { PANEL_READ: () => ({ ok: true, text: 'write a post', blocks: BLOCKS, attached: true, url: CHAT_URL }) } });
    await p.press();
    expect(p.c.asked('START_UPGRADE')[0]).toMatchObject({ attached: true });
    await p.end('failed', { code: 'OPT_PROVIDER_ERROR', message: 'x', status: 502 });
    await p.user.click(screen.getByRole('button', { name: 'Use the basic rewrite' }));
    expect(p.c.asked('START_UPGRADE')[1]).toMatchObject({ attached: true, basic: true });
  });

  it.each([
    ['INSUFFICIENT_CREDITS', 402, 'You are out of credits for this billing period.', ['See plans']],
    ['TIER_LOCKED', 403, 'This optimization mode requires a higher plan tier.', ['See plans']],
    ['PROMPT_TOO_LONG', 413, 'This prompt is too long for this mode on your plan.', ['See plans']],
    ['TOO_MANY_ACTIVE', 429, 'Rate limit reached. Please wait a moment and try again.', ['Try again']],
    ['SIGNED_OUT', undefined, 'Sign in to upgrade.', ['Sign in']],
    ['OPT_PROVIDER_ERROR', 502, "The model didn't answer.", ['Try again', 'Use the basic rewrite']]
  ])('%s: its message and what to do', async (code, status, message, buttons) => {
    const p = await open();
    await p.press();
    await p.end('failed', { code, message, status });
    const page = p.page()!;
    expect(within(page).getByText(message)).toBeInTheDocument();
    expect(within(page).getAllByRole('button').map((b) => b.textContent).filter(Boolean)).toEqual(buttons);
    expect(p.c.asked('START_UPGRADE')).toHaveLength(1);
  });

  it('the basic rewrite only when it is chosen', async () => {
    const p = await open();
    await p.press();
    await p.end('failed', { code: 'HTTP_500', status: 500, message: 'x' });
    await p.user.click(screen.getByRole('button', { name: 'Use the basic rewrite' }));
    await p.c.settle();
    expect(p.c.asked('START_UPGRADE')[1]).toMatchObject({ basic: true, text: 'write a post' });
    expect(p.c.asked('CLOSE_UPGRADE')).toEqual([{ id: 'u1', forAccount: 'user_a' }]);
  });
});

describe('Upgrade: the result', () => {
  async function result(options: Parameters<typeof open>[0] = {}, rewritten?: string) {
    const p = await open(options);
    await p.press();
    await p.finish(rewritten);
    return p;
  }

  it('three views', async () => {
    const p = await result();
    await p.user.click(screen.getByRole('radio', { name: 'Original' }));
    expect(p.paper()).toHaveTextContent('write a post');
    await p.user.click(screen.getByRole('radio', { name: 'Changes' }));
    expect(p.paper().querySelector('del')).not.toBeNull();
    expect(p.paper().querySelector('ins')).not.toBeNull();
  });

  it('Tab goes on from the text to the changes and to Replace, and round again', async () => {
    const p = await result();
    p.paper().focus();
    await p.user.tab();
    expect(screen.getByRole('button', { name: 'Shorter' })).toHaveFocus();
    await p.user.tab({ shift: true });
    expect(p.paper()).toHaveFocus();
    screen.getByRole('button', { name: 'Save to Library' }).focus();
    await p.user.tab();
    expect(screen.getByRole('button', { name: 'Back' })).toHaveFocus();
  });

  it('replaces the message at once, says so, goes back, and can undo it', async () => {
    const p = await result();
    await p.user.click(replace());
    expect(p.c.toldPage('PANEL_WRITE')).toEqual([{ type: 'PANEL_WRITE', text: 'Write a better post.', expected: 'write a post', url: CHAT_URL }]);
    expect(await screen.findByText('Message replaced', {}, { timeout: 2500 })).toBeInTheDocument();
    expect(p.c.asked('CLOSE_UPGRADE')).toHaveLength(1);
    expect(p.c.asked('TRACK_EVENT')).toEqual([{ eventName: 'upgrade_used', properties: { site: 'chatgpt', source: 'panel', strategy: 'enhance' } }]);
    await p.user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(p.box).toBe('write a post'));
    expect(p.c.toldPage('PANEL_WRITE')[1]).toMatchObject({ expected: 'Write a better post.', text: 'write a post' });
  });

  it('puts in what someone changed by hand', async () => {
    const p = await result();
    p.paper().textContent = 'My own words.';
    fireEvent.input(p.paper());
    await p.user.click(replace());
    await waitFor(() => expect(p.box).toBe('My own words.'));
  });

  it('[R] someone wrote in the chat since: asks, and Keep my message is the main button', async () => {
    const p = await result();
    await p.type('write a post about tea');
    await p.user.click(replace());
    const sheet = await screen.findByRole('dialog', { name: 'Your message changed' });
    expect(within(sheet).getByRole('button', { name: 'Keep my message' })).toHaveClass('cta');
    expect(p.box).toBe('write a post about tea');
    // …and again if they wrote more while it asked
    await p.type('write a post about green tea');
    await p.user.click(within(sheet).getByRole('button', { name: 'Replace anyway' }));
    await p.c.settle();
    expect(p.box).toBe('write a post about green tea');
    await p.user.click(await screen.findByRole('button', { name: 'Replace anyway' }));
    await waitFor(() => expect(p.box).toBe('Write a better post.'));
  });

  it('[R] Undo after someone wrote more asks first', async () => {
    const p = await result();
    await p.user.click(replace());
    await screen.findByText('Message replaced', {}, { timeout: 2500 });
    await p.type('Write a better post. And a title.');
    await p.user.click(screen.getByRole('button', { name: 'Undo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Your message changed' });
    expect(sheet).toHaveTextContent('Undo would remove what you wrote since.');
    await p.user.click(within(sheet).getByRole('button', { name: 'Keep my message' }));
    expect(p.box).toBe('Write a better post. And a title.');
  });

  const two = () => [
    { id: 1, windowId: 1, active: true, url: CHAT_URL, page: chatPage({ text: 'write a post' }) },
    { id: 2, windowId: 1, active: false, url: 'https://claude.ai/chat/2', page: chatPage({ site: 'claude', text: 'two' }) }
  ];
  it('[R] in another chat it changes nothing, and leads back', async () => {
    const p = await result({ tabs: two() });
    await p.c.activate(2);
    await p.user.click(replace());
    const sheet = await screen.findByRole('dialog', { name: 'ChatGPT isn’t open here' });
    expect(p.c.toldPage('PANEL_WRITE')).toEqual([]);
    expect(within(sheet).getByRole('button', { name: 'Copy the text' })).toBeInTheDocument();
    await p.user.click(within(sheet).getByRole('button', { name: 'Go to that chat' }));
    expect(p.c.api.tabs.update).toHaveBeenCalledWith(1, { active: true });
    await p.c.settle();
    await p.user.click(replace());
    await waitFor(() => expect(p.box).toBe('Write a better post.'));
  });

  it.each([
    ['its tab was closed', async (p: Awaited<ReturnType<typeof open>>) => { await p.c.activate(2); await p.c.closeTab(1); }],
    ['its tab shows another conversation', (p: Awaited<ReturnType<typeof open>>) => p.c.navigate(1, { url: 'https://chatgpt.com/c/other' })]
  ])('[R] when %s, there is only Copy', async (_name, happens) => {
    const p = await result({ tabs: two() });
    await happens(p);
    await p.user.click(replace());
    const sheet = await screen.findByRole('dialog', { name: 'ChatGPT isn’t open here' });
    expect(within(sheet).queryByRole('button', { name: 'Go to that chat' })).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Copy the text' })).toHaveClass('cta');
    expect(p.c.toldPage('PANEL_WRITE')).toEqual([]);
  });

  it('[R] Undo after a change of conversation changes nothing', async () => {
    const p = await result({ tabs: two() });
    await p.user.click(replace());
    await screen.findByText('Message replaced', {}, { timeout: 2500 });
    await p.c.activate(2);
    await p.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('dialog', { name: 'ChatGPT isn’t open here' })).toBeInTheDocument();
    expect(p.box).toBe('Write a better post.');
  });

  it('when the site refuses, says so and keeps the text', async () => {
    const p = await result({ answers: { PANEL_WRITE: { ok: false, code: 'REFUSED' } } });
    await p.user.click(replace());
    expect(await screen.findByText("Couldn't change the message. Copy the text instead.")).toBeInTheDocument();
    expect(p.paper()).toHaveTextContent('Write a better post.');
  });

  it('asks for blanks first, with their usual values', async () => {
    const p = await result({}, 'Write to {{client}} about {{topic:launch}}.');
    await p.user.click(replace());
    const sheet = await screen.findByRole('dialog', { name: 'Fill in the blanks' });
    expect(within(sheet).getByLabelText('Topic')).toHaveValue('launch');
    expect(p.c.toldPage('PANEL_WRITE')).toEqual([]);
    await p.user.type(within(sheet).getByLabelText('Client'), 'Acme');
    await p.user.click(within(sheet).getByRole('button', { name: 'Replace message' }));
    await waitFor(() => expect(p.box).toBe('Write to Acme about launch.'));
  });

  it('copies and saves', async () => {
    const p = await result();
    await p.user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('Write a better post.');
    await p.user.click(screen.getByRole('button', { name: 'Save to Library' }));
    expect(p.c.asked('SAVE_PROMPT')).toEqual([{ title: 'Write a post', text: 'Write a better post.', tags: [], forAccount: 'user_a' }]);
    await p.c.store({ promptDb: { ...p.c.data.promptDb, library: [{ id: 'l1', title: 'x', text: 'Write a better post.', owner: 'user_a' }] } });
    expect(screen.getByRole('button', { name: 'Save to Library' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('pressing Save again takes it out of the Library, with Undo', async () => {
    const saved = { id: 'l1', title: 'x', text: 'Write a better post.', owner: 'user_a' };
    const p = await result({ store: store({ promptDb: { history: [], library: [saved, { ...saved, id: 'l2', text: 'another' }], contextBlocks: NOTES } }), answers: { DELETE_LATER: { ok: true, key: 'd1' }, UNDO_DELETE: { ok: true } } });
    await p.user.click(screen.getByRole('button', { name: 'Save to Library' }));
    expect(p.c.asked('DELETE_LATER')).toEqual([{ kind: 'prompt', items: [{ id: 'l1', title: 'x', text: 'Write a better post.' }], forAccount: 'user_a' }]);
    expect(p.c.asked('SAVE_PROMPT')).toEqual([]);
    expect(await screen.findByText('Removed from Library')).toBeInTheDocument();
    await p.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(p.c.asked('UNDO_DELETE')).toEqual([{ key: 'd1', forAccount: 'user_a' }]);
  });

  it('at the limit for prompts, says so', async () => {
    const p = await result({ store: store({ promptDb: { history: [], library: [{ id: 'l1', title: 'a', text: 'a', owner: 'user_a' }], contextBlocks: NOTES }, entitlementSnapshot: { ...signedIn().entitlementSnapshot, tier: 'free', allowedModes: ['quick'], limits: { savedPrompts: 1 } } }) });
    await p.user.click(screen.getByRole('button', { name: 'Save to Library' }));
    expect(screen.getByRole('dialog', { name: 'All 1 prompts are used' })).toBeInTheDocument();
    expect(p.c.asked('SAVE_PROMPT')).toEqual([]);
  });

  describe('quick changes', () => {
    it('sends the text as it is now with its directive, keeps the first message, and shows the new text', async () => {
      const p = await result({ store: store({ selectedOptimizeMode: 'advanced' }) });
      expect(p.page()).toHaveTextContent('Each change uses 5 credits.');
      await p.user.click(screen.getByRole('button', { name: 'Shorter' }));
      await p.c.settle();
      expect(p.c.asked('START_UPGRADE')[1]).toMatchObject({
        text: 'Write a better post.\n\n[Refinement Directive: Make this prompt shorter. Keep every requirement.]', original: 'write a post', change: 'short', mode: 'advanced', blocks: BLOCKS, basic: false
      });
      expect(p.waiting()).toBeNull();
      expect(screen.getByRole('button', { name: 'Shorter' })).toHaveAttribute('aria-busy', 'true');
      await p.finish('Better post.');
      expect(p.paper()).toHaveTextContent('Better post.');
      expect(screen.getByRole('button', { name: 'Shorter' })).toHaveAttribute('aria-pressed', 'true');
      await p.user.click(replace());
      await waitFor(() => expect(p.box).toBe('Better post.'));
    });

    it('pressed again, it goes back to the text before it', async () => {
      const p = await result();
      await p.user.click(screen.getByRole('button', { name: 'Shorter' }));
      await p.finish('Better post.');
      await p.user.click(screen.getByRole('button', { name: 'Shorter' }));
      expect(p.paper()).toHaveTextContent('Write a better post.');
      expect(p.c.asked('START_UPGRADE')).toHaveLength(2);
    });

    it('a failed one keeps the text and says why', async () => {
      const p = await result();
      await p.user.click(screen.getByRole('button', { name: 'Expert role' }));
      await p.end('failed', { code: 'INSUFFICIENT_CREDITS', status: 402, message: 'You are out of credits for this billing period.' });
      expect(p.paper()).toHaveTextContent('Write a better post.');
      expect(screen.getByRole('alert')).toHaveTextContent('You are out of credits for this billing period.');
      expect(replace()).toBeEnabled();
      await p.user.click(replace());
      await waitFor(() => expect(p.box).toBe('Write a better post.'));
    });

    it('left while it runs, its result stays for History', async () => {
      const p = await result();
      await p.user.click(screen.getByRole('button', { name: 'Shorter' }));
      await p.c.settle();
      await p.user.click(screen.getByRole('button', { name: 'Back' }));
      expect(p.c.asked('LEAVE_UPGRADE')).toEqual([{ id: 'u2', forAccount: 'user_a' }]);
      expect(await screen.findByText('Still finishing. This may use 1 credit.')).toBeInTheDocument();
    });

    it('[R] the panel opens again while one runs: the text is there, and then the new one', async () => {
      const p = await result();
      await p.user.click(screen.getByRole('button', { name: 'Shorter' }));
      await p.c.settle();
      p.view.unmount();
      render(<App />);
      await p.c.settle();
      expect(p.paper()).toHaveTextContent('Write a better post.');
      expect(screen.getByRole('button', { name: 'Shorter' })).toHaveAttribute('aria-busy', 'true');
      await p.finish('Better post.');
      expect(p.paper()).toHaveTextContent('Better post.');
      expect(p.paper()).not.toHaveTextContent('Directive');
    });

    it('without AI they are free, and Shorter is not offered', async () => {
      const p = await result({ store: store({ settings: { openrouterEnabled: false } }) });
      expect(p.page()).toHaveTextContent('Changes are free on this device.');
      expect(screen.queryByRole('button', { name: 'Shorter' })).toBeNull();
      await p.user.click(screen.getByRole('button', { name: 'Step by step' }));
      await p.c.settle();
      expect(p.c.asked('START_UPGRADE')[1]).toMatchObject({ basic: true, change: 'steps' });
    });
  });
});
