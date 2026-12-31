import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { openUserProfile, signOut } from '@/components/workspace/test/clerk';
import { SettingsClient } from '../settings-client';

const KEY = 'promptpro_dashboard_settings';
const STORED = { enabled: false, defaultStrategy: 'concise', defaultTone: 'casual', lowTokenEnabled: true, noFluff: true, siteMemory: false, autocompleteEnabled: false };
const sync = vi.hoisted(() => ({ askSettings: vi.fn(), saveSetting: vi.fn(), ready: () => {}, onExtension: (tell: () => void) => { sync.ready = tell; return () => {}; } }));
vi.mock('@/lib/dashboard/settings-sync', () => sync);
const open = () => act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}><SettingsClient /></Shell>); });
const main = () => within(screen.getByRole('main'));
const save = () => act(async () => { fireEvent.click(main().getByRole('button', { name: 'Save' })); });
const flip = (name: RegExp) => fireEvent.click(main().getByRole('switch', { name }));
let sent: ReturnType<typeof vi.spyOn>;
beforeEach(() => { localStorage.clear(); sync.askSettings.mockReset().mockResolvedValue(null); sync.saveSetting.mockReset().mockResolvedValue(true); sent = vi.spyOn(window, 'postMessage').mockImplementation(() => {}); });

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

const REAL = { enabled: true, defaultStrategy: 'elaborate', defaultTone: 'formal', lowTokenEnabled: false, noFluff: true, siteMemory: true, autocompleteEnabled: false };
it('with an extension that answers it shows what is really set, and has no Save button', async () => {
  localStorage.setItem(KEY, JSON.stringify(STORED));
  sync.askSettings.mockResolvedValue(REAL);
  await open();
  expect(main().queryByRole('button', { name: 'Save' })).toBeNull();
  expect(main().getByRole('button', { name: /^Tone/ })).toHaveTextContent('Formal');
  expect(main().getByRole('button', { name: /^Strategy/ })).toHaveTextContent('Elaborate');
  expect(main().getByRole('switch', { name: /Autocomplete/ })).toHaveAttribute('aria-checked', 'false');
  expect(main().getByText('Changes are saved in your extension at once.')).toBeInTheDocument();
});

it('each change goes to the extension at once, alone', async () => {
  sync.askSettings.mockResolvedValue(REAL);
  await open();
  await act(async () => { flip(/No filler/); });
  fireEvent.click(main().getByRole('button', { name: /^Tone/ }));
  await act(async () => { fireEvent.click(screen.getByRole('menuitemradio', { name: 'None' })); });
  expect(sync.saveSetting.mock.calls).toEqual([['noFluff', false], ['defaultTone', null]]);
  expect(main().getByRole('switch', { name: /No filler/ })).toHaveAttribute('aria-checked', 'false');
  expect(main().getByRole('status', { name: '' })).toHaveTextContent('Saved in your extension');
  expect(sent).not.toHaveBeenCalled();
});

it('a change that did not arrive goes back and says so', async () => {
  sync.askSettings.mockResolvedValue(REAL);
  sync.saveSetting.mockResolvedValue(false);
  await open();
  await act(async () => { flip(/No filler/); });
  expect(main().getByRole('switch', { name: /No filler/ })).toHaveAttribute('aria-checked', 'true');
  expect(main().getByRole('alert')).toHaveTextContent('Your extension didn’t save that. Reload this page and try again.');
});

it('what was changed in the panel shows here when the page comes back', async () => {
  sync.askSettings.mockResolvedValue(REAL);
  await open();
  sync.askSettings.mockResolvedValue({ ...REAL, enabled: false });
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(main().getByRole('switch', { name: /PromptPro in your chats/ })).toHaveAttribute('aria-checked', 'false');
});

it('an extension that comes late takes over from the Save button', async () => {
  await open();
  expect(main().getByRole('button', { name: 'Save' })).toBeInTheDocument();
  sync.askSettings.mockResolvedValue(REAL);
  await act(async () => { sync.ready(); });
  expect(main().queryByRole('button', { name: 'Save' })).toBeNull();
  expect(main().getByRole('button', { name: /^Tone/ })).toHaveTextContent('Formal');
});

it('what was changed before it came is stored in the extension, and nothing hides its values later', async () => {
  await open();
  flip(/No filler/); // on
  sync.askSettings.mockResolvedValue({ ...REAL, noFluff: false });
  await act(async () => { sync.ready(); });
  expect(sync.saveSetting.mock.calls).toEqual([['noFluff', true]]);
  expect(main().getByRole('switch', { name: /No filler/ })).toHaveAttribute('aria-checked', 'true');
  await act(async () => { window.dispatchEvent(new Event('focus')); }); // off again in the panel
  expect(main().getByRole('switch', { name: /No filler/ })).toHaveAttribute('aria-checked', 'false');
});

it('what the Save button sent is not sent again', async () => {
  await open();
  flip(/No filler/);
  await save();
  sync.askSettings.mockResolvedValue({ ...REAL, noFluff: false });
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(sync.saveSetting).not.toHaveBeenCalled();
  expect(main().getByRole('switch', { name: /No filler/ })).toHaveAttribute('aria-checked', 'false');
});
