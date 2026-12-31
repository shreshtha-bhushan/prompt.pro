/** The settings that lie in the extension (content/auth-sync.js answers). An extension without this never answers. */
export interface Settings { enabled: boolean; defaultStrategy: string; defaultTone: string | null; lowTokenEnabled: boolean; noFluff: boolean; siteMemory: boolean; autocompleteEnabled: boolean }

const WAIT_MS = 1000;
const STORE_MS = 5000; // its service worker may have to start first

function askExtension<T>(question: { type: string; key?: string; value?: unknown }, answerType: string, read: (data: Record<string, unknown>) => T | null, wait = WAIT_MS): Promise<T | null> {
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const end = (value: T | null) => { clearTimeout(timer); window.removeEventListener('message', hear); resolve(value); };
    const hear = ({ source, origin, data }: MessageEvent) => {
      if (source === window && origin === location.origin && data?.type === answerType && data.id === id) end(read(data));
    };
    const timer = setTimeout(end, wait, null);
    window.addEventListener('message', hear);
    window.postMessage({ ...question, id }, location.origin);
  });
}

const FLAGS = ['enabled', 'lowTokenEnabled', 'noFluff', 'siteMemory', 'autocompleteEnabled'] as const;
function toSettings(data: Record<string, unknown>): Settings | null {
  const s = data.settings as Settings | undefined;
  return s && FLAGS.every((name) => typeof s[name] === 'boolean') && typeof s.defaultStrategy === 'string' && (s.defaultTone === null || typeof s.defaultTone === 'string') ? s : null;
}

/** What is really set. Null: no extension here, or one that does not answer yet. */
export const askSettings = () => askExtension({ type: 'PROMPTPRO_GET_SETTINGS' }, 'PROMPTPRO_SETTINGS', toSettings);

/** Its part of this page can come after the page has asked. Then it says so. */
export function onExtension(tell: () => void) {
  const hear = ({ source, origin, data }: MessageEvent) => { if (source === window && origin === location.origin && data?.type === 'PROMPTPRO_READY') tell(); };
  window.addEventListener('message', hear);
  return () => window.removeEventListener('message', hear);
}

let last: Promise<unknown> = Promise.resolve();
/** Changes one, after those before it. True only when the extension said that it is stored. */
export function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<boolean> {
  const now = last.then(async () => (await askExtension({ type: 'PROMPTPRO_SET_SETTING', key, value }, 'PROMPTPRO_SETTING_SAVED', (data) => data.ok === true, STORE_MS)) ?? false);
  last = now;
  return now;
}
