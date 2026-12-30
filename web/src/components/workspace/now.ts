import { useSyncExternalStore } from 'react';

let now = 0;
let timer: ReturnType<typeof setTimeout>;
const all = new Set<() => void>();

function renew() {
  now = Date.now();
  clearTimeout(timer);
  timer = setTimeout(renew, new Date(now).setHours(24, 0, 0, 0) - now + 50);
  for (const tell of all) tell();
}
const shown = () => { if (!document.hidden) renew(); };
function follow(tell: () => void) {
  all.add(tell);
  if (all.size === 1) { renew(); document.addEventListener('visibilitychange', shown); }
  return () => {
    all.delete(tell);
    if (!all.size) { clearTimeout(timer); document.removeEventListener('visibilitychange', shown); }
  };
}

/**
 * The time, for everything that depends on the user's own clock and time zone. Null on the server, which runs in UTC,
 * and in the first drawing: keep the place empty at its final size. New at midnight and when the tab is shown again.
 */
export const useNow = (): number | null => useSyncExternalStore(follow, () => now || (now = Date.now()), () => null);
