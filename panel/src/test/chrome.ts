import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { PageState } from '../lib/chat';

type Listener = (...args: any[]) => void;
type Answer = unknown | ((payload: any) => unknown);

function event() {
  const listeners = new Set<Listener>();
  return {
    addListener: (f: Listener) => { listeners.add(f); },
    removeListener: (f: Listener) => { listeners.delete(f); },
    emit: (...args: unknown[]) => { for (const f of [...listeners]) f(...args); },
    get size() { return listeners.size; }
  };
}

export interface FakeTab { id: number; windowId: number; active: boolean; url: string; status?: string; page?: PageState | 'refuses' }

export const chatPage = (more: Partial<PageState> = {}): PageState => ({ site: 'chatgpt', hasBox: true, text: '', score: 0, notes: 'add', ...more });

interface Options {
  store?: Record<string, any>;
  /** What the chat in tab 1 says. `null` for a tab that is not a chat, 'refuses' for one without our code. */
  page?: PageState | 'refuses' | null;
  /** Answers of the service worker and of the chat page, by message type */
  answers?: Record<string, Answer>;
  tabs?: FakeTab[];
  windowId?: number;
}

export const CHAT_URL = 'https://chatgpt.com/c/one';

/** A Chrome with storage, tabs and a service worker. Every component test uses it. */
export function fakeChrome({ store = {}, page = chatPage(), answers = {}, tabs, windowId = 1 }: Options = {}) {
  const data = structuredClone(store);
  const session: Record<string, any> = {};
  const list: FakeTab[] = tabs ?? [{ id: 1, windowId, active: true, url: page ? CHAT_URL : 'https://example.com/', page: page ?? undefined }];
  const sent: { type: string; payload: any }[] = [];
  const told: { tabId: number; message: any }[] = [];
  const ports = new Map<number, { alive: boolean; onMessage: ReturnType<typeof event>; onDisconnect: ReturnType<typeof event> }[]>();
  const opened: string[] = [];
  const events = {
    changed: event(), activated: event(), updated: event(), removed: event(), attached: event(), detached: event(), created: event(), focused: event()
  };
  let nextTab = 100;

  const answer = async (type: string, payload: any) => {
    if (!Object.hasOwn(answers, type)) return { ok: true };
    const a = answers[type];
    return typeof a === 'function' ? a(payload) : a;
  };
  const write = (changes: Record<string, any>) => {
    const changed: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
    for (const [key, value] of Object.entries(changes)) {
      if (JSON.stringify(data[key]) === JSON.stringify(value)) continue;
      changed[key] = { oldValue: data[key], newValue: structuredClone(value) };
      if (value === undefined) delete data[key];
      else data[key] = structuredClone(value);
    }
    if (Object.keys(changed).length) events.changed.emit(changed, 'local');
  };
  const find = (id: number) => list.find((t) => t.id === id);

  const api = {
    runtime: {
      lastError: undefined as { message: string } | undefined,
      getURL: (path: string) => `chrome-extension://panel/${path}`,
      sendMessage: async (message: { type: string; payload: any }) => {
        sent.push(structuredClone(message));
        return answer(message.type, message.payload);
      }
    },
    storage: {
      local: {
        get: async (keys?: string[]) => structuredClone(keys ? Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])) : data),
        set: async (changes: Record<string, any>) => write(changes),
        remove: async (keys: string | string[]) => write(Object.fromEntries([keys].flat().map((k) => [k, undefined])))
      },
      session: {
        get: async (key: string) => structuredClone(key in session ? { [key]: session[key] } : {}),
        set: async (changes: Record<string, any>) => { Object.assign(session, structuredClone(changes)); events.changed.emit(Object.fromEntries(Object.entries(changes).map(([k, newValue]) => [k, { newValue }])), 'session'); },
        remove: async (key: string) => { delete session[key]; events.changed.emit({ [key]: {} }, 'session'); }
      },
      onChanged: events.changed
    },
    windows: { getCurrent: async () => ({ id: windowId }), update: vi.fn(async () => ({})), onFocusChanged: events.focused },
    tabs: {
      query: async (q: { active?: boolean; windowId?: number }) => structuredClone(
        list.filter((t) => (q.active === undefined || t.active === q.active) && (q.windowId === undefined || t.windowId === q.windowId))
          .map(({ page: _page, ...tab }) => tab)
      ),
      get: async (id: number) => { const tab = find(id); if (!tab) throw new Error('No tab with id'); return structuredClone({ ...tab, page: undefined }); },
      update: vi.fn(async (id: number, change: Partial<FakeTab>) => { if (change.active) activate(id); }),
      reload: vi.fn(async () => {}),
      create: async ({ url }: { url: string }) => { opened.push(url); return { id: nextTab++, url }; },
      connect: (id: number) => {
        const port = { alive: true, onMessage: event(), onDisconnect: event() };
        const state = find(id)?.page;
        const gone = !state || state === 'refuses';
        queueMicrotask(() => {
          if (!port.alive) return;
          if (!gone) return port.onMessage.emit(structuredClone(state));
          port.alive = false;
          api.runtime.lastError = { message: 'Could not establish connection. Receiving end does not exist.' };
          port.onDisconnect.emit(port);
          api.runtime.lastError = undefined;
        });
        if (!gone) ports.set(id, [...(ports.get(id) ?? []), port]);
        return { ...port, name: 'promptpro-panel', disconnect: () => { port.alive = false; } };
      },
      sendMessage: async (id: number, message: any) => {
        const tab = find(id);
        if (!tab?.page || tab.page === 'refuses') throw new Error('Receiving end does not exist.');
        told.push({ tabId: id, message: structuredClone(message) });
        return answer(message.type, message);
      },
      onActivated: events.activated, onUpdated: events.updated, onRemoved: events.removed, onAttached: events.attached, onDetached: events.detached, onCreated: events.created
    }
  };
  vi.stubGlobal('chrome', api);

  const settle = () => new Promise((r) => { setTimeout(r, 0); });
  const during = (f: () => void) => act(async () => { f(); await settle(); });
  function activate(id: number) {
    const tab = find(id)!;
    for (const t of list) if (t.windowId === tab.windowId) t.active = t === tab;
    events.activated.emit({ tabId: id, windowId: tab.windowId });
  }

  return {
    api, data, session, sent, told, opened, answers, tabs: list, events,
    /** Messages of one kind to the service worker, or to the page */
    asked: (type: string) => sent.filter((m) => m.type === type).map((m) => m.payload),
    toldPage: (type: string) => told.filter((m) => m.message.type === type).map((m) => m.message),
    /** The worker, the website or another window changed what is stored. */
    store: (changes: Record<string, any>) => during(() => write(changes)),
    /** The chat page says something, on every port or on the ones the panel has left. */
    say: (state: Partial<PageState>, tabId = 1, { late = false } = {}) => during(() => {
      const tab = find(tabId)!;
      tab.page = { ...(tab.page as PageState), ...state };
      for (const port of ports.get(tabId) ?? []) if (port.alive || late) port.onMessage.emit(structuredClone(tab.page));
    }),
    live: (tabId: number) => (ports.get(tabId) ?? []).filter((p) => p.alive).length,
    activate: (id: number) => during(() => activate(id)),
    navigate: (id: number, change: Partial<FakeTab>) => during(() => {
      const tab = Object.assign(find(id)!, change);
      for (const port of ports.get(id) ?? []) if (port.alive && change.status) { port.alive = false; port.onDisconnect.emit(port); }
      events.updated.emit(id, { url: change.url, status: change.status }, structuredClone({ ...tab, page: undefined }));
    }),
    closeTab: (id: number) => during(() => { list.splice(list.indexOf(find(id)!), 1); events.removed.emit(id, {}); }),
    moveTab: (id: number, to: number) => during(() => {
      const tab = find(id)!;
      const from = tab.windowId;
      events.detached.emit(id, { oldWindowId: from });
      tab.windowId = to;
      for (const t of list) if (t.windowId === to) t.active = t === tab;
      const next = list.find((t) => t.windowId === from);
      if (next && !list.some((t) => t.windowId === from && t.active)) next.active = true;
      events.attached.emit(id, { newWindowId: to });
      events.activated.emit({ tabId: id, windowId: to });
      if (next) events.activated.emit({ tabId: next.id, windowId: from });
    }),
    settle: () => during(() => {})
  };
}

export const ACCOUNT = { token: 'token-a', user: { id: 'user_a', email: 'asha@example.test', name: 'Asha Rao', picture: '' }, apiBase: 'https://app.promptpro.one' };

/** What the service worker keeps for a signed-in account on Plus. */
export function signedIn(more: Record<string, any> = {}, id = 'user_a') {
  return {
    authSession: { ...ACCOUNT, user: { ...ACCOUNT.user, id } },
    entitlementSnapshot: {
      owner: id, tier: 'plus', creditsBalance: 342, monthlyCredits: 500, creditsResetAt: new Date(Date.now() + 12 * 864e5).toISOString(),
      allowedModes: ['quick', 'advanced'], isAdmin: false, limits: { contextBlocks: 50, savedPrompts: 250 }
    },
    contextMeta: { ownerId: id, checkedAt: Date.now(), failed: false },
    projects: [{ id: 'p1', name: 'PromptPro' }, { id: 'p2', name: 'Harbor Studio' }],
    currentProjectId: 'p1',
    promptDb: { history: [], library: [], contextBlocks: [], historyLimit: 50 },
    syncStatus: { state: 'synced', at: Date.now() },
    ...more
  };
}
