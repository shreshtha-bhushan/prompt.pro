import { useCallback } from 'react';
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
