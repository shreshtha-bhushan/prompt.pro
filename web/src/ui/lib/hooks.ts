import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const follow = (tell: () => void) => {
  addEventListener('online', tell);
  addEventListener('offline', tell);
  return () => { removeEventListener('online', tell); removeEventListener('offline', tell); };
};
export const useOnline = () => useSyncExternalStore(follow, () => navigator.onLine, () => true);

const HOLD_MS = 1500;
/**
 * Shows a choice at once, though it reaches storage a moment later. After that, storage is right: a change that was
 * refused goes back by itself. A new `key` drops it, for example another site.
 */
export function useSoon<T>(stored: T, key: unknown = null): [T, (value: T) => void] {
  const [soon, setSoon] = useState<{ value: T; key: unknown } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const set = useCallback((value: T) => {
    setSoon({ value, key });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSoon(null), HOLD_MS);
  }, [key]);
  return [soon && soon.key === key ? soon.value : stored, set];
}

/** Does something a moment later, unless the part is gone by then. */
export function useLater() {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback((run: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(run, ms); }, []);
}
