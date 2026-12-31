import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';

/** What the window knows about its size */
export const Room = createContext({ pane: true, phone: false });
/** `pane`: there is room for a third pane. `phone`: the panel's bottom bar is there in place of the sidebar. */
export const useRoom = () => useContext(Room);
/** A 1100 px window with the sidebar */
export const PANE_PX = 844;

const PHONE = '(max-width:767px)';
const followPhone = (tell: () => void) => {
  const media = matchMedia(PHONE);
  media.addEventListener('change', tell);
  return () => media.removeEventListener('change', tell);
};
export const usePhone = () => useSyncExternalStore(followPhone, () => matchMedia(PHONE).matches, () => false);

const never = () => () => {};
/** "Ctrl K", or "⌘K" on Apple's computers. The server can't know, and says Ctrl. */
export function useShortcut() {
  const mac = useSyncExternalStore(never, () => /Mac|iP/.test(navigator.platform), () => false);
  return (key: string) => (mac ? `⌘${key}` : `Ctrl ${key}`);
}

const KEY = 'promptpro_sidebar';
let kept: boolean | undefined; // where storage is blocked, it lasts as long as the page
const all = new Set<() => void>();
function isOpen() {
  try { kept = localStorage.getItem(KEY) !== 'hidden'; } catch { kept ??= true; }
  return kept;
}
function followSidebar(tell: () => void) {
  all.add(tell);
  addEventListener('storage', tell);
  return () => { all.delete(tell); removeEventListener('storage', tell); };
}

/** The sidebar, open or hidden. Remembered in this browser. */
export function useSidebar() {
  const open = useSyncExternalStore(followSidebar, isOpen, () => true);
  const toggle = useCallback(() => {
    kept = !isOpen();
    try { if (kept) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'hidden'); } catch { /* see above */ }
    for (const tell of all) tell();
  }, []);
  return { open, toggle };
}
