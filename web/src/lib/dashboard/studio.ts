'use client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { OptimizationMode } from '../plans';
import { failureText, type Failure } from './costs';
import { keep } from './kept';

export interface UpgradeBody { text: string; strategy: string; mode: OptimizationMode; tone: string; noFluff: boolean; lowTokenEnabled: boolean; site: string; contextBlocks?: { title: string; content: string }[] }
export interface Run {
  /** The server charges once for it, however often it is sent. It is also the id of the row in History. */
  requestId: string;
  sent: UpgradeBody;
  /** `asking`: the answer was lost, and we ask what became of it */
  state: 'running' | 'asking' | 'done' | 'failed' | 'unknown';
  /** The place of its notes */
  from: string;
  /** What of it was used, such as "2 notes and 3 rules" */
  uses?: string;
  result?: string;
  failure?: Failure;
  /** Whether it is in History. Missing until that is known. */
  logged?: boolean;
}
export interface StudioState {
  text: string;
  /** Null is General. Missing until someone chooses: then it is the project opened last. */
  projectId?: string | null;
  strategy: string;
  mode: OptimizationMode;
  tone: string;
  noFluff: boolean;
  lowToken: boolean;
  run: Run | null;
}
interface Tools { db: Pick<SupabaseClient, 'from'>; refresh: () => void }

const store = keep<StudioState>('studio', 'sessionStorage', { text: '', strategy: 'enhance', mode: 'quick', tone: 'professional', noFluff: true, lowToken: false, run: null });
const change = (userId: string, more: Partial<StudioState>) => store.write(userId, { ...store.read(userId), ...more });
export const isBusy = (run: Run | null) => run?.state === 'running' || run?.state === 'asking';

const ANSWER_MS = 45_000; // the server stops after 30 seconds
const ASK_MS = 3000;
const ASK_FOR_MS = 60_000;
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

type Outcome = { result: string } | { failure: Failure };
const textIn = (body: unknown) => { const text = (body as { rewritten?: unknown } | null)?.rewritten; return typeof text === 'string' ? text : null; };

/** Null: no answer came, or none that says how it went */
async function send(run: Run): Promise<Outcome | null> {
  const ended = new AbortController();
  const timer = setTimeout(() => ended.abort(), ANSWER_MS);
  try {
    const answer = await fetch('/api/upgrade', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-request-id': run.requestId }, body: JSON.stringify(run.sent), signal: ended.signal });
    const body = await answer.json();
    const result = textIn(body);
    if (answer.ok) return result === null ? null : { result };
    return !body?.code || body.code === 'REQUEST_IN_PROGRESS' ? null : { failure: { ...failureText(answer.status, body), code: body.code } };
  } catch { return null; } finally { clearTimeout(timer); }
}

/** What became of it. Asking costs nothing. */
async function look(run: Run): Promise<Outcome | null> {
  let missing = 0;
  for (const start = Date.now(); Date.now() - start < ASK_FOR_MS; await wait(ASK_MS)) {
    const answer = await fetch(`/api/upgrade?requestId=${run.requestId}`).catch(() => null);
    if (answer?.status === 401) return { failure: { ...failureText(401, { code: 'AUTH_REQUIRED' }), code: 'AUTH_REQUIRED' } };
    const now = answer?.ok ? await answer.json().catch(() => null) : null;
    if (now?.state === 'done') {
      const result = textIn(now.result);
      return result === null ? { failure: { ...failureText(409, { code: 'RESULT_GONE' }), code: 'RESULT_GONE' } } : { result };
    }
    if (now?.state === 'unknown' && ++missing > 1) return null; // the first time it may still be on its way there
  }
  return null;
}

/** Runs of this page. They go on while other pages are open. */
const live = new Set<string>();

async function follow(userId: string, run: Run, { db, refresh }: Tools, how: 'send' | 'look' | 'log') {
  if (live.has(run.requestId)) return;
  live.add(run.requestId);
  /** Someone may have started another one since */
  const tell = (more: Partial<Run>) => { const { run: shown } = store.read(userId); if (shown?.requestId === run.requestId) change(userId, { run: { ...shown, ...more } }); };
  try {
    let result = run.result;
    if (how !== 'log') {
      if (how === 'send') tell({ state: 'running', failure: undefined });
      let outcome = how === 'send' ? await send(run) : null;
      if (!outcome) { tell({ state: 'asking' }); outcome = await look(run); }
      if (!outcome || 'failure' in outcome) {
        tell(outcome ? { state: 'failed', failure: outcome.failure } : { state: 'unknown', failure: failureText(null, null) });
        return refresh();
      }
      result = outcome.result;
      tell({ state: 'done', result, logged: undefined });
    }
    const { site, strategy, tone, text } = run.sent;
    const error = await Promise.resolve(db.from('optimization_logs').insert({ id: run.requestId, user_id: userId, site, strategy, tone, original_prompt: text, upgraded_prompt: result })).then((a) => a.error, () => ({ code: '' }));
    tell({ logged: !error || error.code === '23505' }); // it is there already
    refresh();
  } finally { live.delete(run.requestId); }
}

/** Studio's text, settings and upgrade. They lie outside the page, so they outlive a change of page and a reload. */
export function useStudio(userId: string, tools: Tools) {
  const state = useSyncExternalStore(store.follow, () => store.read(userId), () => store.empty);
  const { db, refresh } = tools;
  const act = useMemo(() => {
    const now = () => store.read(userId);
    const go = (run: Run, how: 'send' | 'look' | 'log') => { void follow(userId, run, { db, refresh }, how); };
    return {
      set: (more: Partial<Omit<StudioState, 'run'>>) => change(userId, more),
      start(sent: UpgradeBody, from: string, uses: string) {
        if (isBusy(now().run)) return;
        const run: Run = { requestId: crypto.randomUUID(), sent, from, uses, state: 'running' };
        change(userId, { run });
        go(run, 'send');
      },
      /** The same id and the same words, so nobody pays twice */
      retry() { const { run } = now(); if (run && !isBusy(run) && run.state !== 'done') go(run, 'send'); },
      saveAgain() { const { run } = now(); if (run?.result !== undefined) go(run, 'log'); },
      /** Stops showing it. If it still runs, it goes on and ends up in History. */
      leave: () => change(userId, { run: null }),
      /** For Undo */
      restore(old: StudioState) { store.write(userId, old); act.resume(); },
      /** After a reload nobody follows it any more */
      resume() {
        const { run } = now();
        if (isBusy(run)) go(run!, 'look');
        else if (run?.state === 'done' && run.logged === undefined) go(run, 'log');
      },
    };
  }, [userId, db, refresh]);
  useEffect(() => act.resume(), [act]);
  return { ...state, ...act, now: () => store.read(userId) };
}
