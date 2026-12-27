import { useChat } from '../lib/chat';
import { useToast } from '../ui/Toast';
import { useOnce } from './parts';

/** Puts the notes in the chat's message, and takes them out again. The page says when they are there. */
export function useNotes() {
  const { send } = useChat();
  const toast = useToast();
  const add = useOnce(async () => { if (!(await send('PANEL_ADD_NOTES')).ok) toast("Couldn't add the notes. Check your message box.", undefined, 'bad'); });
  const remove = useOnce(async () => { if (!(await send('PANEL_REMOVE_NOTES')).ok) toast("Couldn't remove the notes. Delete them from your message.", undefined, 'bad'); });
  return { add, remove };
}
