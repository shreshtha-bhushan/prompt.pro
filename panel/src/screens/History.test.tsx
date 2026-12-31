import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from '../test/chrome';
import { finger, size } from '@ui/test/gesture';

const now = new Date();
const daysAgo = (n: number, hour = 12) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, n ? hour : 0, 1).getTime();
const item = (id: string, timestamp: number, more: object = {}) => ({ id, owner: 'user_a', site: 'chatgpt', strategy: 'enhance', timestamp, originalText: `ask ${id}`, text: `Better ${id}`, scoreBefore: 40, score: 90, ...more });
const HISTORY = [item('one', daysAgo(0)), item('two', daysAgo(1), { site: 'claude' }), item('three', daysAgo(5)), item('four', daysAgo(20)), item('five', daysAgo(400))];
const db = (history: object[]) => ({ promptDb: { history, library: [], contextBlocks: [], historyLimit: 50 } });

async function open({ history = HISTORY, store = signedIn(db(history)), text = '', ...options }: Parameters<typeof fakeChrome>[0] & { history?: object[]; text?: string } = {}) {
  let box = text;
  const c = fakeChrome({
    store, page: chatPage({ text }), ...options,
    answers: {
      PANEL_READ: () => ({ ok: true, text: box, blocks: [], url: CHAT_URL }),
      PANEL_WRITE: ({ text: to, expected }: any) => {
        if (expected !== box) return { ok: false, code: 'CHANGED', now: box };
        const previous = box;
        box = to;
        return { ok: true, previous, written: to };
      },
      DELETE_LATER: { ok: true, key: 'd1' },
      ...options.answers
    }
  });
  const view = render(<App />);
  await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'History' }));
  return { c, user, view, pane: screen.getByRole('tabpanel'), get box() { return box; }, row: (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) }) };
}
const swipe = (row: HTMLElement) => row.closest<HTMLElement>('.swipe')!;
const answer = async (user: ReturnType<typeof userEvent.setup>, says: string) => user.click(within(await screen.findByRole('dialog', { name: 'Delete this upgrade?' })).getByRole('button', { name: says }));

describe('History', () => {
  it('groups by day', async () => {
    const { pane } = await open();
    const heads = within(pane).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(heads.slice(0, 4)).toEqual(['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days']);
    expect(heads[4]).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    expect(screen.getByRole('button', { name: /^Ask one/ })).toHaveTextContent('ChatGPT');
  });

  const names = (pane: HTMLElement) => within(pane).queryAllByRole('button', { name: /^Ask/ }).map((b) => b.querySelector('b')!.textContent!.slice(4));
  const drawer = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: /^Sort and filter/ }));
    return within(screen.getByRole('dialog', { name: 'Sort and filter' }));
  };
  const pick = async (user: ReturnType<typeof userEvent.setup>, group: string, choice: string) => {
    const box = await drawer(user);
    await user.click(within(box.getByRole('radiogroup', { name: group })).getByRole('radio', { name: choice }));
    await user.click(box.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };

  it('sorts, and names the group after a sort that is not by day', async () => {
    const { user, pane } = await open({ history: [item('one', daysAgo(0)), item('two', daysAgo(1), { scoreBefore: 10, score: 80 }), item('three', daysAgo(5), { scoreBefore: 80, score: 99 })] });
    expect(names(pane)).toEqual(['one', 'two', 'three']);
    await pick(user, 'Sort', 'Oldest');
    expect(names(pane)).toEqual(['three', 'two', 'one']);
    await pick(user, 'Sort', 'Biggest improvement');
    expect(names(pane)).toEqual(['two', 'one', 'three']);
    expect(within(pane).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Biggest improvement']);
    await pick(user, 'Sort', 'Highest score');
    expect(names(pane)).toEqual(['three', 'one', 'two']);
  });

  it('filters by site and by date, and clears both', async () => {
    const { user, pane } = await open();
    const box = await drawer(user);
    const sites = within(box.getByRole('radiogroup', { name: 'Site' }));
    expect(sites.getAllByRole('radio').map((i) => i.textContent)).toEqual(['Every site', 'ChatGPT', 'Claude']); // only sites that are in the list
    await user.click(sites.getByRole('radio', { name: 'ChatGPT' }));
    expect(sites.getByRole('radio', { name: 'ChatGPT' })).toBeChecked();
    // Both, one after the other, in the same drawer
    await user.click(within(box.getByRole('radiogroup', { name: 'Date' })).getByRole('radio', { name: 'Last 30 days' }));
    expect(names(pane)).toEqual(['one', 'three', 'four']);
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Sort and filter, 2 filters on' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove the filter Last 30 days' }));
    expect(names(pane)).toEqual(['one', 'three', 'four', 'five']);
    await pick(user, 'Date', 'Last 7 days');
    expect(names(pane)).toEqual(['one', 'three']);
    await pick(user, 'Site', 'Claude');
    await pick(user, 'Date', 'Today');
    expect(pane).toHaveTextContent('Try other words, or clear the filters.');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(names(pane)).toHaveLength(5);
  });

  it('has no site or strategy filter where there is nothing to choose', async () => {
    const { user } = await open({ history: [item('one', daysAgo(0)), item('two', daysAgo(1))] });
    expect((await drawer(user)).getAllByRole('radiogroup').map((g) => g.getAttribute('aria-label'))).toEqual(['Sort', 'Date']);
  });

  it('finds words in the message, the text and the site', async () => {
    const { user, pane } = await open();
    const find = screen.getByRole('searchbox', { name: 'Search history' });
    await user.type(find, 'claude');
    expect(within(pane).getAllByRole('button', { name: /^Ask/ })).toHaveLength(1);
    await user.clear(find);
    await user.type(find, 'BETTER four');
    expect(screen.getByRole('button', { name: /^Ask four/ })).toBeInTheDocument();
    await user.clear(find);
    await user.type(find, 'zebra');
    expect(pane).toHaveTextContent('Nothing in your history has “zebra”.');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(find).toHaveValue('');
    expect(find).toHaveFocus();
  });

  it('says what belongs here when there is nothing', async () => {
    const { pane } = await open({ history: [] });
    expect(pane).toHaveTextContent('No upgrades yet');
    expect(within(pane).queryByRole('searchbox')).toBeNull();
    expect(within(pane).queryByRole('button', { name: 'History options' })).toBeNull();
  });

  it('opens an upgrade, puts it in the chat and offers Undo', async () => {
    const p = await open();
    await p.user.click(p.row('Ask one'));
    const page = screen.getByRole('region', { name: 'Upgrade' });
    expect(page).toHaveTextContent('ChatGPT · Enhance');
    expect(within(page).queryByRole('button', { name: 'Shorter' })).toBeNull();
    await p.user.click(within(page).getByRole('button', { name: 'Insert in ChatGPT' }));
    await waitFor(() => expect(p.box).toBe('Better one'));
    expect(p.c.toldPage('PANEL_WRITE')[0]).toMatchObject({ expected: '', url: CHAT_URL });
    expect(within(page).getByRole('button', { name: 'Inserted' })).toBeInTheDocument();
    await p.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(p.box).toBe(''));
    await waitFor(() => expect(within(page).getByRole('button', { name: 'Insert in ChatGPT' })).toBeInTheDocument(), { timeout: 2500 });
  });

  it('asks before it takes the place of a message in the chat', async () => {
    const p = await open({ text: 'hello' });
    await p.user.click(p.row('Ask one'));
    await p.user.click(screen.getByRole('button', { name: 'Insert in ChatGPT' }));
    const sheet = await screen.findByRole('dialog', { name: 'Your chat has a message' });
    expect(p.box).toBe('hello');
    await p.user.click(within(sheet).getByRole('button', { name: 'Keep my message' }));
    expect(p.box).toBe('hello');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2500 });
    await p.user.click(screen.getByRole('button', { name: 'Insert in ChatGPT' }));
    await p.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace anyway' }));
    await waitFor(() => expect(p.box).toBe('Better one'));
    await p.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(p.box).toBe('hello'));
  });

  it('opens old ones that have no original message or score', async () => {
    const p = await open({ history: [{ id: 'old', text: 'an old text', timestamp: daysAgo(3) }] });
    await p.user.click(p.row('An old text'));
    const page = screen.getByRole('region', { name: 'Upgrade' });
    expect(page).toHaveTextContent('an old text');
    expect(page).not.toHaveTextContent('prompt score');
    expect(within(page).queryByRole('radio')).toBeNull();
  });

  it('with no chat open, Copy works and Insert is off', async () => {
    const p = await open({ page: null });
    expect(swipe(p.row('Ask one'))).not.toHaveAttribute('data-l');
    await p.user.click(p.row('Ask one'));
    expect(screen.getByRole('button', { name: 'Open a chat to insert' })).toBeDisabled();
    await p.user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('Better one');
  });

  describe('deleting', () => {
    const removed = [{ kind: 'upgrade', items: [{ id: 'one', title: 'Ask one', text: 'Better one' }], forAccount: 'user_a' }];

    it('from the page: goes back, tells the worker at once, and offers Undo', async () => {
      const p = await open();
      await p.user.click(p.row('Ask one'));
      await p.user.click(screen.getByRole('button', { name: 'More' }));
      await p.user.click(screen.getByRole('menuitem', { name: 'Delete from history' }));
      expect(p.c.asked('DELETE_LATER')).toEqual([]); // it asks first
      await answer(p.user, 'Delete');
      await waitFor(() => expect(p.c.asked('DELETE_LATER')).toHaveLength(1));
      expect(p.c.asked('DELETE_LATER')).toEqual(removed);
      expect(await screen.findByText('Deleted from history')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Upgrade' })).toBeNull());
      await p.user.click(screen.getByRole('button', { name: 'Undo' }));
      expect(p.c.asked('UNDO_DELETE')).toEqual([{ key: 'd1', forAccount: 'user_a' }]);
    });

    it('by swiping left, by the Delete key and from the menu', async () => {
      const p = await open();
      const row = swipe(p.row('Ask one'));
      size(row, 300, 56);
      await act(async () => { finger(row).down(280).move(60).up(); });
      expect(p.c.asked('DELETE_LATER')).toEqual([]);
      await answer(p.user, 'Delete');
      await waitFor(() => expect(p.c.asked('DELETE_LATER')).toEqual(removed));
      p.row('Ask two').focus();
      await p.user.keyboard('{Delete}');
      await answer(p.user, 'Delete');
      await waitFor(() => expect(p.c.asked('DELETE_LATER')).toHaveLength(2));
      fireEvent.contextMenu(p.row('Ask three'), { button: 2, clientX: 40, clientY: 40 });
      await p.user.click(screen.getByRole('menuitem', { name: 'Delete' }));
      await answer(p.user, 'Delete');
      await waitFor(() => expect(p.c.asked('DELETE_LATER')).toHaveLength(3));
    });

    it('Keep leaves it where it is, and the row closes again', async () => {
      const p = await open();
      const row = swipe(p.row('Ask one'));
      size(row, 300, 56);
      await act(async () => { finger(row).down(280).move(60).up(); });
      await answer(p.user, 'Keep');
      await waitFor(() => expect(row).not.toHaveClass('out'));
      p.row('Ask one').focus();
      await p.user.keyboard('{Delete}');
      await answer(p.user, 'Keep');
      await waitFor(() => expect(p.row('Ask one')).toHaveFocus());
      expect(p.c.asked('DELETE_LATER')).toEqual([]);
    });

    it('[R] the panel closes within the 6 seconds: nothing is sent then, and it stays hidden', async () => {
      const p = await open();
      p.row('Ask one').focus();
      await p.user.keyboard('{Delete}');
      await answer(p.user, 'Delete');
      await waitFor(() => expect(p.c.asked('DELETE_LATER')).toHaveLength(1));
      // The worker has taken it out of the list and waits
      await p.c.store({ ...db(HISTORY.slice(1)), pendingDeletes: [{ key: 'd1', owner: 'user_a', kind: 'upgrade', state: 'waiting', dueAt: Date.now() + 7000, items: [], removed: [] }] });
      const sent = p.c.sent.length;
      fireEvent(window, new Event('pagehide'));
      p.view.unmount();
      expect(p.c.sent.length).toBe(sent);
      render(<App />);
      await p.c.settle();
      await p.user.click(screen.getByRole('tab', { name: 'History' }));
      expect(screen.queryByRole('button', { name: /^Ask one/ })).toBeNull();
    });

    it('refused by the account: it is back, and says so once', async () => {
      const p = await open();
      const refused = { key: 'd1', owner: 'user_a', kind: 'upgrade', state: 'refused', dueAt: 1, items: [], removed: [] };
      await p.c.store({ pendingDeletes: [refused] });
      expect(await screen.findByText("Couldn't delete. Check your connection and try again.")).toBeInTheDocument();
      expect(p.c.asked('UNDO_DELETE')).toEqual([{ key: 'd1', forAccount: 'user_a' }]); // the message about it can go
      await p.c.store({ pendingDeletes: [{ ...refused, dueAt: 2 }] });
      expect(p.c.asked('UNDO_DELETE')).toHaveLength(1);
    });
  });

  it('swiping right puts it in the chat', async () => {
    const p = await open();
    const row = swipe(p.row('Ask one'));
    size(row, 300, 56);
    await act(async () => { finger(row).down(20).move(260).up(); });
    await waitFor(() => expect(p.box).toBe('Better one'));
    expect(await screen.findByText('Inserted in ChatGPT')).toBeInTheDocument();
  });

  describe('clearing', () => {
    it.each([
      [signedIn(db(HISTORY)), 'This deletes 5 upgrades from this device and your account.', 'user_a'],
      [{ skipLogin: true, ...db(HISTORY.slice(0, 1).map((h) => ({ ...h, owner: null }))) }, 'This deletes 1 upgrade from this device.', null]
    ])('names how many and where', async (store, words, forAccount) => {
      const p = await open({ store });
      await p.user.click(screen.getByRole('button', { name: 'History options' }));
      await p.user.click(screen.getByRole('menuitem', { name: 'Clear history' }));
      const sheet = screen.getByRole('dialog', { name: 'Clear all history?' });
      expect(sheet).toHaveTextContent(words);
      await p.user.click(within(sheet).getByRole('button', { name: 'Clear history' }));
      expect(p.c.asked('CLEAR_ALL_HISTORY')).toEqual([{ forAccount }]);
      expect(await screen.findByText('History cleared')).toBeInTheDocument();
    });

    it('when it did not work, nothing is said to be gone', async () => {
      const p = await open({ answers: { CLEAR_ALL_HISTORY: { ok: false, code: 'OFFLINE' } } });
      await p.user.click(screen.getByRole('button', { name: 'History options' }));
      await p.user.click(screen.getByRole('menuitem', { name: 'Clear history' }));
      await p.user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear history' }));
      expect(await screen.findByText("Couldn't clear your history. Check your connection and try again.")).toBeInTheDocument();
      expect(screen.queryByText('History cleared')).toBeNull();
    });
  });

  it('at 50 upgrades, leads to the older ones in the dashboard', async () => {
    const many = Array.from({ length: 50 }, (_, i) => item(`n${i}`, daysAgo(0)));
    const p = await open({ history: many });
    await p.user.click(screen.getByRole('button', { name: 'See older upgrades' }));
    expect(p.c.asked('OPEN_HISTORY')).toHaveLength(1);
    await p.c.store(db(many.slice(1)));
    expect(screen.queryByRole('button', { name: 'See older upgrades' })).toBeNull();
  });

  it('signed out, there are no older ones', async () => {
    await open({ store: { skipLogin: true, ...db(Array.from({ length: 50 }, (_, i) => item(`n${i}`, daysAgo(0), { owner: null }))) } });
    expect(screen.queryByRole('button', { name: 'See older upgrades' })).toBeNull();
  });

  it('syncs from the menu, and only with an account', async () => {
    const p = await open();
    const before = p.c.asked('SYNC_ACCOUNT').length;
    await p.user.click(screen.getByRole('button', { name: 'History options' }));
    await p.user.click(screen.getByRole('menuitem', { name: 'Sync now' }));
    expect(p.c.asked('SYNC_ACCOUNT')).toHaveLength(before + 1);
    expect(await screen.findByText('Up to date')).toBeInTheDocument();
    p.view.unmount();
    const guest = await open({ store: { skipLogin: true, ...db([item('one', daysAgo(0), { owner: null })]) } });
    await guest.user.click(screen.getByRole('button', { name: 'History options' }));
    expect(screen.queryByRole('menuitem', { name: 'Sync now' })).toBeNull();
    expect(vi.isMockFunction(guest.c.api.tabs.update)).toBe(true);
  });
});
