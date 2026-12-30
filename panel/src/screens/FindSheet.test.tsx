import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { chatPage, fakeChrome, signedIn } from '../test/chrome';
import { noteWorker } from '../test/notes';

const note = (n: number, title: string, content: string, more: object = {}) => ({ id: `n${n}`, title, content, projectId: 'p1', active: false, kind: null, ...more });
const EIGHT = [
  note(1, 'Refunds', 'A deposit is paid back within 5 days.'), note(2, 'Booking', 'A deposit of 10 euros a person.'), note(3, 'Voice', 'Say how the deposit works, warmly.', { active: true }),
  ...[4, 5, 6, 7, 8].map((n) => note(n, `Filler ${n}`, 'Nothing in common.'))
];
const THEIRS = note(20, 'Deposit of another client', 'deposit deposit', { projectId: 'p2' });
const RULES = note(21, 'Rules', '- Always mention the deposit', { kind: 'rules' });
const NAME = 'Find notes for this message';

async function open({ blocks = [...EIGHT, THEIRS, RULES], text = 'Explain the deposit', page = chatPage({ text }) as any, store = {} }: Record<string, any> = {}) {
  const worker = noteWorker();
  const c = fakeChrome({ store: signedIn({ promptDb: { history: [], library: [], contextBlocks: blocks, historyLimit: 50 }, ...store }), page, answers: worker.answers });
  worker.on(c); render(<App />); await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Context' }));
  const find = async () => { await user.click(screen.getByRole('button', { name: NAME })); return screen.getByRole('dialog', { name: 'Notes for this message' }); };
  return { c, user, find, on: () => c.data.promptDb.contextBlocks.filter((b: any) => b.active).map((b: any) => b.id) };
}

describe('Find notes', () => {
  it('shows only this project’s notes, unticked, with the shared words marked', async () => {
    const { find } = await open(); const sheet = await find();
    expect(sheet).not.toHaveTextContent('another client'); expect(sheet).not.toHaveTextContent('Always mention');
    const rows = within(sheet).getAllByRole('checkbox'); expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent)).toEqual([expect.stringContaining('Already on.')]);
    expect(sheet.querySelector('mark')).toHaveTextContent('deposit');
    expect(within(sheet).getByRole('button', { name: 'Choose notes' })).toBeDisabled();
  });

  it('turns on what was ticked, and Undo turns just that off', async () => {
    const { c, user, find, on } = await open(); const sheet = await find();
    await user.click(within(sheet).getByRole('checkbox', { name: /Refunds/ })); await user.click(within(sheet).getByRole('checkbox', { name: /Booking/ }));
    await user.click(within(sheet).getByRole('checkbox', { name: /Voice/ })); // is on already: stays
    await user.click(within(sheet).getByRole('button', { name: 'Turn on 2 notes' }));
    await waitFor(() => expect(on().sort()).toEqual(['n1', 'n2', 'n3']));
    expect(c.asked('TRACK_EVENT')).toEqual([{ eventName: 'notes_found', properties: { site: 'chatgpt', shown: 3, turned_on: 2 } }]);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(on()).toEqual(['n3']));
  });

  it('says so when nothing matches', async () => {
    const { user, find } = await open({ text: 'Xylophone' }); const sheet = await find();
    expect(sheet).toHaveTextContent(/^.*No note in PromptPro shares a word with your message\./);
    await user.click(within(sheet).getByRole('button', { name: 'Done' })); expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is there from eight notes on, with a chat, and needs a message', async () => {
    const { user } = await open({ blocks: [...EIGHT.slice(1), RULES, THEIRS] }); expect(screen.queryByRole('button', { name: NAME })).toBeNull(); void user;
  });
  it('is off without a message', async () => { await open({ text: ' ' }); expect(screen.getByRole('button', { name: NAME })).toBeDisabled(); });
  it('is not there without a chat', async () => { await open({ page: null }); expect(screen.queryByRole('button', { name: NAME })).toBeNull(); });

  it('closes when the project changes', async () => {
    const { c, find } = await open(); await find(); await c.store({ currentProjectId: 'p2' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sends no event when analytics are off, and says when a note could not be turned on', async () => {
    const { c, user, find } = await open({ store: { pp_analytics_opt_out: true } }); c.answers.CONTEXT_SET_ACTIVE = { ok: false, code: 'X' };
    const sheet = await find(); await user.click(within(sheet).getByRole('checkbox', { name: /Refunds/ })); await user.click(within(sheet).getByRole('button', { name: 'Turn on 1 note' }));
    expect(await screen.findByText("Couldn't turn on every note. Try again.")).toBeInTheDocument(); expect(c.asked('TRACK_EVENT')).toEqual([]);
  });

  it('says how many paragraphs of a long note an upgrade reads', async () => {
    const long = note(30, 'Handbook', `${'Terrace '.repeat(300)}\n\n${'Garden '.repeat(300)}\n\ndeposit ${'word '.repeat(300)}`, { active: true });
    const { user } = await open({ blocks: [long] });
    expect(screen.getByRole('tabpanel')).toHaveTextContent('1 note is too long for an upgrade, so it uses the paragraphs that fit your message.');
    await user.click(screen.getByRole('button', { name: 'See what gets added' }));
    expect(screen.getByRole('region', { name: 'What an upgrade reads' })).toHaveTextContent('2 of 3 paragraphs');
  });
});
