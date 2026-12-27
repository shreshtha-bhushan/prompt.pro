import { ask, type Settings, type Strategy } from './chrome';
import type { SiteId } from './chat';

/** Saves one after another: each reads what the one before it wrote. */
let last: Promise<unknown> = Promise.resolve();

/** With a site, and "Remember each site" on, a strategy or tone is also kept for that site, as the chat does. */
export function saveSettings(updates: Partial<Settings>, site?: SiteId | null) {
  last = last.then(async () => {
    let payload = updates;
    if (site && (updates.defaultStrategy !== undefined || updates.defaultTone !== undefined)) {
      const { settings = {} } = (await chrome.storage.local.get(['settings'])) as { settings?: Partial<Settings> };
      if (settings.siteMemory !== false) payload = { ...updates, sites: { ...settings.sites, [site]: { ...settings.sites?.[site], ...(updates as object) } } };
    }
    await ask('UPDATE_SETTINGS', payload);
  }).catch(() => {});
  return last;
}

export const TONES = ['Professional', 'Casual', 'Humorous', 'Formal', 'Academic', 'Creative', 'Technical', 'Direct'];

const sayTone = (tone: string | null | undefined) => (!tone || tone === 'none' ? 'professional' : tone);
/** What an upgrade uses on this site */
export function choicesFor(settings: Settings, site: SiteId | null): { strategy: Strategy; tone: string } {
  const own = settings.siteMemory && site ? settings.sites?.[site] : undefined;
  return { strategy: own?.defaultStrategy ?? settings.defaultStrategy, tone: sayTone(own?.defaultTone !== undefined ? own.defaultTone : settings.defaultTone) };
}

export const STRATEGIES: { value: Strategy; label: string; emoji: string; about: string }[] = [
  { value: 'enhance', label: 'Enhance', emoji: '🚀', about: 'Clearer, with better structure.' },
  { value: 'elaborate', label: 'Elaborate', emoji: '📝', about: 'Adds detail, steps and examples.' },
  { value: 'concise', label: 'Concise', emoji: '⚡', about: 'Says the same in fewer words.' }
];
