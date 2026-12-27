import { useCallback, useEffect, useRef } from 'react';
import { useToast } from '../ui/Toast';
import { ask, type Answer } from './chrome';
import { useStore } from './store';

export interface Removed { id: string; title?: string; text: string }

/**
 * Deletes, with Undo. The service worker hides the item in every window, waits until Undo is over, and sends it.
 * Answers false when it was refused and everything is as before.
 */
export function useDelete() {
  const { account } = useStore();
  const toast = useToast();
  const forAccount = account?.id ?? null;
  return useCallback(async (kind: 'prompt' | 'upgrade' | 'note', items: Removed[], label: string) => {
    const res = await ask<Answer<{ key: string }>>('DELETE_LATER', { kind, items, forAccount });
    if (!res.ok) { toast("Couldn't delete. Try again.", undefined, 'bad'); return false; }
    toast(label, async () => {
      const undone = await ask('UNDO_DELETE', { key: res.key, forAccount });
      if (!undone.ok) toast('Too late to undo', undefined, 'bad');
    });
    return true;
  }, [forAccount, toast]);
}

/** The account refused a delete that Undo was over for: the item is back, and we say why. */
export function useRefused() {
  const { pendingDeletes, account } = useStore();
  const toast = useToast();
  const said = useRef(new Set<string>());
  useEffect(() => {
    for (const { key, state } of pendingDeletes) {
      if (state !== 'refused' || said.current.has(key)) continue;
      said.current.add(key);
      toast("Couldn't delete. Check your connection and try again.", undefined, 'bad');
      void ask('UNDO_DELETE', { key, forAccount: account?.id ?? null }); // nobody has to hear it twice
    }
  }, [pendingDeletes, account, toast]);
}
