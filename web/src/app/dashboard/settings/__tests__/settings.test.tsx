import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { openUserProfile, signOut } from '@/components/workspace/test/clerk';
import { SettingsClient } from '../settings-client';

const KEY = 'promptpro_dashboard_settings';
const STORED = { enabled: false, defaultStrategy: 'concise', defaultTone: 'casual', lowTokenEnabled: true, noFluff: true, siteMemory: false, autocompleteEnabled: false };
const open = () => act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}><SettingsClient /></Shell>); });
const main = () => within(screen.getByRole('main'));
const save = () => act(async () => { fireEvent.click(main().getByRole('button', { name: 'Save' })); });
const flip = (name: RegExp) => fireEvent.click(main().getByRole('switch', { name }));
let sent: ReturnType<typeof vi.spyOn>;
beforeEach(() => { localStorage.clear(); sent = vi.spyOn(window, 'postMessage').mockImplementation(() => {}); });

it('keeps the key and the seven values, and sends all of them once', async () => {
  localStorage.setItem(KEY, JSON.stringify(STORED));
  await open();
  expect(main().getByRole('switch', { name: /PromptPro in your chats/ })).toHaveAttribute('aria-checked', 'false');
  expect(main().getByRole('button', { name: /^Tone/ })).toHaveTextContent('Casual');
  flip(/PromptPro in your chats/);
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(STORED);
  await save();
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ ...STORED, enabled: true });
  expect(sent).toHaveBeenCalledExactlyOnceWith({ type: 'PROMPTPRO_UPDATE_SETTINGS', payload: { ...STORED, enabled: true } }, location.origin);
  expect(main().getByText('Saved in this browser and sent to your extension, if it’s installed.')).toBeInTheDocument();
  flip(/No filler/);
  expect(main().queryByText(/^Saved in this browser/)).toBeNull();
  expect(main().getByText('Not saved yet')).toBeInTheDocument();
});

it('a strategy and a tone are chosen from a menu', async () => {
  await open();
  fireEvent.click(main().getByRole('button', { name: /^Strategy/ }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: /Elaborate/ }));
  fireEvent.click(main().getByRole('button', { name: /^Tone/ }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'None' }));
  await save();
  expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ defaultStrategy: 'elaborate', defaultTone: 'none' });
});

it('full or blocked storage: nothing was saved, nothing was sent', async () => {
  await open();
  flip(/No filler/);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await save();
  expect(main().getByRole('alert')).toHaveTextContent('Nothing was saved');
  expect(sent).not.toHaveBeenCalled();
  expect(main().getByRole('switch', { name: /No filler/ })).toHaveAttribute('aria-checked', 'true');
});

it('broken stored settings are as if there were none', async () => {
  localStorage.setItem(KEY, '{');
  await open();
  expect(main().getByRole('button', { name: /^Strategy/ })).toHaveTextContent('Enhance');
});

it('the account: name and password, plan, sign out', async () => {
  await open();
  fireEvent.click(main().getByRole('button', { name: 'Name, email and password' }));
  expect(openUserProfile).toHaveBeenCalled();
  expect(main().getByRole('link', { name: /Plan/ })).toHaveAttribute('href', '/dashboard/billing');
  fireEvent.click(main().getByRole('button', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalledWith({ redirectUrl: '/' });
});
