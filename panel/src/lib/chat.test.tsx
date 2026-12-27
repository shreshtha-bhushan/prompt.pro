import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChatProvider, useChat, useOwnUpgrades } from './chat';
import { StoreProvider } from './store';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from '../test/chrome';

async function open(options: Parameters<typeof fakeChrome>[0]) {
  const c = fakeChrome(options);
  const hook = renderHook(() => ({ chat: useChat(), upgrades: useOwnUpgrades() }), {
    wrapper: ({ children }) => <StoreProvider><ChatProvider>{children}</ChatProvider></StoreProvider>
  });
  await c.settle();
  return { c, get now() { return hook.result.current.chat; }, get upgrades() { return hook.result.current.upgrades.map((u) => u.id); }, close: () => hook.unmount() };
}
const two = () => [
  { id: 1, windowId: 1, active: true, url: CHAT_URL, page: chatPage({ text: 'one' }) },
  { id: 2, windowId: 1, active: false, url: 'https://claude.ai/chat/2', page: chatPage({ site: 'claude', text: 'two' }) }
];

describe('useChat', () => {
  it('says what the open chat says', async () => {
    const panel = await open({ page: chatPage({ text: 'hello', score: 40 }) });
    expect(panel.now).toMatchObject({ state: 'ready', tabId: 1, page: { site: 'chatgpt', text: 'hello', score: 40 } });
    await panel.c.say({ text: 'hello you' });
    expect(panel.now.page?.text).toBe('hello you');
  });

  it('is none on another site', async () => {
    const panel = await open({ page: null });
    expect(panel.now).toMatchObject({ state: 'none', page: null });
  });

  it('asks for a reload when the chat was open before the extension', async () => {
    const panel = await open({ page: 'refuses' });
    expect(panel.now).toMatchObject({ state: 'reload', page: null });
  });

  it('waits while the chat is still loading, then connects', async () => {
    const panel = await open({ tabs: [{ id: 1, windowId: 1, active: true, url: CHAT_URL, status: 'loading' }] });
    expect(panel.now).toMatchObject({ state: 'ready', page: null });
    await panel.c.navigate(1, { status: 'complete', page: chatPage({ text: 'here' }) });
    expect(panel.now).toMatchObject({ state: 'ready', page: { text: 'here' } });
  });

  it('closes the old port on a tab change and ignores its late messages', async () => {
    const panel = await open({ tabs: two() });
    await panel.c.activate(2);
    expect(panel.now).toMatchObject({ tabId: 2, page: { site: 'claude', text: 'two' } });
    expect(panel.c.live(1)).toBe(0);
    await panel.c.say({ text: 'late' }, 1, { late: true });
    expect(panel.now.page?.text).toBe('two');
  });

  it('keeps one port when the address changes without a new page', async () => {
    const panel = await open({ page: chatPage() });
    await panel.c.navigate(1, { url: 'https://chatgpt.com/c/two' });
    expect(panel.c.live(1)).toBe(1);
    expect(panel.now.state).toBe('ready');
  });

  it('lets go of the port when the panel closes', async () => {
    const panel = await open({ page: chatPage() });
    panel.close();
    expect(panel.c.live(1)).toBe(0);
  });

  it('sends to the open chat, and says so when nobody is there', async () => {
    const panel = await open({ page: chatPage(), answers: { PANEL_READ: { ok: true, text: 'hi' } } });
    expect(await panel.now.send('PANEL_READ')).toEqual({ ok: true, text: 'hi' });
    await panel.c.navigate(1, { url: 'https://example.com/', status: 'complete', page: undefined });
    expect(await panel.now.send('PANEL_READ')).toMatchObject({ ok: false, code: 'NO_PAGE' });
  });

  it('[R] follows only its own window, and a moved tab takes its upgrade along', async () => {
    const tabs = () => [
      { id: 1, windowId: 1, active: true, url: CHAT_URL, page: chatPage({ text: 'in one' }) },
      { id: 2, windowId: 2, active: true, url: 'https://claude.ai/chat/2', page: chatPage({ site: 'claude', text: 'in two' }) },
      { id: 3, windowId: 1, active: false, url: 'https://example.com/' }
    ];
    const upgrades = [1, 2].map((tabId) => ({ id: `u${tabId}`, owner: 'user_a', tabId, state: 'sent', text: 'x', startedAt: 1 }));
    const first = await open({ tabs: tabs(), windowId: 1, store: signedIn({ upgrades }) });
    expect(first.now.page?.text).toBe('in one');
    expect(first.upgrades).toEqual(['u1']);
    await first.c.moveTab(1, 2);
    expect(first.now).toMatchObject({ state: 'none', tabId: 3 });
    expect(first.upgrades).toEqual([]);
    first.close();

    const second = await open({ tabs: tabs(), windowId: 2, store: signedIn({ upgrades }) });
    expect(second.now.page?.text).toBe('in two');
    expect(second.upgrades).toEqual(['u2']);
    await second.c.moveTab(1, 2);
    expect(second.now.page?.text).toBe('in one');
    expect(second.upgrades).toEqual(['u1', 'u2']);
  });

  it('keeps an upgrade whose tab was closed in the window it was in', async () => {
    const upgrades = [{ id: 'u1', owner: 'user_a', tabId: 1, state: 'sent', text: 'x', startedAt: 1 }];
    const panel = await open({ tabs: two(), store: signedIn({ upgrades }) });
    await panel.c.closeTab(1);
    expect(panel.upgrades).toEqual(['u1']);
  });
});
