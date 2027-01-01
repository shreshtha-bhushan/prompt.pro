import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go } from '@/components/workspace/test/next-navigation';
import type { Library } from '@/lib/dashboard/library';
import { readSwitches, setSwitch } from '@/lib/dashboard/note-switches';
import type { Note } from '@/lib/library-notes';
import type { SidebarData } from '@/lib/sidebar-data';
import { formatRules, parseRules } from '@/lib/shared';
import { LibraryClient } from '../library-client';

const server = vi.hoisted(() => ({ readLibrary: vi.fn(), addItem: vi.fn(), changeItem: vi.fn(), deleteItem: vi.fn(), changeRules: vi.fn() }));
vi.mock('@/lib/dashboard/library', async (real) => ({ ...(await real<object>()), ...server }));

type Edit = (list: string[]) => string[] | null;
let turn = 0;
let stored: Note | null = null; // the rules on the server
const id = (n: number | string) => `r${turn}-${n}`;
const note = (n: number, project: string | null, more: Partial<Note> = {}): Note => ({ id: id(n), type: 'context', title: `Note ${n}`, content: `fact ${n}`, project_id: project, created_at: `2026-11-${String(n).padStart(2, '0')}T10:00:00Z`, ...more });
const rules = (...list: string[]): Note => note(20, 'A', { id: id('rules'), title: 'Rules', kind: 'rules', content: formatRules(list) });
const lib = (...items: Note[]): Library => ({ items, projects: [{ id: 'A', name: 'Acme' }, { id: 'B', name: 'Bistro' }] });
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const draw = async (work: () => void) => { await act(async () => { work(); }); await later(); };
let leave: () => void;
async function open(first: Library, address = '/dashboard/library?project=A&id=rules', { plan = 'plus' } = {}) {
  stored = first.items.find((i) => i.kind === 'rules') ?? null;
  go(address);
  const numbers = Promise.resolve({ name: 'Asha', planTier: plan, isAdmin: false } as SidebarData);
  await draw(() => { leave = render(<Shell userId="u1" sidebar={numbers}><LibraryClient first={Promise.resolve(first)} /></Shell>).unmount; });
}
const list = () => within(screen.getByRole('region', { name: 'Notes' }));
const pane = () => within(screen.getByRole('region', { name: 'Rules' }));
const shown = () => pane().queryAllByRole('button', { name: /^Edit rule: / }).map((b) => b.querySelector('b')!.textContent);
const press = async (name: string | RegExp, where = pane()) => { fireEvent.click(where.getByRole('button', { name })); await later(); };
const field = (name = 'New rule') => pane().getByRole('textbox', { name });
const type = (value: string, name?: string) => fireEvent.change(field(name), { target: { value } });
const enter = async (name?: string) => { fireEvent.submit(field(name).closest('form')!); await later(); };
/** The answer to the question before something is deleted */
const answer = async (name: string) => { await press(name, within(screen.getByRole('dialog'))); await later(300); };
const count = () => screen.getByRole('heading', { level: 1 }).parentElement!;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00') });
  turn++;
  sessionStorage.clear(); localStorage.clear();
  for (const f of Object.values(server)) f.mockReset();
  server.readLibrary.mockResolvedValue(null);
  server.changeRules.mockImplementation(async (_db: unknown, _user: string, project: string, edit: Edit, newId: string) => {
    const next = edit(parseRules(stored?.content ?? ''));
    if (next) stored = next.length ? { ...(stored ?? note(21, project, { id: newId, title: 'Rules', kind: 'rules' })), content: formatRules(next) } : null;
    return { state: 'saved', row: stored };
  });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
});
afterEach(async () => { await later(10_000); });

it('stand first in a project’s list, with their number and a switch', async () => {
  await open(lib(note(1, 'A'), note(2, 'A'), rules('No emojis', 'Never say “cheap”', 'Use short sentences')), '/dashboard/library?project=A');
  const rows = list().getAllByRole('link');
  expect(rows.map((r) => r.querySelector('b')!.textContent)).toEqual(['Rules', 'Note 1', 'Note 2']);
  expect(rows[0]).toHaveTextContent('3 rules on. No emojis');
  fireEvent.click(list().getByRole('switch', { name: 'Use Note 1' }));
  expect(count()).toHaveTextContent('1 of 2 notes on, 3 rules on');
  fireEvent.click(list().getByRole('switch', { name: 'Use Rules' }));
  expect(count()).toHaveTextContent('1 of 2 notes on, 3 rules off');
  expect(readSwitches('u1')[id('rules')]).toBe(false);
});

it('General has none', async () => {
  await open(lib(note(1, null), rules('No emojis')), '/dashboard/library?project=general');
  expect(list().getAllByRole('link')).toHaveLength(1);
});

it('without rules the row says what they are, and an empty project offers both', async () => {
  await open(lib(note(1, 'A')), '/dashboard/library?project=A');
  expect(list().getAllByRole('link')[0]).toHaveTextContent('What every reply must follow');
  expect(list().getAllByRole('switch')).toHaveLength(1);
  leave();
  await open(lib(), '/dashboard/library?project=A');
  const main = within(screen.getByRole('main'));
  expect(main.getAllByRole('button', { name: 'New note' }).length).toBeGreaterThan(0);
  await press('Write rules', main);
  expect(field()).toBeInTheDocument();
  expect(pane().getByText(/No rules yet/)).toBeInTheDocument();
});

it('shows how each one is checked, and says what a new one would be looked at for', async () => {
  await open(lib(rules('No emojis', 'Sound friendly')));
  expect(pane().getByRole('button', { name: 'Edit rule: No emojis' })).toHaveTextContent('Looks for emojis');
  expect(pane().getByRole('button', { name: 'Edit rule: Sound friendly' })).toHaveTextContent('You check this one');
  expect(pane().getByText('Put exact words in quotes, and we can look for them.')).toBeInTheDocument();
  type('Never say “cheap”');
  expect(pane().getByText('Looks for “cheap”')).toBeInTheDocument();
});

it('the row’s own address opens them too', async () => {
  await open(lib(rules('No emojis')), '/dashboard/library?project=A');
  leave();
  await open(lib(note(1, 'A'), stored!), `/dashboard/library?project=A&id=${id('rules')}`);
  expect(shown()).toEqual(['No emojis']);
});

it('adds one after the other from the keyboard', async () => {
  await open(lib(rules('One')));
  field().focus();
  type('  - Two  ');
  await enter();
  expect(shown()).toEqual(['One', 'Two']);
  expect(field()).toHaveValue('');
  expect(field()).toHaveFocus();
  type('Two');
  await enter();
  expect(pane().getByRole('alert')).toHaveTextContent('This rule is in the list already.');
  expect(server.changeRules).toHaveBeenCalledTimes(1);
});

it('what was typed while it saved stays', async () => {
  await open(lib(rules('One')));
  let go!: () => void;
  const real = server.changeRules.getMockImplementation()!;
  server.changeRules.mockImplementationOnce(async (...all: unknown[]) => { await new Promise<void>((r) => { go = r; }); return real(...all); });
  type('Two');
  await enter();
  type('Two and more');
  await act(async () => { go(); });
  await later();
  expect(shown()).toEqual(['One', 'Two']);
  expect(field()).toHaveValue('Two and more');
});

it('changes one in its place', async () => {
  await open(lib(rules('One', 'Two', 'Three')));
  await press('Edit rule: Two');
  expect(field('Rule')).toHaveFocus();
  type('Second', 'Rule');
  await enter('Rule');
  expect(shown()).toEqual(['One', 'Second', 'Three']);
  expect(pane().getByRole('button', { name: 'Edit rule: Second' })).toHaveFocus();
});

it('another rule waits until the changed one is saved or given up', async () => {
  await open(lib(rules('One', 'Two')));
  await press('Edit rule: One');
  type('One and more', 'Rule');
  await press('Edit rule: Two');
  expect(field('Rule')).toHaveValue('One and more');
  expect(field('Rule')).toHaveFocus();
  expect(pane().getByRole('alert')).toHaveTextContent('Save or cancel this rule first.');
  await press('Cancel');
  await press('Edit rule: Two');
  expect(field('Rule')).toHaveValue('Two');
  await press('Edit rule: One'); // nothing was changed
  expect(field('Rule')).toHaveValue('One');
});

it('what was typed into a changed rule while it saved stays, and belongs to that rule', async () => {
  await open(lib(rules('One', 'Two')));
  let go!: () => void;
  const real = server.changeRules.getMockImplementation()!;
  server.changeRules.mockImplementationOnce(async (...all: unknown[]) => { await new Promise<void>((r) => { go = r; }); return real(...all); });
  await press('Edit rule: Two');
  type('Second', 'Rule');
  await enter('Rule');
  type('Second and more', 'Rule');
  await act(async () => { go(); });
  await later();
  expect(field('Rule')).toHaveValue('Second and more');
  await later(2000);
  await enter('Rule');
  expect(shown()).toEqual(['One', 'Second and more']);
});

it('Escape gives up, and the old words are back', async () => {
  await open(lib(rules('One')));
  await press('Edit rule: One');
  type('Other', 'Rule');
  fireEvent.keyDown(field('Rule'), { key: 'Escape' });
  await later();
  expect(shown()).toEqual(['One']);
  expect(server.changeRules).not.toHaveBeenCalled();
});

it('a rule that moved on another device is still the one that changes', async () => {
  await open(lib(rules('One', 'Two')));
  await press('Edit rule: Two');
  stored = { ...stored!, content: formatRules(['New', 'One', 'Two']) };
  type('Second', 'Rule');
  await enter('Rule');
  expect(shown()).toEqual(['New', 'One', 'Second']);
});

it('deletes one, and Undo puts it back at its place', async () => {
  await open(lib(rules('One', 'Two', 'Three')));
  await press('Edit rule: Two');
  await press('Delete');
  expect(screen.getByRole('dialog', { name: 'Delete this rule?' })).toHaveTextContent('“Two” no longer counts in Acme.');
  await answer('Keep');
  expect(shown()).toEqual(['One', 'Three']);
  expect(pane().getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  await press('Delete');
  await answer('Delete');
  expect(shown()).toEqual(['One', 'Three']);
  expect(screen.getByText('Rule deleted')).toBeInTheDocument();
  await press('Undo', screen as never);
  expect(shown()).toEqual(['One', 'Two', 'Three']);
});

it('Undo of the last one keeps the switch as it was', async () => {
  await open(lib(rules('One')));
  setSwitch('u1', id('rules'), false);
  await press('Edit rule: One');
  await press('Delete');
  await answer('Delete');
  expect(shown()).toEqual([]);
  await press('Undo', screen as never);
  expect(shown()).toEqual(['One']);
  expect(readSwitches('u1')[stored!.id]).toBe(false);
});

const one = (text: string) => pane().getByRole('switch', { name: `Use “${text}”` });

it('each rule has a switch: one that is off stays in the list, and the AI does not get it', async () => {
  await open(lib(rules('One', 'Two', 'Three')));
  expect(count()).toHaveTextContent('3 rules on');
  fireEvent.click(one('Two')); await later();
  expect(one('Two')).not.toBeChecked();
  expect(shown()).toEqual(['One', 'Two', 'Three']);
  expect(count()).toHaveTextContent('2 of 3 rules on');
  expect(list().getByRole('link', { name: /Rules/ })).toHaveTextContent('2 of 3 rules on. One');
  expect(screen.getByRole('complementary', { name: 'What the AI gets' })).not.toHaveTextContent('Two');
});

it('a changed rule stays off, also after Undo, and a new one is on', async () => {
  await open(lib(rules('One', 'Two')));
  fireEvent.click(one('One')); await later();
  await press('Edit rule: One');
  type('First', 'Rule');
  await enter('Rule');
  expect(one('First')).not.toBeChecked();
  await press('Edit rule: First');
  await press('Delete');
  await answer('Delete');
  await press('Undo', screen as never);
  expect(one('First')).not.toBeChecked();
  await press('Edit rule: First');
  await press('Delete');
  await answer('Delete');
  type('First');
  await enter();
  expect(shown()).toEqual(['Two', 'First']);
  expect(one('First')).toBeChecked();
});

it('unsaved words outlive a change of page', async () => {
  await open(lib(rules('One')));
  type('Half a ru');
  await press('Edit rule: One');
  type('One and', 'Rule');
  leave();
  await open(lib(stored!));
  expect(field()).toHaveValue('Half a ru');
  expect(field('Rule')).toHaveValue('One and');
  expect(list().getByRole('img', { name: 'Not saved yet' })).toBeInTheDocument();
});

it('when it could not be saved, it says why and keeps the words', async () => {
  await open(lib(rules('One')));
  server.changeRules.mockResolvedValueOnce({ state: 'failed', message: 'That’s more rules than an upgrade can read. Shorten or delete one.' });
  type('Two');
  await enter();
  expect(pane().getByRole('alert')).toHaveTextContent('That’s more rules than an upgrade can read.');
  expect(field()).toHaveValue('Two');
  expect(shown()).toEqual(['One']);
  server.changeRules.mockRejectedValueOnce(new Error('offline'));
  await later(3000);
  await enter();
  expect(pane().getByRole('alert')).toHaveTextContent('Couldn’t save.');
});

it('a full plan is explained before anything is typed; a list that is there can still grow', async () => {
  const all = Array.from({ length: 15 }, (_, i) => note(i + 1, 'B'));
  await open(lib(...all), undefined, { plan: 'free' });
  expect(pane().queryByRole('textbox')).toBeNull();
  expect(pane().getByText('Free keeps 15 notes')).toBeInTheDocument();
  leave();
  await open(lib(...all.slice(1), rules('One')), undefined, { plan: 'free' });
  expect(field()).toBeInTheDocument();
});

it('the arrow keys reach them, and Delete leaves them alone', async () => {
  await open(lib(note(1, 'A'), rules('One')), `/dashboard/library?project=A&id=${id(1)}`);
  const row = list().getAllByRole('link')[1];
  row.focus();
  fireEvent.keyDown(row, { key: 'ArrowUp' });
  await later();
  expect(list().getAllByRole('link')[0]).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Delete' });
  await later(7000);
  expect(server.deleteItem).not.toHaveBeenCalled();
  expect(shown()).toEqual(['One']);
});

it('says where a reply is checked', async () => {
  await open(lib(rules('One')));
  expect(pane().getByText('A rule that is off stays here, but the AI doesn’t get it. To check a reply against them, open PromptPro’s side panel beside the chat.')).toBeInTheDocument();
});
