import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Hit } from '@/lib/dashboard/search';
import type { SidebarData } from '@/lib/sidebar-data';
import { Shell } from '../Shell';
import { Toolbar } from '../Toolbar';
import { go, router } from '../test/next-navigation';

const { findSaved } = vi.hoisted(() => ({ findSaved: vi.fn() }));
vi.mock('@/lib/dashboard/search', async (real) => ({ ...(await real<object>()), findSaved }));

const DATA = { name: 'Asha', projects: [{ id: 'p1', name: 'Harbor Studio' }] } as SidebarData;
const prompt = (title: string): Hit => ({ kind: 'prompt', id: title, title, href: `/dashboard/library?id=${title}` });
const options = () => screen.queryAllByRole('option').map((o) => o.querySelector('b')!.textContent);
const chosen = () => { const box = screen.getByRole('combobox'); return document.getElementById(box.getAttribute('aria-activedescendant')!)?.querySelector('b')?.textContent; };
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const type = (words: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value: words } });
const open = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'k', ctrlKey: true });

beforeEach(async () => {
  vi.useFakeTimers();
  go('/dashboard');
  vi.clearAllMocks();
  findSaved.mockResolvedValue([]);
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(DATA)}><Toolbar title="Home" /><textarea aria-label="Text" /></Shell>); });
});

it('Ctrl K opens it, also while someone is writing, and Escape gives the focus back', async () => {
  screen.getByLabelText('Text').focus();
  open();
  expect(screen.getByRole('combobox')).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.getByLabelText('Text')).toHaveFocus();
});

it('before a word is typed it offers pages, projects and actions, and asks the server nothing', async () => {
  open(); await later(500);
  expect(options()).toEqual(['Home', 'Studio', 'History', 'Library', 'Analytics', 'General', 'Harbor Studio', 'New prompt', 'New note', 'New project']);
  expect(findSaved).not.toHaveBeenCalled();
});

it('the rules of a project have its name beside them', async () => {
  findSaved.mockResolvedValue([{ kind: 'note', id: 'r', title: 'Rules', projectId: 'p1', href: '/dashboard/library?project=p1&id=rules' }]);
  open(); type('emoji'); await later(200);
  expect(screen.getByRole('option', { name: 'Rules Harbor Studio' })).toBeInTheDocument();
});

it('asks once, 150 ms after the last letter', async () => {
  open();
  type('m'); await later(100); type('me'); await later(100); type('men'); await later(149);
  expect(findSaved).not.toHaveBeenCalled();
  await later(2);
  expect(findSaved).toHaveBeenCalledTimes(1);
  expect(findSaved.mock.calls[0][1]).toBe('u1');
  expect(findSaved.mock.calls[0][2]).toBe('men');
});

it('an old answer that arrives late is ignored', async () => {
  let old!: (hits: Hit[]) => void;
  findSaved.mockImplementationOnce(() => new Promise((r) => { old = r; })).mockResolvedValueOnce([prompt('zebra new')]);
  open(); type('ze'); await later(151); type('zeb'); await later(151);
  await act(async () => old([prompt('zebra old')]));
  expect(options()).toEqual(['zebra new']);
});

it('the arrows walk through the results and Enter opens one', async () => {
  findSaved.mockResolvedValue([prompt('History of menus')]);
  open(); type('hist'); await later(151);
  expect(options()).toEqual(['History', 'History of menus']);
  const box = screen.getByRole('combobox');
  expect(chosen()).toBe('History');
  fireEvent.keyDown(box, { key: 'ArrowDown' }); expect(chosen()).toBe('History of menus');
  fireEvent.keyDown(box, { key: 'ArrowDown' }); expect(chosen()).toBe('History');
  fireEvent.keyDown(box, { key: 'ArrowUp' }); expect(chosen()).toBe('History of menus');
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(router.push).toHaveBeenCalledWith('/dashboard/library?id=History of menus');
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('Enter that ends a word in Japanese opens nothing', async () => {
  open(); type('hist');
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter', isComposing: true });
  expect(router.push).not.toHaveBeenCalled();
});

it('without an answer, pages and actions still work and it says what is missing', async () => {
  findSaved.mockRejectedValue(new Error('offline'));
  open(); type('new'); await later(151);
  expect(options()).toEqual(['New prompt', 'New note', 'New project']);
  expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Saved items can’t be searched right now');
});

it('nothing found is said only when everything has been searched', async () => {
  open(); type('qqq');
  expect(screen.queryByText(/No matches/)).toBeNull();
  await later(151);
  expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('No matches for “qqq”');
});

it('the sidebar has a way to it for the mouse', async () => {
  vi.useRealTimers();
  await userEvent.click(screen.getByRole('button', { name: /^Search/ }));
  expect(screen.getByRole('combobox')).toHaveFocus();
});
