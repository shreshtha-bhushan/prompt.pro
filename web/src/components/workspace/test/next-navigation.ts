/** next/navigation for the tests of parts: the address is jsdom's own, and changing it draws again, as in Next.js. */
import { useMemo, useSyncExternalStore } from 'react';
import { vi } from 'vitest';

const changed = new Set<() => void>();
const tell = () => { for (const f of changed) f(); };
for (const name of ['pushState', 'replaceState'] as const) {
  const real = history[name].bind(history);
  history[name] = (...args) => { real(...args); tell(); };
}
addEventListener('popstate', tell);
const follow = (f: () => void) => { changed.add(f); return () => { changed.delete(f); }; };

export const go = (to: string) => history.pushState(null, '', to);
export const router = { push: vi.fn(go), replace: vi.fn((to: string) => history.replaceState(null, '', to)), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
export const useRouter = () => router;
export const usePathname = () => useSyncExternalStore(follow, () => location.pathname, () => '/dashboard');
export function useSearchParams() {
  const search = useSyncExternalStore(follow, () => location.search, () => '');
  return useMemo(() => new URLSearchParams(search), [search]);
}
