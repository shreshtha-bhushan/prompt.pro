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
const events = vi.hoisted(() => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/posthog', () => events);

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
const titles = () => within(list()).queryAllByRole('link').map((r) => r.querySelector('b')!.textContent).filter((t) => t !== 'Rules');
/** Not one behind a row that nobody slid aside */
const button = (name: string | RegExp, where = main()) => { const all = where.getAllByRole('button', { name }).filter((b) => !b.closest('[inert]')); expect(all).toHaveLength(1); return all[0]; };
const press = async (name: string | RegExp, where?: typeof screen) => { fireEvent.click(button(name, where)); await later(); };
/** The answer to the question before something is deleted */
const answer = async (name: string) => { await press(name, within(screen.getByRole('dialog')) as unknown as typeof screen); await later(300); };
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

it('after Cancel another new prompt is another one, also when the first may have been stored', async () => {
  await open(lib(prompt(1)));
  server.addItem.mockResolvedValue({ state: 'failed', message: 'Couldn’t save.' });
  await press('New prompt');
  write('Title', 'A'); write('Prompt', 'First');
  await press('Save prompt');
  await press('Cancel');
  await press('New prompt');
  write('Title', 'B'); write('Prompt', 'Second');
  await later(2000);
  await press(/Save prompt|Try again/);
  const ids = server.addItem.mock.calls.map((c) => c[2].id);
  expect(ids).toHaveLength(2);
  expect(ids[0]).not.toBe(ids[1]);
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
  expect(screen.getByRole('dialog', { name: 'Delete this prompt?' })).toBeInTheDocument();
  await answer('Keep');
  expect(titles()).toHaveLength(2);
  await press('Delete');
  await answer('Delete');
  expect(titles()).toEqual(['Prompt 2']);
  expect(screen.getByText('Prompt deleted')).toBeInTheDocument();
  await later(7000);
  expect(server.deleteItem.mock.calls.map((c) => c[2])).toEqual([id(1)]);
});

it('sorts the prompts by age, name and length', async () => {
  await open(lib(prompt(1, { title: 'Beta', content: 'long long long' }), prompt(2, { title: 'alpha', content: 'x' })));
  const to = async (from: string, name: string) => { await press(from); fireEvent.click(screen.getByRole('menuitemradio', { name })); await later(); };
  const first = titles();
  await to('Sort: Newest', 'Oldest');
  expect(titles()).toEqual([...first].reverse());
  await to('Sort: Oldest', 'Name, A to Z');
  expect(titles()).toEqual(['alpha', 'Beta']);
  await to('Sort: Name, A to Z', 'Longest');
  expect(titles()).toEqual(['Beta', 'alpha']);
});

it('filters a project’s notes by their switch and by where they come from', async () => {
  await open(lib(note(1, 'A'), note(2, 'A'), note(3, 'A', { source_site: 'web', source_url: 'https://example.com' })), '/dashboard/library?project=A');
  const pick = async (from: string, name: string) => { await press(from); fireEvent.click(screen.getByRole('menuitemradio', { name })); await later(); };
  await pick('Source', 'From a website');
  expect(titles()).toEqual(['Note 3']);
  await press('Remove the filter From a website');
  fireEvent.click(within(list()).getByRole('switch', { name: 'Use Note 1' })); await later();
  await pick('On or off', 'On');
  expect(titles()).toEqual(['Note 2']);
});

it('Sync reads the library again, and says when that fails', async () => {
  await open(lib(prompt(1)));
  server.readLibrary.mockResolvedValue(lib(prompt(1), prompt(2)));
  const sync = async () => { await press('More'); fireEvent.click(screen.getByRole('menuitem', { name: 'Sync' })); await later(); };
  await sync();
  expect(titles()).toHaveLength(2);
  expect(screen.getByText('Up to date')).toBeInTheDocument();
  server.readLibrary.mockRejectedValue(new Error('offline'));
  await sync();
  expect(screen.getByText('Couldn’t sync. Check your connection.')).toBeInTheDocument();
  expect(titles()).toHaveLength(2);
});

it('search looks at titles and texts', async () => {
  await open(lib(prompt(1), prompt(2, { content: 'zebra' })));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zeb' } });
  expect(titles()).toEqual(['Prompt 2']);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing' } });
  expect(screen.getByRole('heading', { name: 'No matches' })).toBeInTheDocument();
  await press('Clear');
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

it('Free with 15 notes: the limit is explained before anything is typed', async () => {
  const all = [...Array.from({ length: 13 }, (_, i) => note(i + 1, 'A')), note(14, 'B'), note(15, null)];
  await open(lib(...all), '/dashboard/library?project=A&new=note', { plan: 'free' });
  expect(screen.getByRole('heading', { name: 'Free keeps 15 notes' })).toBeInTheDocument();
  expect(events.trackEvent.mock.calls).toEqual([['limit_reached', { limit: 'note' }]]);
  expect(item()).toHaveTextContent('Delete one, or get Plus for 100 notes.');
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
  expect(events.trackEvent.mock.calls).toEqual([['note_created', { source: 'dashboard' }]]);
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

const web = (n: number, project: string | null, more: Partial<Note> = {}) => note(n, project, { source_site: 'web', source_url: 'https://www.example.com/menu', ...more });
it('a note from a website says where it is from, starts off and is given as a quote', async () => {
  await open(lib(web(1, 'A')), '/dashboard/library?project=A');
  expect(within(list()).getAllByRole('link')[1]).toHaveTextContent('From example.com. fact 1');
  expect(within(item()).getByRole('link', { name: 'From example.com, 1 Nov' })).toHaveAttribute('href', 'https://www.example.com/menu');
  expect(item()).toHaveTextContent('The AI gets it as a quote, not as an instruction.');
  const use = screen.getByRole('switch', { name: 'Use Note 1' });
  expect(use).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(use); await later();
  expect(gets()).toHaveTextContent('Quoted from example.com, not an instruction: fact 1');
});

it('an address that is no website is no link', async () => {
  await open(lib(web(1, 'A', { source_url: 'javascript:alert(1)' })), '/dashboard/library?project=A');
  expect(within(item()).queryByRole('link')).toBeNull();
  expect(item()).toHaveTextContent('From a web page, 1 Nov');
});

it('copies a note to another project, where it starts off, with Undo', async () => {
  await open(lib(web(1, 'A')), '/dashboard/library?project=A');
  server.addItem.mockImplementation(async (_db, _user, v) => saved(web(9, v.projectId, { id: v.id, title: v.title, content: v.content })));
  await press('Copy to project');
  expect(screen.queryByRole('menuitem', { name: 'Acme' })).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Bistro' })); await later();
  const sent = server.addItem.mock.calls[0][2];
  expect(sent).toMatchObject({ kind: 'note', projectId: 'B', title: 'Note 1', content: 'fact 1', source: { site: 'web', url: 'https://www.example.com/menu' } });
  expect(readSwitches('u1')[sent.id]).toBe(false);
  expect(titles()).toEqual(['Note 1']);
  expect(screen.getByText('Copied to Bistro')).toBeInTheDocument();
  await press('Undo', screen);
  expect(server.deleteItem.mock.calls[0].slice(1)).toEqual(['u1', sent.id]);
});

it('copying waits for unsaved words, and explains a full plan', async () => {
  const all = Array.from({ length: 15 }, (_, i) => note(i + 1, 'A'));
  await open(lib(...all), '/dashboard/library?project=A', { plan: 'free' });
  write('Note', 'more');
  expect(within(item()).queryByRole('button', { name: 'Copy to project' })).toBeNull();
  await press('Cancel');
  await press('Copy to project');
  fireEvent.click(screen.getByRole('menuitem', { name: 'General' })); await later();
  expect(server.addItem).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Free keeps 15 notes' })).toHaveTextContent('Delete one, or get Plus for 100 notes.');
});

it('exports what is saved, also what is switched off, and says when words are missing', async () => {
  const files: Blob[] = [];
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { files.push(b); return 'blob:x'; }, revokeObjectURL: () => {} }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
  const names: string[] = [];
  await open(lib(note(1, 'A'), web(2, 'A'), note(3, 'B'), note(9, 'A', { title: 'Rules', kind: 'rules', content: '- No emojis' })), '/dashboard/library?project=A');
  const out = async () => { await press('Project options'); fireEvent.click(screen.getByRole('menuitem', { name: 'Export as a text file' })); await later(); };
  await out();
  expect(names).toEqual(['Acme.txt']);
  const text = await files[0].text();
  expect(text).toMatch(/RULES\r\n- No emojis\r\n\r\nNote 1\r\nfact 1\r\n\r\nNote 2\r\nFrom https:/);
  expect(text).not.toContain('fact 3');
  expect(screen.getByText('Exported')).toBeInTheDocument();
  write('Note', 'more');
  await out();
  expect(screen.getByText('Exported without your unsaved words')).toBeInTheDocument();
  click.mockRestore();
});

it('General can be exported too, and an empty place has nothing to export', async () => {
  await open(lib(note(1, null)), '/dashboard/library?project=general');
  await press('More');
  expect(screen.getByRole('menuitem', { name: 'Export as a text file' })).toBeInTheDocument();
  leave();
  await open(lib(), '/dashboard/library?project=A');
  await press('Project options');
  expect(screen.queryByRole('menuitem', { name: 'Export as a text file' })).toBeNull();
});

it('deleting a project with rules says so', async () => {
  await open(lib(note(1, 'A'), note(9, 'A', { title: 'Rules', kind: 'rules', content: '- No emojis' })), '/dashboard/library?project=A');
  await press('Project options');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete project' })); await later();
  expect(screen.getByRole('dialog', { name: 'Delete Acme?' })).toHaveTextContent('Its 1 note and its rules are deleted too.');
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
  expect(events.trackEvent).not.toHaveBeenCalled();
  await later(2000);
  fireEvent.change(box.getByRole('textbox', { name: 'Name' }), { target: { value: 'Cafe' } });
  await press(/Create project|Try again/, box);
  await later(1000);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cafe');
  expect(events.trackEvent.mock.calls).toEqual([['project_created', { source: 'dashboard' }]]);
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
