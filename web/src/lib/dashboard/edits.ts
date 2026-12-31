'use client';
import { useMemo, useSyncExternalStore } from 'react';
import { keep } from './kept';
import type { Kind } from './library';
import { switchStore } from './note-switches';

/** Words that are not saved yet. `base` is the text that the change began with. */
export interface Draft { title: string; content: string; base: string }
const store = keep<Record<string, Draft>>('edits', 'sessionStorage', {});

/** Unsaved words, kept over a reload of this tab */
export function useEdits(userId: string, kind: Kind) {
  const all = useSyncExternalStore(store.follow, () => store.read(userId), () => store.empty);
  return useMemo(() => {
    const key = (id: string) => `${kind}:${id}`;
    return {
      get: (id: string): Draft | null => all[key(id)] ?? null,
      /** Also what was typed since this was drawn */
      latest: (id: string): Draft | null => store.read(userId)[key(id)] ?? null,
      set: (id: string, draft: Draft) => store.write(userId, { ...store.read(userId), [key(id)]: draft }),
      clear: (id: string) => { const { [key(id)]: gone, ...rest } = store.read(userId); if (gone) store.write(userId, rest); },
    };
  }, [all, userId, kind]);
}
export const useSwitches = (userId: string) => useSyncExternalStore(switchStore.follow, () => switchStore.read(userId), () => switchStore.empty);
