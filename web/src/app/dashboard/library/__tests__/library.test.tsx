import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go, router } from '@/components/workspace/test/next-navigation';
import { readLastProject } from '@/lib/dashboard/last-project';
import { takeDraft } from '@/lib/dashboard/draft';
import type { Library, Saved } from '@/lib/dashboard/library';
import { readSwitches } from '@/lib/dashboard/note-switches';
import type { Note } from '@/lib/library-notes';
import type { SidebarData } from '@/lib/sidebar-data';
import { LibraryClient } from '../library-client';

const server = vi.hoisted(() => ({ readLibrary: vi.fn(), addItem: vi.fn(), changeItem: vi.fn(), deleteItem: vi.fn(), clearPrompts: vi.fn(), deleteProject: vi.fn(), moveNote: vi.fn(), saveProject: vi.fn(), countProjectBlocks: vi.fn() }));
vi.mock('@/lib/dashboard/library', async (real) => ({ ...(await real<object>()), ...Object.fromEntries(Object.entries(server).filter(([k]) => k !== 'countProjectBlocks')) }));
vi.mock('@/lib/library-notes', async (real) => ({ ...(await real<object>()), countProjectBlocks: server.countProjectBlocks }));

let turn = 0;
/** Every test has its own ids, because deleted ones stay hidden */
const id = (n: number | string) => `t${turn}-${n}`;
const prompt = (n: number, more: Partial<Note> = {}): Note => ({ id: id(n), type: 'snippet', title: `Prompt ${n}`, content: `text ${n}`, project_id: null, created_at: `2026-12-${String(28 - n).padStart(2, '0')}T10:00:00Z`, ...more });
const note = (n: number, project: string | null, more: Partial<Note> = {}): Note => ({ id: id(n), type: 'context', title: `Note ${n}`, content: `fact ${n}`, project_id: project, created_at: `2026-11-${String(n).padStart(2, '0')}T10:00:00Z`, ...more });
const PROJECTS = [{ id: 'A', name: 'Acme' }, { id: 'B', name: 'Bistro' }];
const lib = (...items: Note[]): Library => ({ items, projects: PROJECTS });
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const draw = async (work: () => void) => { await act(async () => { work(); }); await later(); };

let show: (next: Library | null) => Promise<void>;
let leave: () => void;
async function open(first: Library | null, address = '/dashboard/library', { plan = 'plus', user = 'u1' } = {}) {
  go(address);
  const numbers = Promise.resolve({ name: 'Asha', planTier: plan, isAdmin: false } as SidebarData);
  const App = ({ first }: { first: Promise<Library | null> }) => <Shell userId={user} sidebar={numbers}><LibraryClient first={first} /></Shell>;
  let view!: ReturnType<typeof render>;
  await draw(() => { view = render(<App first={Promise.resolve(first)} />); });
  show = (next) => draw(() => view.rerender(<App first={Promise.resolve(next)} />));
  leave = view.unmount;
}
const main = () => within(screen.getByRole('main')) as unknown as typeof screen;
const list = () => screen.getByRole('region', { name: /^(Prompts|Notes)$/ });
const item = () => screen.getByRole('region', { name: /^(Prompt|Note)$/ });
const gets = () => screen.getByRole('complementary', { name: 'What the AI gets' });
const titles = () => within(list()).queryAllByRole('link').map((r) => r.querySelector('b')!.textContent);
const button = (name: string | RegExp, where = main()) => where.getByRole('button', { name });
const press = async (name: string | RegExp, where?: typeof screen) => { fireEvent.click(button(name, where)); await later(); };
const write = (name: 'Title' | 'Prompt' | 'Note', value: string) => fireEvent.change(within(item()).getByRole('textbox', { name }), { target: { value } });
const saves = () => within(item()).queryByRole('button', { name: /^Save / });
const saved = (row: Note): Saved => ({ state: 'saved', row });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00') });
  turn++;
  vi.clearAllMocks();
  sessionStorage.clear(); localStorage.clear();
  for (const f of Object.values(server)) f.mockReset();
  server.readLibrary.mockResolvedValue(null);
  server.deleteItem.mockResolvedValue(true);
  server.clearPrompts.mockResolvedValue(true);
  server.deleteProject.mockResolvedValue(true);
  server.moveNote.mockResolvedValue(null);
  server.saveProject.mockResolvedValue(null);
  server.countProjectBlocks.mockResolvedValue(2);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
});
afterEach(async () => { await later(10_000); });

it('lists the prompts, the newest first, and opens the first', async () => {
  await open(lib(prompt(2), prompt(1), note(3, 'A')));
  expect(titles()).toEqual(['Prompt 1', 'Prompt 2']);
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('text 1');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Library');
});

it('Save and Cancel are there only after a change, and go when the old text is back', async () => {
  await open(lib(prompt(1)));
  expect(saves()).toBeNull();
  write('Prompt', 'text 1 and more');
  expect(saves()).toHaveTextContent('Save prompt');
  write('Prompt', 'text 1');
  expect(saves()).toBeNull();
  write('Title', 'Menu');
  await press('Cancel');
  expect(within(item()).getByRole('textbox', { name: 'Title' })).toHaveValue('Prompt 1');
});

it('saves with the text that the change began with', async () => {
  await open(lib(prompt(1)));
  server.changeItem.mockResolvedValue(saved(prompt(1, { title: 'Menu', content: 'new' })));
  write('Title', ' Menu '); write('Prompt', 'new');
  await press('Save prompt');
  expect(server.changeItem.mock.calls[0].slice(1)).toEqual(['u1', id(1), { title: 'Menu', content: 'new', base: 'text 1' }]);
  expect(saves()).toBeNull();
  expect(titles()).toEqual(['Menu']);
  expect(screen.getByText('Saved')).toBeInTheDocument();
});

it('words written while it saves are kept', async () => {
  await open(lib(prompt(1)));
  let answer!: (s: Saved) => void;
  server.changeItem.mockReturnValue(new Promise((r) => { answer = r; }));
  write('Prompt', 'one');
  await press('Save prompt');
  write('Prompt', 'one two');
  await act(async () => { answer(saved(prompt(1, { content: 'one' }))); });
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('one two');
  server.changeItem.mockResolvedValue(saved(prompt(1, { content: 'one two' })));
  await later(2000);
  await press('Save prompt');
  expect(server.changeItem.mock.lastCall![3]).toMatchObject({ content: 'one two', base: 'one' });
});

it('a live update keeps the unsaved words; saving then asks which one stays', async () => {
  await open(lib(prompt(1)));
  write('Prompt', 'mine');
  await show(lib(prompt(1, { content: 'theirs' })));
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('mine');
  server.changeItem.mockResolvedValue({ state: 'changed', row: prompt(1, { content: 'theirs' }) });
  await press('Save prompt');
  expect(server.changeItem.mock.lastCall![3]).toMatchObject({ base: 'text 1' });
  expect(within(item()).getByRole('alert')).toHaveTextContent('This changed somewhere else');
  expect(saves()).toBeNull();
  server.changeItem.mockResolvedValue(saved(prompt(1, { content: 'mine' })));
  await press('Keep mine');
  expect(server.changeItem.mock.lastCall![3]).toMatchObject({ content: 'mine', base: 'theirs' });
  expect(saves()).toBeNull();
});

it('or the newer one is used', async () => {
  await open(lib(prompt(1)));
  write('Prompt', 'mine');
  server.changeItem.mockResolvedValue({ state: 'changed', row: prompt(1, { content: 'theirs' }) });
  await press('Save prompt');
  await press('Use the newer one');
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('theirs');
  expect(within(item()).queryByRole('alert')).toBeNull();
  expect(saves()).toBeNull();
});

it('without a connection every word stays', async () => {
  await open(lib(prompt(1)));
  server.changeItem.mockResolvedValue({ state: 'failed', message: 'Couldn’t save.' });
  write('Prompt', 'mine');
  await press('Save prompt');
  expect(within(item()).getByRole('alert')).toHaveTextContent('Couldn’t save.');
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('mine');
});

it('unsaved words outlive another page and a reload, and nobody else sees them', async () => {
  await open(lib(prompt(1), prompt(2)));
  write('Prompt', 'mine');
  fireEvent.click(screen.getByRole('link', { name: /Prompt 2/ })); await later();
  expect(within(list()).getByRole('link', { name: /Prompt 1.*Not saved yet/ })).toBeInTheDocument();
  leave();
  await open(lib(prompt(1), prompt(2)), '/dashboard/library', { user: 'u2' });
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('text 1');
  leave();
  await open(lib(prompt(1), prompt(2)));
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('mine');
});

it('deleted elsewhere: says so; with unsaved words it can be saved as a new one', async () => {
  await open(lib(prompt(1), prompt(2)), `/dashboard/library?id=${id(2)}`);
  await show(lib(prompt(1)));
  expect(item()).toHaveTextContent('This was deleted');
  await show(lib(prompt(1), prompt(2)));
  write('Prompt', 'mine');
  await show(lib(prompt(1)));
  expect(within(item()).getByRole('textbox', { name: 'Prompt' })).toHaveValue('mine');
  expect(within(item()).getByRole('alert')).toHaveTextContent('This was deleted somewhere else');
  server.addItem.mockImplementation(async (_db, _user, v) => saved(prompt(3, { id: v.id, title: v.title, content: v.content })));
  await press('Save as new');
  expect(server.addItem.mock.calls[0][2]).toMatchObject({ kind: 'prompt', title: 'Prompt 2', content: 'mine' });
  expect(titles()).toContain('Prompt 2');
  expect(within(item()).queryByRole('alert')).toBeNull();
});

it('a new prompt: a line in the list, then saved once and opened', async () => {
  await open(lib(prompt(1)));
  await press('New prompt');
  expect(location.search).toBe('?new=prompt');
  expect(within(item()).getByRole('textbox', { name: 'Title' })).toHaveFocus();
  expect(button('Save prompt')).toBeDisabled();
  write('Title', 'Menu'); write('Prompt', 'For {{client}} about {{topic}}');
  expect(item()).toHaveTextContent('To fill in each time: client topic');
  server.addItem.mockResolvedValueOnce({ state: 'failed', message: 'Couldn’t save.' }).mockImplementation(async (_db, _user, v) => saved(prompt(0, { id: v.id, title: v.title, content: v.content })));
  await press('Save prompt');
  await press(/Save prompt|Try again/);
  const ids = server.addItem.mock.calls.map((c) => c[2].id);
  expect(ids[0]).toBe(ids[1]);
  expect(location.search).toBe(`?id=${ids[0]}`);
  expect(titles()).toEqual(['Menu', 'Prompt 1']);
});

it('copies, and takes a prompt to Studio', async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copied.push(t); } } });
  await open(lib(prompt(1)));
  await press('Copy');
  expect(copied).toEqual(['text 1']);
  await press('Open in Studio');
  expect(router.push).toHaveBeenCalledWith('/dashboard/optimization');
  expect(takeDraft('u1')).toEqual({ text: 'text 1', projectId: null });
});

it('deletes with Undo and opens the next', async () => {
  await open(lib(prompt(1), prompt(2)));
  await press('Delete');
  expect(titles()).toEqual(['Prompt 2']);
  expect(screen.getByText('Prompt deleted')).toBeInTheDocument();
  await later(7000);
  expect(server.deleteItem.mock.calls.map((c) => c[2])).toEqual([id(1)]);
});

it('search looks at titles and texts', async () => {
  await open(lib(prompt(1), prompt(2, { content: 'zebra' })));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zeb' } });
  expect(titles()).toEqual(['Prompt 2']);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing' } });
  expect(screen.getByRole('heading', { name: 'No matches' })).toBeInTheDocument();
  await press('Clear search');
  expect(titles()).toHaveLength(2);
});

it('clearing the prompts asks first and keeps the notes', async () => {
  await open(lib(prompt(1), prompt(2), note(3, 'A')));
  await press('More');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete all prompts' }));
  const box = within(screen.getByRole('dialog')) as unknown as typeof screen;
  expect(screen.getByRole('dialog')).toHaveTextContent('This deletes 2 prompts from your account. You can’t undo it. Your notes stay.');
  await press('Delete all prompts', box);
  expect(server.clearPrompts).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading', { name: 'Keep prompts you reuse' })).toBeInTheDocument();
});

it('a project shows its own notes only, the oldest first, and what the AI gets', async () => {
  await open(lib(note(2, 'A'), note(1, 'A'), note(3, 'B'), note(4, null), prompt(1)), '/dashboard/library?project=A');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Acme');
  expect(titles()).toEqual(['Note 1', 'Note 2']);
  expect(main().getByText('2 of 2 notes on')).toBeInTheDocument();
  expect(gets()).toHaveTextContent('fact 1');
  expect(gets()).not.toHaveTextContent('fact 3');
  expect(gets()).toHaveTextContent('24 of 12,000 characters'.replace('24', '12'));
  expect(screen.getAllByText(/These switches count in Studio, in this browser\./)).toHaveLength(1);
  expect(readLastProject('u1')).toBe('A');
});

it('a switch changes what the AI gets, here and for this person only', async () => {
  await open(lib(note(1, 'A'), note(2, 'A')), '/dashboard/library?project=A');
  fireEvent.click(screen.getByRole('switch', { name: 'Use Note 1' })); await later();
  expect(gets()).not.toHaveTextContent('fact 1');
  expect(main().getByText('1 of 2 notes on')).toBeInTheDocument();
  expect(readSwitches('u1')).toEqual({ [id(1)]: false });
  expect(readSwitches('u2')).toEqual({});
});

it('General notes start off', async () => {
  await open(lib(note(1, null)), '/dashboard/library?project=general');
  expect(screen.getByRole('switch', { name: 'Use Note 1' })).toHaveAttribute('aria-checked', 'false');
  expect(gets()).toHaveTextContent('Nothing yet');
});

it('says what does not fit', async () => {
  const notes = Array.from({ length: 11 }, (_, i) => note(i + 1, 'A'));
  notes[0].content = 'x'.repeat(5255);
  await open(lib(...notes), '/dashboard/library?project=A');
  expect(gets()).toHaveTextContent('First 4,000 of 5,255');
  expect(within(gets()).getByText('Note 11').closest('li')).toHaveTextContent('Not read: only 10 fit');
});

it('Free with 5 notes: the limit is explained before anything is typed', async () => {
  const five = [1, 2, 3].map((n) => note(n, 'A')).concat(note(4, 'B'), note(5, null));
  await open(lib(...five), '/dashboard/library?project=A&new=note', { plan: 'free' });
  expect(screen.getByRole('heading', { name: 'Free keeps 5 notes' })).toBeInTheDocument();
  expect(item()).toHaveTextContent('Delete one, or get Plus for 50 notes.');
  expect(within(item()).queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/dashboard/billing');
});

it('a new note belongs to the project that is open', async () => {
  await open(lib(), '/dashboard/library?project=A');
  expect(screen.getByRole('heading', { name: 'Nothing saved for Acme' })).toBeInTheDocument();
  fireEvent.click(main().getAllByRole('button', { name: 'New note' }).at(-1)!); await later();
  write('Title', 'Voice'); write('Note', 'Warm.');
  server.addItem.mockImplementation(async (_db, _user, v) => saved(note(9, v.projectId, { id: v.id, title: v.title, content: v.content })));
  await press('Save note');
  expect(server.addItem.mock.calls[0][2]).toMatchObject({ kind: 'note', projectId: 'A' });
  expect(titles()).toEqual(['Voice']);
  expect(gets()).toHaveTextContent('Warm.');
});

it('a note moves to another project, with Undo', async () => {
  await open(lib(note(1, 'A'), note(2, 'A')), '/dashboard/library?project=A');
  await press('In Acme. Move to another project');
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Bistro' })); await later();
  expect(server.moveNote.mock.calls[0].slice(1)).toEqual(['u1', id(1), 'B']);
  expect(titles()).toEqual(['Note 2']);
  await press('Undo', screen);
  expect(server.moveNote.mock.lastCall!.slice(1)).toEqual(['u1', id(1), 'A']);
  expect(titles()).toEqual(['Note 1', 'Note 2']);
});

it('deleting a project says how many notes go with it', async () => {
  await open(lib(note(1, 'A')), '/dashboard/library?project=A');
  await press('Project options');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete project' })); await later();
  expect(screen.getByRole('dialog', { name: 'Delete Acme?' })).toHaveTextContent('Its 2 notes are deleted too. You can’t undo it.');
  await press('Delete project', within(screen.getByRole('dialog')) as unknown as typeof screen);
  expect(server.deleteProject.mock.calls[0].slice(1)).toEqual(['u1', 'A']);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('General');
  expect(location.search).toBe('?project=general');
});

it('and deletes nothing when that cannot be asked', async () => {
  server.countProjectBlocks.mockResolvedValue(null);
  await open(lib(note(1, 'A')), '/dashboard/library?project=A');
  await press('Project options');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete project' })); await later();
  const box = within(screen.getByRole('dialog')) as unknown as typeof screen;
  expect(screen.getByRole('dialog')).toHaveTextContent('Couldn’t check what is in Acme, so nothing was deleted.');
  expect(box.queryByRole('button', { name: 'Delete project' })).toBeNull();
  server.countProjectBlocks.mockResolvedValue(1);
  await press('Try again', box);
  expect(screen.getByRole('dialog')).toHaveTextContent('Its 1 note is deleted too.');
});

it('a taken project name gives its message; a new project is opened', async () => {
  await open(lib(), '/dashboard/library?new=project');
  const box = within(screen.getByRole('dialog', { name: 'New project' })) as unknown as typeof screen;
  server.saveProject.mockResolvedValueOnce('You already have a project called Acme.');
  fireEvent.change(box.getByRole('textbox', { name: 'Name' }), { target: { value: 'Acme' } });
  await press('Create project', box);
  expect(box.getByRole('alert')).toHaveTextContent('You already have a project called Acme.');
  await later(2000);
  fireEvent.change(box.getByRole('textbox', { name: 'Name' }), { target: { value: 'Cafe' } });
  await press(/Create project|Try again/, box);
  await later(1000);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cafe');
});

it('renames a project', async () => {
  await open(lib(), '/dashboard/library?project=A');
  await press('Project options');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rename project' })); await later();
  const box = within(screen.getByRole('dialog')) as unknown as typeof screen;
  fireEvent.change(box.getByRole('textbox', { name: 'Name' }), { target: { value: 'Acme 2' } });
  await press('Save name', box);
  await later(1000);
  expect(server.saveProject.mock.calls[0].slice(1)).toEqual(['u1', { id: 'A', name: 'Acme 2' }, false]);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Acme 2');
});

it('an unknown project says so and offers General', async () => {
  await open(lib(), '/dashboard/library?project=gone');
  expect(screen.getByRole('heading', { name: 'This project is gone' })).toBeInTheDocument();
  await press('Open General');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('General');
});

it('without an answer it says so, not that the library is empty', async () => {
  await open(null);
  expect(screen.getByRole('heading', { name: 'Couldn’t load your library' })).toBeInTheDocument();
  server.readLibrary.mockResolvedValue(lib(prompt(1)));
  await press('Try again');
  expect(titles()).toEqual(['Prompt 1']);
});
