import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SITES, useChat, type SiteId } from './chat';
import { ask } from './chrome';
import { useStore } from './store';

const LIMIT_MS = 10 * 60 * 1000;

interface SigningIn {
  /** What this window shows over everything else */
  state: 'waiting' | 'late' | null;
  start: () => void;
  cancel: () => void;
  /** The chat that was open when the sign-in started. Until the user is back there. */
  back: { site: SiteId; go: () => void } | null;
  /** Counts the sign-ins that succeeded while this window waited. */
  done: number;
}
const Context = createContext<SigningIn>({ state: null, start: () => {}, cancel: () => {}, back: null, done: 0 });
export const useSignIn = () => useContext(Context);

/**
 * Waiting for the website to sign the user in. The service worker keeps who waits (`signIn`); here is what this window
 * makes of it. When it is over, the account in the store says whether it worked.
 */
export function SignInProvider({ children }: { children: ReactNode }) {
  const { signIn, account, expired, firstUse } = useStore();
  const { tabId, site } = useChat();
  const [windowId, setWindowId] = useState<number | null>(null);
  const [overdue, setOverdue] = useState(0); // the start of the one that took too long
  const [from, setFrom] = useState<{ tabId: number; site: SiteId } | null>(null);
  const [back, setBack] = useState<typeof from>(null);
  const [done, setDone] = useState(0);
  const busy = useRef(false);

  useEffect(() => { void chrome.windows.getCurrent().then((w) => setWindowId(w.id ?? null)); }, []);

  // A new user has nothing else to look at. For the others, only the window that asked.
  const here = signIn && (signIn.windowId === windowId || !firstUse.welcomed) ? signIn : null;
  const startedAt = here?.state === 'waiting' ? here.startedAt : null;
  // The worker may be stopped, so the clock is watched here too
  useEffect(() => {
    if (startedAt === null) return;
    const timer = setTimeout(() => setOverdue(startedAt), Math.max(0, startedAt + LIMIT_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [startedAt]);
  const state = !here ? null : here.state === 'late' || here.startedAt === overdue ? 'late' : 'waiting';

  // Who was signed in when the waiting began, to tell success from Cancel
  const who = account && !expired ? account.id : null;
  const [before, setBefore] = useState<{ who: string | null } | null>(null);
  if (state && !before) setBefore({ who });
  if (!state && before) {
    setBefore(null);
    // After Cancel it is kept: the next try may start from the website's tab
    if (who && who !== before.who) { setDone(done + 1); setBack(from); setFrom(null); }
  }

  // Back there by themselves, or the tab is closed
  if (back && back.tabId === tabId) setBack(null);
  useEffect(() => {
    if (!back) return;
    const closed = (id: number) => { if (id === back.tabId) setBack(null); };
    chrome.tabs.onRemoved.addListener(closed);
    void chrome.tabs.get(back.tabId).catch(() => closed(back.tabId));
    return () => chrome.tabs.onRemoved.removeListener(closed);
  }, [back]);

  const start = useCallback(() => {
    if (busy.current || windowId === null) return;
    busy.current = true;
    if (tabId !== null && site) setFrom({ tabId, site });
    void ask('START_SIGN_IN', { windowId, backTo: site ? tabId : null }).finally(() => { busy.current = false; });
  }, [windowId, tabId, site]);
  const cancel = useCallback(() => { void ask('CANCEL_SIGN_IN'); }, []);

  const value = useMemo<SigningIn>(() => ({
    state, start, cancel, done,
    back: back && { site: back.site, go: () => { void chrome.tabs.update(back.tabId, { active: true }); } }
  }), [state, start, cancel, done, back]);
  return <Context value={value}>{children}</Context>;
}

/** "Back to ChatGPT", after signing in on our website */
export const backLabel = (site: SiteId) => `Back to ${SITES[site]}`;
