import { useEffect, useRef } from 'react';
import type { Block } from './chrome';

/** Text from a page, on its way to the form. See background/web-clip.js */
export interface Clip { id: string; text: string; cut: boolean; title: string; source: NonNullable<Block['source']>; windowId: number; at: number }
/** The panel may have been closed, or the welcome is still open. After this the user has moved on. */
const FRESH_MS = 10 * 60 * 1000;

/** Hands over what was sent to this window's panel, once, as soon as it is `ready`. */
export function useClip(ready: boolean, show: (clip: Clip) => void) {
  const latest = useRef(show);
  useEffect(() => { latest.current = show; });
  useEffect(() => {
    if (!ready) return;
    let gone = false;
    const last = { id: '' };
    const look = async () => {
      const [{ webClip: clip }, { id: windowId }] = await Promise.all([chrome.storage.session.get('webClip') as Promise<{ webClip?: Clip }>, chrome.windows.getCurrent()]);
      if (gone || !clip || clip.windowId !== windowId || clip.id === last.id) return;
      last.id = clip.id;
      await chrome.storage.session.remove('webClip');
      if (Date.now() - clip.at < FRESH_MS) latest.current(clip);
    };
    const changed = (changes: object, area: string) => { if (area === 'session' && 'webClip' in changes) void look(); };
    chrome.storage.onChanged.addListener(changed);
    void look();
    return () => { gone = true; chrome.storage.onChanged.removeListener(changed); };
  }, [ready]);
}
