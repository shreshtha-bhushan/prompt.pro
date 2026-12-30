import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Answer } from './chrome';
import { useStore } from './store';

/** What content/panel-bridge.js says about the page */
export interface PageState { site: SiteId; hasBox: boolean; text: string; score: number; notes: 'none' | 'add' | 'update' | 'added' }
export type SiteId = 'chatgpt' | 'claude' | 'gemini' | 'grok';
export const SITES: Record<SiteId, string> = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', grok: 'Grok' };
const HOSTS: Record<string, SiteId> = { 'chatgpt.com': 'chatgpt', 'chat.openai.com': 'chatgpt', 'claude.ai': 'claude', 'gemini.google.com': 'gemini', 'grok.com': 'grok' };

export function siteOf(url: string | undefined): SiteId | null {
  try { const { protocol, hostname } = new URL(url ?? ''); return protocol === 'https:' ? HOSTS[hostname] ?? null : null; } catch { return null; }
}

interface Open {
  /** 'reload': the chat was open before the extension was installed or updated, so our code is not in it. */
  state: 'none' | 'reload' | 'ready';
  tabId: number | null;
  url: string;
  site: SiteId | null;
  page: PageState | null;
}
export interface Chat extends Open {
  loading: boolean;
  /** Asks the open chat, or a tab that is named. Never throws. */
  send: <T = object>(type: string, payload?: object, tabId?: number) => Promise<Answer<T>>;
}

const NONE: Open = { state: 'none', tabId: null, url: '', site: null, page: null };
const NO_PAGE = { ok: false, code: 'NO_PAGE' } as const;
/** A page that has just loaded can take a moment to get our code. */
const TRY_AGAIN_MS = [500, 1500];

const Context = createContext<Chat>({ ...NONE, loading: true, send: async () => NO_PAGE });
const Elsewhere = createContext<ReadonlySet<number> | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open & { loading: boolean }>({ ...NONE, loading: true });
  /** Tabs of the other windows. Their upgrades are shown there. `null` until they are known. */
  const [elsewhere, setElsewhere] = useState<ReadonlySet<number> | null>(null);

  useEffect(() => {
    let windowId = -1;
    let port: chrome.runtime.Port | null = null;
    let at: { tabId: number; sawLoading: boolean } | null = null;
    let asked = 0;
    let again: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const drop = () => { const old = port; port = null; clearTimeout(again); old?.disconnect(); };

    function connect(tab: Open & { tabId: number }, tries = 0) {
      drop();
      let heard = false;
      const mine = (port = chrome.tabs.connect(tab.tabId, { name: 'promptpro-panel', frameId: 0 }));
      mine.onMessage.addListener((page: PageState) => {
        if (port !== mine) return; // a late word from the tab before
        heard = true;
        setOpen((now) => ({ ...now, ...tab, url: now.tabId === tab.tabId ? now.url : tab.url, state: 'ready', page, loading: false }));
      });
      mine.onDisconnect.addListener(() => {
        void chrome.runtime.lastError; // read, so that Chrome does not report it
        if (port !== mine) return;
        port = null;
        // The page went away, or it never had our code
        if (heard || at?.sawLoading) setOpen({ ...tab, state: tries < TRY_AGAIN_MS.length ? 'ready' : 'reload', page: null, loading: false });
        else setOpen({ ...tab, state: 'reload', page: null, loading: false });
        if (tries < TRY_AGAIN_MS.length) again = setTimeout(() => connect(tab, tries + 1), TRY_AGAIN_MS[tries]);
      });
    }

    async function look() {
      const mine = ++asked;
      const [tab] = await chrome.tabs.query({ active: true, windowId }).catch(() => []);
      if (closed || mine !== asked) return;
      const site = siteOf(tab?.url);
      const url = tab?.url ?? '';
      if (tab?.id === undefined || !site) {
        drop();
        at = null;
        return setOpen({ ...NONE, tabId: tab?.id ?? null, url, loading: false });
      }
      const sameTab = at?.tabId === tab.id;
      if (!sameTab) at = { tabId: tab.id, sawLoading: false };
      const next = { state: 'ready' as const, tabId: tab.id, url, site, page: null };
      // A new address without a new page: the port is still good
      if (sameTab && port) return setOpen((now) => (now.url === url ? now : { ...now, url }));
      if (tab.status === 'loading') {
        drop();
        at!.sawLoading = true;
        return setOpen({ ...next, loading: false });
      }
      if (!sameTab) setOpen({ ...next, loading: false });
      connect(next);
    }

    const activated = (info: { windowId: number }) => { if (info.windowId === windowId) void look(); };
    const updated = (tabId: number, change: { status?: string; url?: string }) => { if (tabId === at?.tabId ? change.status || change.url : change.url || change.status === 'complete') void look(); };
    const put = (id: number, tabWindow: number) => setElsewhere((now) => {
      if (!now || now.has(id) === (tabWindow !== windowId)) return now;
      const next = new Set(now);
      if (tabWindow === windowId) next.delete(id); else next.add(id);
      return next;
    });
    const attached = (id: number, { newWindowId }: { newWindowId: number }) => { put(id, newWindowId); void look(); };
    const detached = (id: number, { oldWindowId }: { oldWindowId: number }) => { if (oldWindowId === windowId) put(id, -1); void look(); };
    const created = (tab: chrome.tabs.Tab) => { if (tab.id !== undefined) put(tab.id, tab.windowId); };
    const again2 = () => void look();

    chrome.windows.getCurrent().then(async (own) => {
      if (closed || own.id === undefined) return;
      windowId = own.id;
      chrome.tabs.onActivated.addListener(activated);
      chrome.tabs.onUpdated.addListener(updated);
      chrome.tabs.onAttached.addListener(attached);
      chrome.tabs.onDetached.addListener(detached);
      chrome.tabs.onCreated.addListener(created);
      chrome.tabs.onRemoved.addListener(again2);
      chrome.windows.onFocusChanged.addListener(again2);
      void look();
      const all = await chrome.tabs.query({});
      if (!closed) setElsewhere(new Set(all.filter((t) => t.windowId !== windowId).map((t) => t.id!)));
    });

    return () => {
      closed = true;
      drop();
      chrome.tabs.onActivated.removeListener(activated);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onAttached.removeListener(attached);
      chrome.tabs.onDetached.removeListener(detached);
      chrome.tabs.onCreated.removeListener(created);
      chrome.tabs.onRemoved.removeListener(again2);
      chrome.windows.onFocusChanged.removeListener(again2);
    };
  }, []);

  const here = open.state === 'ready' ? open.tabId : null;
  const send = useCallback(async (type: string, payload: object = {}, tabId?: number) => {
    const to = tabId ?? here;
    if (to === null) return NO_PAGE;
    try { return (await chrome.tabs.sendMessage(to, { type, ...payload }, { frameId: 0 })) ?? NO_PAGE; } catch { return NO_PAGE; }
  }, [here]) as Chat['send'];
  const chat = useMemo(() => ({ ...open, send }), [open, send]);
  return <Context value={chat}><Elsewhere value={elsewhere}>{children}</Elsewhere></Context>;
}

export const useChat = () => useContext(Context);

/** The upgrades of this window. A tab takes its upgrade along; one whose tab was closed stays where it was. */
export function useOwnUpgrades() {
  const elsewhere = useContext(Elsewhere);
  const { upgrades } = useStore();
  return useMemo(() => (elsewhere ? upgrades.filter((u) => u.tabId === null || !elsewhere.has(u.tabId)) : []), [upgrades, elsewhere]);
}
