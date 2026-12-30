/** Messages to the service worker, and the shapes of what it stores. */

export interface Refusal { ok: false; code: string; message?: string }
export type Answer<T = object> = ({ ok: true } & T) | Refusal;

export const OFFLINE: Refusal = { ok: false, code: 'OFFLINE', message: "Couldn't reach PromptPro. Check your connection." };

/** Asks the service worker. Never throws: a closed worker, or no answer, is OFFLINE. */
export async function ask<T = Answer>(type: string, payload: object = {}): Promise<T> {
  try {
    return ((await chrome.runtime.sendMessage({ type, payload })) ?? OFFLINE) as T;
  } catch {
    return OFFLINE as T;
  }
}

export type Mode = 'quick' | 'advanced' | 'max';
export type Tier = 'free' | 'plus' | 'max' | 'admin';
export type Strategy = 'enhance' | 'concise' | 'elaborate';

export interface Account { id: string; name: string; username: string; email: string; picture: string }
export interface Project { id: string; name: string }
export interface Block { id: string; title: string; content: string; projectId?: string | null; active?: boolean; createdAt?: string | number; pending?: boolean; kind?: 'rules' | null; source?: { site?: string; url?: string | null } | null }
export interface Upgraded { id: string; text: string; originalText?: string; score?: number; scoreBefore?: number; site?: string; strategy?: string; timestamp: number; owner?: string | null }
export interface Prompt { id: string; title: string; text: string; tags?: string[]; owner?: string | null }
export interface PendingDelete { key: string; owner: string | null; kind: 'prompt' | 'upgrade' | 'note'; state: string; dueAt: number }

export interface Plan {
  /** False until the account has told us its plan */
  known: boolean;
  tier: Tier;
  isAdmin: boolean;
  creditsBalance: number;
  monthlyCredits: number;
  creditsResetAt: string | null;
  allowedModes: Mode[];
  limits: Record<string, number | null> | null;
}

export interface Settings {
  defaultStrategy: Strategy;
  defaultTone: string | null;
  showScoreBadge: boolean;
  noFluff: boolean;
  lowTokenEnabled: boolean;
  siteMemory: boolean;
  openrouterEnabled: boolean;
  autocompleteEnabled: boolean;
  sites?: Record<string, { defaultStrategy?: Strategy; defaultTone?: string }>;
}

/** Someone waits for the website to sign them in. See background/sign-in.js */
export interface SignIn { state: 'waiting' | 'late'; tabId: number; windowId: number; backTo: number | null; startedAt: number }

/** An upgrade the service worker keeps until its result has been used. See background/upgrades.js */
export interface RunningUpgrade {
  id: string;
  owner: string | null;
  tabId: number | null;
  url?: string;
  siteId?: string;
  projectId?: string | null;
  projectName?: string;
  blocks?: { title: string; content: string }[];
  text: string;
  strategy?: Strategy;
  tone?: string | null;
  mode?: Mode;
  basic?: boolean;
  /** A quick change of an earlier result, and the message it all began with */
  change?: string | null;
  original?: string | null;
  cost?: number;
  /** The notes are in the message already, above the user's words */
  attached?: boolean;
  state: 'ready' | 'sent' | 'done' | 'failed' | 'lost';
  /** The user stopped waiting for it */
  left?: boolean;
  startedAt: number;
  result?: { rewritten: string; score: { before: number; after: number }; contextUsed: string[] };
  error?: { code: string; message: string; status?: number };
}
