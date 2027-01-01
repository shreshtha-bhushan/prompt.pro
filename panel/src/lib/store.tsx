import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Account, Block, Mode, PendingDelete, Plan, Project, Prompt, RunningUpgrade, Settings, SignIn, Upgraded } from './chrome';

export interface Store {
  loading: boolean;
  account: Account | null;
  /** The session ended and the account has to sign in again */
  expired: boolean;
  /** Someone chose to go on without an account */
  guest: boolean;
  plan: Plan;
  settings: Settings;
  mode: Mode;
  history: Upgraded[];
  library: Prompt[];
  blocks: Block[];
  projects: Project[];
  project: Project | null;
  pendingDeletes: PendingDelete[];
  upgrades: RunningUpgrade[];
  signIn: SignIn | null;
  /** What a new user has done. The line about the first upgrade shows until `upgraded`. */
  firstUse: { welcomed: boolean; upgraded: boolean };
  /** When the account's upgrades of the last 13 weeks were. Null until our server sends it. */
  activity: number[] | null;
  sounds: boolean;
  /** Usage analytics are on */
  analytics: boolean;
  sync: { state: 'synced' | 'syncing' | 'error' | 'offline'; at: number } | null;
}

export const DEFAULT_SETTINGS: Settings = {
  defaultStrategy: 'enhance', defaultTone: null, showScoreBadge: true, noFluff: true, lowTokenEnabled: false,
  siteMemory: true, openrouterEnabled: true, autocompleteEnabled: false
};

const KEYS = [
  'authSession', 'authExpired', 'skipLogin', 'entitlementSnapshot', 'settings', 'selectedOptimizeMode', 'promptDb', 'projects',
  'currentProjectId', 'contextMeta', 'pendingDeletes', 'syncStatus', 'upgrades', 'signIn', 'firstUse',
  'activity', 'panelSounds', 'pp_analytics_opt_out'
];
const NO_PLAN: Plan = { known: false, tier: 'free', isAdmin: false, creditsBalance: 0, monthlyCredits: 0, creditsResetAt: null, allowedModes: ['quick', 'advanced'], limits: null };

type Owned = { owner?: string | null };
type Raw = Record<string, any>;

/** What is stored, as the signed-in account may see it. Nothing of another account gets past here. */
export function toStore(raw: Raw): Store {
  const user = raw.authSession?.token ? raw.authSession.user : null;
  const account: Account | null = user?.id ? { id: user.id, name: user.name ?? '', username: user.username ?? '', email: user.email ?? '', picture: user.picture ?? '' } : null;
  const id = account?.id ?? null;
  // Things made before signing in, or by an old version, have no owner. The account takes them over when it syncs.
  const visible = <T extends Owned>(list: T[] | undefined) => (list ?? []).filter((x) => x.owner == null || x.owner === id);
  const mine = <T extends Owned>(list: T[] | undefined) => (list ?? []).filter((x) => (x.owner ?? null) === id);

  const snapshot = raw.entitlementSnapshot;
  const plan: Plan = account && !raw.authExpired && snapshot && snapshot.owner === id ? { ...NO_PLAN, ...snapshot, known: true } : NO_PLAN;
  const allowed = plan.isAdmin ? (['quick', 'advanced', 'max'] as Mode[]) : plan.allowedModes;
  const contextIsOurs = (raw.contextMeta?.ownerId ?? null) === id;
  const known = !!account || !!raw.skipLogin; // from before there was a welcome
  const projects: Project[] = contextIsOurs ? raw.projects ?? [] : [];

  return {
    loading: false,
    account,
    expired: !!raw.authExpired,
    guest: !account && !!raw.skipLogin,
    plan: { ...plan, allowedModes: allowed },
    settings: { ...DEFAULT_SETTINGS, ...raw.settings },
    mode: allowed.includes(raw.selectedOptimizeMode) ? raw.selectedOptimizeMode : 'quick',
    history: visible(raw.promptDb?.history),
    library: visible(raw.promptDb?.library),
    blocks: contextIsOurs ? raw.promptDb?.contextBlocks ?? [] : [],
    projects,
    project: projects.find((p) => p.id === raw.currentProjectId) ?? null,
    pendingDeletes: mine(raw.pendingDeletes),
    upgrades: mine(raw.upgrades),
    signIn: raw.signIn ?? null,
    firstUse: raw.firstUse ?? { welcomed: known, upgraded: known },
    activity: id && raw.activity?.owner === id ? raw.activity.times : null,
    sounds: raw.panelSounds === true,
    analytics: raw.pp_analytics_opt_out !== true,
    sync: raw.syncStatus ?? null
  };
}

const Context = createContext<Store>({ ...toStore({}), loading: true });

export function StoreProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store>(() => ({ ...toStore({}), loading: true }));
  useEffect(() => {
    let raw: Raw | null = null;
    let early: Raw = {};
    let gone = false;
    const change = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      const next = Object.fromEntries(Object.entries(changes).filter(([key]) => KEYS.includes(key)).map(([key, c]) => [key, c.newValue]));
      if (!Object.keys(next).length) return;
      if (!raw) early = { ...early, ...next };
      else setStore(toStore((raw = { ...raw, ...next })));
    };
    chrome.storage.onChanged.addListener(change);
    chrome.storage.local.get(KEYS).then((stored) => {
      if (gone) return;
      raw = { ...stored, ...early };
      setStore(toStore(raw));
    });
    return () => { gone = true; chrome.storage.onChanged.removeListener(change); };
  }, []);
  return <Context value={store}>{children}</Context>;
}

export const useStore = () => useContext(Context);
