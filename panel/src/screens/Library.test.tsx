import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from '../test/chrome';

const LIBRARY = [
  { id: 'l1', owner: 'user_a', title: 'Code reviewer', text: 'Review the code below.', tags: ['work'] },
  { id: 'l2', owner: 'user_a', title: 'Client newsletter', text: 'Write to {{client}} about {{topic:launch}}.', tags: [] }
];
const db = (library: object[]) => ({ promptDb: { history: [], library, contextBlocks: [], historyLimit: 50 } });

async function open({ library = LIBRARY, store = signedIn(db(library)), ...options }: Parameters<typeof fakeChrome>[0] & { library?: object[] } = {}) {
  let box = '';
  const c = fakeChrome({
    store, page: chatPage({ text: box }), ...options,
    answers: {
      PANEL_READ: () => ({ ok: true, text: box, blocks: [], url: CHAT_URL }),
      PANEL_WRITE: ({ text }: any) => { const previous = box; box = text; return { ok: true, previous, written: text }; },
      DELETE_LATER: { ok: true, key: 'd1' }, ...options.answers
    }
  });
  render(<App />);
  await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Library' }));
  return { c, user, pane: screen.getByRole('tabpanel'), get box() { return box; }, card: (name: string) => within(screen.getByRole('article', { name })) };
}

describe('Library', () => {
  it('sorts the prompts, and has no sort for a single one', async () => {
    const { user } = await open();
    const titles = () => screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'));
    expect(titles()).toEqual(['Code reviewer', 'Client newsletter']);
    await user.click(screen.getByRole('button', { name: 'Sort' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Sort' })).getByRole('radio', { name: 'Name, A to Z' }));
    expect(titles()).toEqual(['Client newsletter', 'Code reviewer']);
  });

  it('has nothing to sort in a list of one', async () => {
    await open({ library: LIBRARY.slice(0, 1) });
    expect(screen.queryByRole('button', { name: /^Sort/ })).toBeNull();
  });

  it('inserts, says so, turns back, and can undo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true }); // "Inserted" stays for a moment only, and a busy computer is slow
    const p = await open();
    await p.user.click(p.card('Code reviewer').getByRole('button', { name: 'Insert' }));
    await p.c.settle();
    expect(p.box).toBe('Review the code below.');
    expect(p.card('Code reviewer').getByRole('button', { name: 'Inserted' })).toBeInTheDocument();
    expect(p.card('Client newsletter').getByRole('button', { name: 'Insert' })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(450)); // the button is read first
    await p.user.click(screen.getByRole('button', { name: 'Undo' }));
    await p.c.settle();
    expect(p.box).toBe('');
    await act(() => vi.advanceTimersByTimeAsync(1600));
    expect(p.card('Code reviewer').getByRole('button', { name: 'Insert' })).toBeInTheDocument();
  });

  it('asks for the blanks, with their usual values', async () => {
    const p = await open();
    await p.user.click(p.card('Client newsletter').getByRole('button', { name: 'Insert' }));
    const sheet = screen.getByRole('dialog', { name: 'Fill in the blanks' });
    expect(within(sheet).getByLabelText('Topic')).toHaveValue('launch');
    await p.user.type(within(sheet).getByLabelText('Client'), 'Acme');
    await p.user.click(within(sheet).getByRole('button', { name: 'Insert in ChatGPT' }));
    await waitFor(() => expect(p.box).toBe('Write to Acme about launch.'));
  });

  it('with no chat open, copies but does not insert', async () => {
    const p = await open({ page: null });
    expect(p.pane).toHaveTextContent('Open a supported chat to insert a prompt. You can still copy it.');
    expect(p.card('Code reviewer').getByRole('button', { name: 'Insert' })).toBeDisabled();
    await p.user.click(p.card('Code reviewer').getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('Review the code below.');
    expect(p.card('Code reviewer').getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('opens a prompt', async () => {
    const p = await open();
    await p.user.click(p.card('Code reviewer').getByRole('button', { name: 'Code reviewer' }));
    const page = screen.getByRole('region', { name: 'Prompt' });
    expect(page).toHaveTextContent('Review the code below.');
    await p.user.click(within(page).getByRole('button', { name: 'Insert in ChatGPT' }));
    await waitFor(() => expect(p.box).toBe('Review the code below.'));
  });

  it('finds words in titles, texts and tags', async () => {
    const p = await open();
    const find = screen.getByRole('searchbox', { name: 'Search prompts' });
    for (const [word, title] of [['REVIEWER', 'Code reviewer'], ['topic', 'Client newsletter'], ['work', 'Code reviewer']]) {
      await p.user.clear(find);
      await p.user.type(find, word);
      expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual([title]);
    }
    await p.user.type(find, 'zzz');
    expect(p.pane).toHaveTextContent('No saved prompt has “workzzz”.');
  });

  it('deletes from the menu, with Undo', async () => {
    const p = await open();
    await p.user.click(screen.getByRole('button', { name: 'More for Code reviewer' }));
    await p.user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(p.c.asked('DELETE_LATER')).toEqual([]);
    const sheet = await screen.findByRole('dialog', { name: 'Delete this prompt?' });
    expect(sheet).toHaveTextContent('“Code reviewer” leaves your Library.');
    await p.user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(p.c.asked('DELETE_LATER')).toHaveLength(1));
    expect(p.c.asked('DELETE_LATER')).toEqual([{ kind: 'prompt', items: [{ id: 'l1', title: 'Code reviewer', text: 'Review the code below.' }], forAccount: 'user_a' }]);
    expect(await screen.findByText('Prompt deleted')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('saves a new prompt', async () => {
    const p = await open({ library: [] });
    expect(p.pane).toHaveTextContent('Keep prompts you reuse');
    await p.user.click(within(p.pane).getAllByRole('button', { name: 'New prompt' })[0]);
    const sheet = screen.getByRole('dialog', { name: 'New prompt' });
    await p.user.type(within(sheet).getByLabelText('Title'), 'Meeting summary');
    await p.user.type(within(sheet).getByLabelText('Prompt'), 'Sum up the notes.');
    await p.user.click(within(sheet).getByRole('button', { name: 'Save prompt' }));
    expect(p.c.asked('SAVE_PROMPT')).toEqual([{ title: 'Meeting summary', text: 'Sum up the notes.', tags: [], forAccount: 'user_a' }]);
  });

  it("at the plan's limit, says so before the form opens", async () => {
    const snap = signedIn().entitlementSnapshot;
    const p = await open({ store: signedIn({ ...db(LIBRARY), entitlementSnapshot: { ...snap, tier: 'free', limits: { savedPrompts: 2 } } }) });
    await p.user.click(screen.getByRole('button', { name: 'New prompt' }));
    expect(screen.getByRole('dialog', { name: 'All 2 prompts are used' })).toHaveTextContent('The Free plan keeps 2 prompts.');
    expect(screen.queryByLabelText('Title')).toBeNull();
  });
});
