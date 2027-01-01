'use client';
import { useCallback } from 'react';
import { trackEvent } from '@/lib/posthog';
import { savePrompt, unsavePrompt } from '@/lib/dashboard/save-prompt';
import { saveErrorMessage } from '@/lib/library-notes';
import { useToast } from '@/ui/Toast';
import { useRefreshNumbers } from './data';
import { useDb } from './db';

/** Saves a text to the Library with Undo. `mark` hears whether it is there. Answers whether it worked. */
export function useSaveToLibrary() {
  const { db, userId } = useDb();
  const toast = useToast();
  const refresh = useRefreshNumbers();
  return useCallback(async (title: string, text: string, mark: (on: boolean) => void) => {
    const answer = await savePrompt(db, userId, title, text).catch(() => ({ state: 'failed' as const }));
    if (answer.state === 'failed') { toast('Couldn’t save it. Check your connection and try again.', undefined, 'bad'); return false; }
    if (answer.state === 'full') { toast(saveErrorMessage({ message: 'PLAN_LIMIT' }, ''), undefined, 'bad'); return false; }
    mark(true);
    if (answer.state === 'there') toast('Already in your Library');
    else trackEvent('prompt_saved', { source: 'dashboard' });
    if (answer.state === 'saved') toast('Saved to Library', async () => {
      if (!(await unsavePrompt(db, userId, answer.id).catch(() => false))) return toast('Couldn’t undo it. It is still in your Library.', undefined, 'bad');
      mark(false);
      refresh();
    });
    refresh();
    return true;
  }, [db, userId, toast, refresh]);
}
