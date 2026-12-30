'use client';
import { usePathname } from 'next/navigation';
import { createContext, use, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SidebarData } from '@/lib/sidebar-data';

type Numbers = SidebarData | null;
interface Value { first: Promise<Numbers>; newer?: Numbers; refresh: () => void }
const Context = createContext<Value>({ first: Promise.resolve(null), refresh: () => {} });

/** The numbers beside the pages. They come with the page, and again after each change of page. Newer ones from the server always win. */
export function SidebarDataProvider({ first, children }: { first: Promise<Numbers>; children: ReactNode }) {
  const pathname = usePathname();
  const [update, setUpdate] = useState<{ replaces: Promise<Numbers>; data: Numbers }>();
  const latest = useRef(first);
  const request = useRef<AbortController>(undefined);
  const shownFor = useRef(pathname);
  useEffect(() => { latest.current = first; }, [first]);

  const refresh = useCallback(() => {
    const replaces = latest.current;
    request.current?.abort();
    const { signal } = (request.current = new AbortController());
    fetch('/api/sidebar', { signal })
      .then((answer) => (answer.ok ? answer.json() : null))
      .then((data) => { if (data) setUpdate({ replaces, data }); })
      .catch(() => {}); // no connection, or a newer question: the numbers stay
  }, []);
  useEffect(() => {
    if (shownFor.current === pathname) return;
    shownFor.current = pathname;
    refresh();
  }, [pathname, refresh]);
  useEffect(() => () => request.current?.abort(), []);

  const value = useMemo(() => ({ first, newer: update?.replaces === first ? update.data : undefined, refresh }), [first, update, refresh]);
  return <Context value={value}>{children}</Context>;
}

/** Waits for the numbers: use it inside `Suspense`. Null when they could not be read. */
export function useSidebarData(): Numbers {
  const { first, newer } = useContext(Context);
  return newer !== undefined ? newer : use(first);
}
/** The same without waiting: undefined until they are there. */
export function useNumbersLater(): Numbers | undefined {
  const { first, newer } = useContext(Context);
  const [got, setGot] = useState<{ of: Promise<Numbers>; data: Numbers }>();
  useEffect(() => {
    let stale = false;
    first.then((data) => { if (!stale) setGot({ of: first, data }); }, () => {});
    return () => { stale = true; };
  }, [first]);
  return newer !== undefined ? newer : got?.data; // the last ones, until newer ones are there
}
/** Asks for the numbers again, for example after something was saved or deleted. */
export const useRefreshNumbers = () => useContext(Context).refresh;
