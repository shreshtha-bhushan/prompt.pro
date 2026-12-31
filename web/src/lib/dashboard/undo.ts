'use client';
import { useCallback, useSyncExternalStore } from 'react';
import { useToast } from '@/ui/Toast';

/** A little longer than the message with Undo can be seen */
const WAIT_MS = 6200;
const NONE: ReadonlySet<string> = new Set();

// Outside the page: a delete that waits outlives a change of page. A tab that closes takes it along, and nothing is deleted.
let hidden = NONE;
const all = new Set<() => void>();
const follow = (tell: () => void) => { all.add(tell); return () => { all.delete(tell); }; };
function change(id: string, away: boolean) {
  const next = new Set(hidden);
  if (away) next.add(id); else next.delete(id);
  hidden = next;
  for (const tell of all) tell();
}

/** Deletes with Undo. The row is hidden at once, and `remove` runs when Undo is over. When that fails, the row is back and the user is told. */
export function useUndoDelete({ remove }: { remove: (id: string) => Promise<boolean> }) {
  const toast = useToast();
  const now = useSyncExternalStore(follow, () => hidden, () => NONE);
  /** `name`: what it is, such as "Upgrade" */
  const del = useCallback((id: string, name: string) => {
    if (hidden.has(id)) return;
    change(id, true);
    let sent = false;
    const timer = setTimeout(async () => {
      sent = true;
      if (await remove(id).catch(() => false)) return;
      change(id, false);
      toast('Couldn’t delete it. Check your connection and try again.', undefined, 'bad');
    }, WAIT_MS);
    toast(`${name} deleted`, () => {
      if (sent) return toast('Too late to undo', undefined, 'bad');
      clearTimeout(timer);
      change(id, false);
    });
  }, [remove, toast]);
  return { hidden: now, del };
}
