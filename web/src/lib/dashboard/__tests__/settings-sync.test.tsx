import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { askSettings, onExtension, saveSetting, type Settings } from '../settings-sync';

const REAL: Settings = { enabled: true, defaultStrategy: 'concise', defaultTone: null, lowTokenEnabled: false, noFluff: true, siteMemory: true, autocompleteEnabled: false };
type Sent = { type: string; id: string; key?: string; value?: unknown };
let sent: Sent[];
const answer = (data: object, origin = location.origin, source: Window | null = window) => window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
beforeEach(() => { vi.useFakeTimers(); sent = []; vi.spyOn(window, 'postMessage').mockImplementation(((m: Sent) => { sent.push(m); }) as never); });
afterEach(() => { vi.useRealTimers(); });
const later = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

it('gets the real settings from the extension', async () => {
  const got = askSettings(); await later();
  answer({ type: 'PROMPTPRO_SETTINGS', id: sent[0].id, settings: REAL });
  expect(await got).toEqual(REAL);
});

it('without an extension, or with an old one, there is no answer after a second', async () => {
  const got = askSettings(); await later(1000);
  expect(await got).toBeNull();
});

it('an answer for another question, from elsewhere or without its shape is ignored', async () => {
  const got = askSettings(); await later();
  const { id } = sent[0];
  answer({ type: 'PROMPTPRO_SETTINGS', id: 'other', settings: REAL });
  answer({ type: 'PROMPTPRO_SETTINGS', id, settings: REAL }, 'https://evil.example');
  answer({ type: 'PROMPTPRO_SETTINGS', id, settings: REAL }, location.origin, null);
  answer({ type: 'PROMPTPRO_SETTINGS', id, settings: { enabled: 'yes' } });
  await later(1000);
  expect(await got).toBeNull();
});

it('a change is stored once the extension says so, and only that one is sent', async () => {
  const got = saveSetting('defaultTone', 'formal'); await later();
  expect(sent).toEqual([{ type: 'PROMPTPRO_SET_SETTING', id: expect.any(String), key: 'defaultTone', value: 'formal' }]);
  answer({ type: 'PROMPTPRO_SETTING_SAVED', id: sent[0].id, ok: true });
  expect(await got).toBe(true);
  const bad = saveSetting('enabled', false); await later();
  answer({ type: 'PROMPTPRO_SETTING_SAVED', id: sent[1].id, ok: false });
  expect(await bad).toBe(false);
  const slow = saveSetting('enabled', false); await later(3000); // the extension had to wake up first
  answer({ type: 'PROMPTPRO_SETTING_SAVED', id: sent[2].id, ok: true });
  expect(await slow).toBe(true);
  const silent = saveSetting('enabled', false); await later(5000);
  expect(await silent).toBe(false);
});

it('quick changes go one after another, so the last one stays', async () => {
  const all = [saveSetting('noFluff', false), saveSetting('noFluff', true)]; await later();
  expect(sent).toHaveLength(1);
  answer({ type: 'PROMPTPRO_SETTING_SAVED', id: sent[0].id, ok: true }); await later();
  expect(sent.map((s) => s.value)).toEqual([false, true]);
  answer({ type: 'PROMPTPRO_SETTING_SAVED', id: sent[1].id, ok: true });
  expect(await Promise.all(all)).toEqual([true, true]);
});

it('hears when the extension’s part of the page is there', () => {
  const tell = vi.fn();
  const stop = onExtension(tell);
  answer({ type: 'PROMPTPRO_READY' }, 'https://evil.example');
  answer({ type: 'OTHER' });
  expect(tell).not.toHaveBeenCalled();
  answer({ type: 'PROMPTPRO_READY' });
  expect(tell).toHaveBeenCalledTimes(1);
  stop();
  answer({ type: 'PROMPTPRO_READY' });
  expect(tell).toHaveBeenCalledTimes(1);
});
