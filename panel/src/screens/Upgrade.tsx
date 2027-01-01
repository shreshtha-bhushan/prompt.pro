import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useChat, useOwnUpgrades } from '../lib/chat';
import { ask, type Answer, type Block, type RunningUpgrade } from '../lib/chrome';
import { count } from '@ui/lib/format';
import { useGo, type UpgradeChoices } from '../lib/go';
import { useLater, useOnline } from '@ui/lib/hooks';
import { MODES } from '@ui/lib/modes';
import { planAfter } from '../lib/plans';
import { sound } from '@ui/lib/sound';
import { useStore } from '../lib/store';
import { siteIn, useWrite, type Place } from '../lib/write';
import { flyStar } from '@ui/fly';
import { Mark } from '@ui/icons';
import { Reveal } from '@ui/Reveal';
import { LogoShader } from '@ui/logo-shader';
import { StateButton } from '@ui/StateButton';
import { Status, type State } from '@ui/Status';
import { Page, usePage } from '@ui/surfaces';
import { useToast } from '@ui/Toast';
import { ResultView, strategyName, withoutDirective } from './Result';

/** What the page follows. Everything about the upgrade itself is stored by the service worker. */
interface Followed {
  id: string | null;
  /** A quick change of that result, on its way */
  changeId: string | null;
  /** What was chosen, to show before anything is stored */
  choices: UpgradeChoices | null;
  /** Nobody waits here any more */
  over: boolean;
}
type Job = ReturnType<typeof makeJob>;
function makeJob(first: Partial<Followed>) {
  let now: Followed = { id: null, changeId: null, choices: null, over: false, ...first };
  const listeners = new Set<() => void>();
  return {
    get: () => now,
    set: (more: Partial<Followed>) => { now = { ...now, ...more }; for (const tell of listeners) tell(); },
    on: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; }
  };
}

const running = (u: RunningUpgrade | undefined) => !u || u.state === 'ready' || u.state === 'sent';
const messageOf = (u: RunningUpgrade) => u.original ?? u.text;
/** What an upgrade was started with, to start another like it */
const startedWith = ({ tabId, url, siteId, projectId, projectName, blocks, text, strategy, tone, mode, basic, change, original, attached }: RunningUpgrade) =>
  ({ tabId, url, siteId, projectId, projectName, blocks, text, strategy, tone, mode, basic, change, original, attached });

type Begin = (job: Job, choices: object, as?: 'id' | 'changeId') => Promise<Answer<{ id: string }>>;

const WAKE_MS = 15 * 1000;
/** Starts upgrades, and shows the one of this window that someone is waiting for, also after the panel was closed. */
export function useUpgrades() {
  const { upgrades, account, project, loading } = useStore();
  const own = useOwnUpgrades();
  const chat = useChat();
  const page = usePage();
  const toast = useToast();
  const forAccount = account?.id ?? null;
  const stored = useRef(upgrades);
  stored.current = upgrades;
  /** Shown here already, or being started here */
  const seen = useRef(new Set<string>());
  const starting = useRef(0);

  const leave = useCallback(async (id: string) => {
    const cost = stored.current.find((u) => u.id === id)?.cost ?? 0;
    const res = await ask<Answer<{ sent: boolean; cost: number }>>('LEAVE_UPGRADE', { id, forAccount });
    const uses = res.ok ? (res.sent ? res.cost : 0) : cost;
    toast(uses ? `Still finishing. This may use ${count(uses, 'credit')}.` : 'Stopped.', undefined, 'plain');
  }, [forAccount, toast]);
  // Chrome stops a quiet service worker, for example while the computer sleeps. A message starts it, and it goes on by itself.
  const waiting = upgrades.some((u) => u.state === 'ready' || u.state === 'sent');
  useEffect(() => {
    if (!waiting) return;
    const wake = () => { if (!document.hidden) void ask('RESUME_UPGRADES'); };
    const timer = setInterval(wake, WAKE_MS);
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', wake); };
  }, [waiting]);
  const drop = useCallback((id: string) => { void ask('CLOSE_UPGRADE', { id, forAccount }); }, [forAccount]);

  const begin = useCallback<Begin>(async (job, choices, as = 'id') => {
    starting.current += 1;
    const res = await ask<Answer<{ id: string }>>('START_UPGRADE', { ...choices, forAccount });
    starting.current -= 1;
    if (!res.ok) return res;
    seen.current.add(res.id);
    if (job.get().over) void leave(res.id); else job.set({ [as]: res.id });
    return res;
  }, [forAccount, leave]);

  const show = useCallback((job: Job, started: Promise<unknown> | null = null) => {
    let asked = false;
    void started?.then(() => { asked = true; });
    page.open(<UpgradePage job={job} begin={begin} drop={drop} />, () => {
      const { id, changeId, over } = job.get();
      if (over) return;
      job.set({ over: true });
      const find = (one: string | null) => stored.current.find((u) => u.id === one);
      if (id === null) { if (!asked) toast('Stopped.', undefined, 'plain'); return; }
      if (running(find(id))) void leave(id); else drop(id);
      if (changeId) { if (running(find(changeId))) void leave(changeId); else drop(changeId); }
    });
  }, [begin, drop, leave, page, toast]);

  // One that was started before the panel closed, or that came along with its tab
  useEffect(() => {
    if (loading || page.isOpen || starting.current) return;
    const open = own.filter((u) => !u.left && !seen.current.has(u.id)).sort((a, b) => a.startedAt - b.startedAt);
    const last = open.at(-1);
    if (!last) return;
    const base = last.change && last.state !== 'done' ? open.findLast((u) => u !== last && u.state === 'done' && messageOf(u) === messageOf(last)) : undefined;
    for (const u of open) {
      seen.current.add(u.id);
      if (u !== last && u !== base && !running(u)) drop(u.id); // its result is in History
    }
    show(makeJob(base ? { id: base.id, changeId: last.id } : { id: last.id }));
  }, [own, loading, page.isOpen, drop, show]);

  /** Reads the message again, so that what is sent is what is in the box now */
  return useCallback(async (choices: UpgradeChoices) => {
    const job = makeJob({ choices });
    const { tabId, site, send } = chat;
    const stop = (why: string) => {
      if (job.get().over) return;
      job.set({ over: true });
      page.close();
      toast(why, undefined, 'bad');
    };
    const reading = send<{ text: string; blocks: Block[]; attached: boolean; url: string }>('PANEL_READ');
    show(job, reading);
    const read = await reading;
    if (job.get().over) return;
    if (!read.ok) return stop("Couldn't read your message. Reload the page and try again.");
    if (!read.text.trim()) return stop('Write a message first.');
    const res = await begin(job, {
      tabId, url: read.url, siteId: site, projectId: project?.id ?? null, projectName: project?.name ?? '', blocks: read.blocks, attached: read.attached, text: read.text, ...choices
    });
    if (!res.ok) stop(res.message ?? "Couldn't start the upgrade. Try again.");
  }, [begin, chat, page, project, show, toast]);
}

interface PageProps { job: Job; begin: Begin; drop: (id: string) => void }

function UpgradePage({ job, begin, drop }: PageProps) {
  const { id, changeId, choices, over } = useSyncExternalStore(job.on, job.get);
  const { upgrades } = useStore();
  const page = usePage();
  const stored = upgrades.find((u) => u.id === id);
  // Closed here or in another window: the page keeps what it shows while it leaves
  const last = useRef<RunningUpgrade>(undefined);
  if (stored && !over) last.current = stored;
  const now = last.current?.id === id ? last.current : undefined;
  const vanished = !stored && !!now && running(now) && !over;
  useEffect(() => { if (vanished) { job.set({ over: true }); page.close(); } }, [vanished, job, page]);

  const waits = !now || running(now);
  const waited = useRef(false);
  const done = now?.state === 'done';
  useEffect(() => {
    if (waits) waited.current = true;
    else if (done && waited.current) { waited.current = false; sound.play('done'); }
  }, [waits, done]);

  if (!now || running(now)) return <Waiting choices={choices} upgrade={now} />;
  if (now.state !== 'done' || !now.result) return <Problem job={job} upgrade={now} begin={begin} drop={drop} />;
  return <Fresh job={job} upgrade={now} change={upgrades.find((u) => u.id === changeId)} begin={begin} drop={drop} />;
}

const FACT_MS = 1400;
/** What goes into it, one line at a time. These are facts, not progress. */
function Waiting({ choices, upgrade }: { choices: UpgradeChoices | null; upgrade?: RunningUpgrade }) {
  const [at, setAt] = useState(0);
  useEffect(() => { const timer = setInterval(() => setAt((n) => n + 1), FACT_MS); return () => clearInterval(timer); }, []);
  const { strategy, tone, mode, basic } = upgrade ?? choices ?? {};
  const facts = [basic ? 'Basic rewrite on this device' : `${strategyName(strategy)}, ${MODES[mode ?? 'quick'].name}, ${tone || 'professional'} tone`];
  const notes = upgrade?.blocks;
  if (notes) facts.push(!notes.length ? 'Without notes' : `With ${notes.length > 2 ? `${notes.length} notes from ${upgrade.projectName || 'General'}` : notes.map((n) => n.title).join(' and ')}`);
  return (
    <Page title="" busy behind={<LogoShader look="upgrade" />}>
      <p className="say"><span className="sweep" role="status">Upgrading your message</span><span className="fact"><Reveal key={at % facts.length} text={facts[at % facts.length]} /></span></p>
    </Page>
  );
}

type Step = 'plans' | 'signIn' | 'again' | 'basic';
/** What can be done about it. A basic rewrite is only ever offered. */
function waysOn(error: RunningUpgrade['error'], hasNextPlan: boolean): Step[] {
  if (error?.code === 'SIGNED_OUT') return ['signIn'];
  if (error?.status && [402, 403, 413].includes(error.status)) return hasNextPlan ? ['plans'] : ['basic'];
  if (error?.status === 429 || error?.code === 'NOT_SENT') return ['again'];
  return ['again', 'basic'];
}

function Problem({ job, upgrade, begin, drop }: { upgrade: RunningUpgrade } & PageProps) {
  const { plan } = useStore();
  const go = useGo();
  const page = usePage();
  const toast = useToast();
  const lost = upgrade.state === 'lost';
  // Until then our server has the result of this very upgrade, and does not charge for it again (background/upgrades.js)
  const freshFor = upgrade.error?.code === 'RESULT_GONE' ? 0 : upgrade.startedAt + 10 * 60 * 1000 - Date.now();
  const [, look] = useState(0);
  useEffect(() => {
    if (freshFor <= 0) return;
    const timer = setTimeout(() => look((n) => n + 1), freshFor);
    return () => clearTimeout(timer);
  }, [freshFor]);
  const uses = upgrade.cost ?? 0;
  const again = freshFor > 0 ? 'Try again looks for it once more. You won’t pay twice.' : `It may have used ${count(uses, 'credit')}. Trying again uses ${uses} more.`;
  const start = async (basic: boolean) => {
    const res = await begin(job, { ...startedWith(upgrade), basic });
    if (!res.ok) toast(res.message ?? "Couldn't start the upgrade. Try again.", undefined, 'bad');
    else if (res.id !== upgrade.id) drop(upgrade.id);
  };
  const steps: Record<Step, [string, () => void]> = {
    plans: ['See plans', () => go.plans(planAfter(plan.tier) ?? undefined)],
    signIn: ['Sign in', () => { page.close(); go.signIn(); }],
    again: ['Try again', () => void start(!!upgrade.basic)],
    basic: ['Use the basic rewrite', () => void start(true)]
  };
  const ways: Step[] = lost ? ['again'] : waysOn(upgrade.error, !!planAfter(plan.tier));
  return (
    <Page title="Upgrade">
      <div className="none" role="alert">
        <h2>{lost ? "We couldn't get this upgrade back" : "The upgrade didn't work"}</h2>
        <p>{lost ? (plan.isAdmin ? 'Your message is unchanged.' : `${again}${plan.known ? ` You have ${count(plan.creditsBalance, 'credit')}.` : ''}`) : upgrade.error?.message}</p>
        <div className="ways">{ways.map((way, i) => <button key={way} type="button" className={i ? 'ghost wide' : 'cta'} onClick={steps[way][1]}>{steps[way][0]}</button>)}</div>
      </div>
    </Page>
  );
}

/** `directive` is what a model is asked. Without AI there is no shorter version to be had. */
const QUICK: { key: string; label: string; directive: string; basic: boolean }[] = [
  { key: 'short', label: 'Shorter', directive: 'Make this prompt shorter. Keep every requirement.', basic: false },
  { key: 'steps', label: 'Step by step', directive: 'Ask for the answer as numbered steps.', basic: true },
  { key: 'format', label: 'Set a format', directive: 'State the output format: sections, length and layout.', basic: true },
  { key: 'expert', label: 'Expert role', directive: 'Open with the expert role the AI should take.', basic: true }
];
const REPLACED_MS = 620;

/** A result that was just made. It can be edited and changed until it goes into the chat. */
function Fresh({ job, upgrade, change, begin, drop }: { upgrade: RunningUpgrade; change?: RunningUpgrade } & PageProps) {
  const { plan, analytics } = useStore();
  const online = useOnline();
  const page = usePage();
  const go = useGo();
  const toast = useToast();
  const write = useWrite();
  const later = useLater();
  const [text, setText] = useState(() => (change ? withoutDirective(change.text) : upgrade.result!.rewritten));
  /** The quick changes in this text, and the text before each */
  const [steps, setSteps] = useState<{ key: string; before: string }[]>(() => (upgrade.change ? [{ key: upgrade.change, before: withoutDirective(upgrade.text) }] : []));
  const [pressed, setPressed] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ words: string; step?: Step } | null>(null);
  const [state, setState] = useState<State>('');
  const cost = upgrade.basic ? 0 : MODES[upgrade.mode ?? 'quick'].cost;
  const busy = pressed ?? (change && running(change) ? change.change ?? null : null);

  useEffect(() => {
    if (!change || running(change)) return;
    setPressed(null);
    if (change.state === 'done' && change.result) {
      setSteps((all) => [...all, { key: change.change!, before: withoutDirective(change.text) }]);
      setText(change.result.rewritten);
      job.set({ id: change.id, changeId: null });
      drop(upgrade.id);
    } else {
      setProblem({ words: change.error?.message || "The change didn't work. Try again.", step: waysOn(change.error, !!planAfter(plan.tier))[0] });
      job.set({ changeId: null });
      drop(change.id);
    }
  }, [change, drop, job, plan.tier, upgrade.id]);

  async function quick({ key, directive }: (typeof QUICK)[number]) {
    if (busy || state) return;
    setProblem(null);
    const at = steps.findIndex((s) => s.key === key);
    if (at >= 0) { // goes back to the text before it, which costs nothing
      const old = { steps, text };
      setText(steps[at].before);
      setSteps(steps.slice(0, at));
      return toast('Change removed', () => { setSteps(old.steps); setText(old.text); });
    }
    if (!text.trim()) return;
    if (cost && !online) return setProblem({ words: "You're offline. Changes with AI need a connection." });
    if (cost && plan.known && !plan.isAdmin && plan.creditsBalance < cost) return setProblem({ words: 'Not enough credits.', step: 'plans' });
    setPressed(key);
    const res = await begin(job, { ...startedWith(upgrade), text: `${text.trim()}\n\n[Refinement Directive: ${directive}]`, original: messageOf(upgrade), change: key }, 'changeId');
    if (res.ok) return;
    setPressed(null);
    setProblem({ words: res.message ?? "The change didn't work. Try again." });
  }

  const place: Place = { tabId: upgrade.tabId, url: upgrade.url ?? '', site: siteIn(upgrade) };
  const away = useRef(false);
  const replace = (from: HTMLElement) => write.fill(text, 'Replace message', (filled) => {
    if (away.current) return;
    away.current = true; // one press writes once
    let done = false;
    void write.put({
      place, text: filled, expected: messageOf(upgrade), label: 'Replace anyway', why: 'You wrote in the chat after this upgrade started. Replacing removes that.'
    }, async (written) => {
      done = away.current = true;
      if (analytics) void ask('TRACK_EVENT', { eventName: 'upgrade_used', properties: { site: place.site, source: 'panel', strategy: upgrade.strategy } });
      await flyStar(from);
      setState('ok');
      sound.play('done');
      later(() => { page.close(); toast('Message replaced', write.undo(place, written)); }, REPLACED_MS);
    }).finally(() => { away.current = done; });
  });

  const ways: Partial<Record<Step, [string, () => void]>> = { plans: ['See plans', () => go.plans()], signIn: ['Sign in', () => { page.close(); go.signIn(); }] };
  const way = problem?.step && ways[problem.step];
  const chips: ReactNode = <>
    <div className="chips" role="group" aria-label="Change it">
      {QUICK.filter((q) => cost || q.basic).map((q) => (
        <button key={q.key} type="button" aria-pressed={steps.some((s) => s.key === q.key)} aria-busy={busy === q.key || undefined} aria-disabled={(!!busy && busy !== q.key) || undefined} data-s={busy === q.key ? 'busy' : undefined} onClick={() => void quick(q)}>
          <span className="slot"><Status state="busy" size={16} /></span><span>{q.label}</span>
        </button>
      ))}
    </div>
    {problem ? <p className="why warn" role="alert">{problem.words} {way && <button type="button" className="link" onClick={way[1]}>{way[0]}</button>}</p>
      : <p className="why">{cost ? `Each change uses ${count(cost, 'credit')}.` : 'Changes are free on this device.'}</p>}
  </>;

  return (
    <ResultView
      fresh
      item={{ id: `h_${upgrade.id}`, text: upgrade.result!.rewritten, originalText: messageOf(upgrade), score: upgrade.result!.score.after, scoreBefore: upgrade.result!.score.before, site: upgrade.siteId, strategy: upgrade.strategy, timestamp: upgrade.startedAt }}
      text={text}
      onText={(now) => { setText(now); setSteps([]); }}
      wait={!!busy}
      notes={upgrade.blocks}
      tools={chips}
      main={() => <StateButton state={state} words={{ ok: 'Replaced' }} icon={<span className="go" aria-hidden="true"><Mark size={17} /></span>} disabled={!text.trim() || !!busy} onClick={replace}>Replace message</StateButton>}
    />
  );
}
