import { useState, type ReactNode } from 'react';
import { SITES, useChat, type SiteId } from '../lib/chat';
import type { Mode } from '../lib/chrome';
import { upgradeCost } from '../lib/cost';
import { count, greeting, resets, shortDate } from '@ui/lib/format';
import { useGo } from '../lib/go';
import { useOnline, useSoon } from '@ui/lib/hooks';
import { MODES, MODE_KEYS } from '@ui/lib/modes';
import { PLANS, planWith } from '../lib/plans';
import { choicesFor, saveSettings } from '../lib/settings';
import { STRATEGIES } from '@ui/lib/strategies';
import { TONES } from '@ui/lib/tones';
import { blocksInUse, tally } from '../lib/shared';
import { backLabel, useSignIn } from '../lib/signIn';
import { useStore } from '../lib/store';
import { useWrite } from '../lib/write';
import { Collapse } from '@ui/Collapse';
import { Icon, type IconName } from '@ui/icons';
import { Menu } from '@ui/Menu';
import { ModeSlider } from '@ui/ModeSlider';
import { Segments } from '@ui/Segments';
import { LogoShader } from '@ui/logo-shader';
import { useSheet } from '@ui/surfaces';
import { useToast } from '@ui/Toast';
import { Swap } from '@ui/Swap';
import { Ticker } from '@ui/Ticker';
import { Reveal } from '@ui/Reveal';
import { SwitchRow } from '@ui/Switch';
import { useNotes } from './notes';
import { Bones } from './parts';
import { ProjectSheet } from './ProjectSheet';
import { ToneSheet } from './ToneSheet';

const EXAMPLE = 'write landing page copy for my scheduling tool';
const OPEN: Record<SiteId, string> = { chatgpt: 'https://chatgpt.com/', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app', grok: 'https://grok.com/' };

/** `active` is false while another tab or a page covers it. */
export function Home({ active }: { active: boolean }) {
  const store = useStore();
  const chat = useChat();
  const sheet = useSheet();
  const go = useGo();
  const online = useOnline();
  const { site, page } = chat;
  const text = page?.text.trim() ?? '';

  // Chosen as Home comes back on screen, and never while someone is looking at it
  const [small, setSmall] = useState(false);
  const [was, setWas] = useState(active);
  if (was !== active) {
    setWas(active);
    if (active) setSmall(text !== '');
  }

  const kept = choicesFor(store.settings, site);
  const [strategy, setStrategy] = useSoon(kept.strategy, site);
  const [tone, setTone] = useSoon(kept.tone, site);
  const [mode, setMode] = useSoon(store.mode);
  const [ai, setAi] = useSoon(store.settings.openrouterEnabled);
  const now = { ...store, mode, settings: { ...store.settings, openrouterEnabled: ai } };
  const cost = upgradeCost(now, online);
  const upgrade = (basic: boolean) => go.upgrade({ strategy, tone, mode, basic: basic || cost.kind === 'basic' });

  // The same name as on the dashboard, web/src/app/dashboard/page.tsx
  const { account } = store;
  const called = account ? account.username || account.name.trim().split(/\s+/)[0] || account.email.split('@')[0] : '';
  const first = called.charAt(0).toUpperCase() + called.slice(1);
  const waiting = store.loading || chat.loading;
  return <>
    <div className={`hero${small ? ' small' : ''}`}>
      <LogoShader look="home" ready={!waiting} active={active} />
      <h1>{store.loading ? <span style={{ visibility: 'hidden' }}>{greeting()}</span> : <>
        <Reveal text={`${greeting()}${first ? ',' : '.'}`} />{first && <><br /> <Reveal text={`${first}.`} from={2} /></>}
      </>}</h1>
      <p className="site">{!online ? <><span className="dot no" />Offline. Basic rewrites still work.</>
        : site ? <><span className={`dot${chat.state === 'reload' ? ' no' : ''}`} />{chat.state === 'reload' ? `${SITES[site]} needs a reload` : `Ready in ${SITES[site]}`}</>
          : !waiting && <><span className="dot no" />No supported chat in this tab</>}</p>
    </div>

    {waiting ? <Bones rows={2} /> : !site ? <Sites /> : chat.state === 'reload' ? <Reload /> : <Message text={text} cost={cost} mode={mode} onUpgrade={upgrade} />}

    <h2 className="lab">Strategy</h2>
    <Segments label="Strategy" value={strategy} options={STRATEGIES} onChange={(value) => { setStrategy(value); void saveSettings({ defaultStrategy: value }, site); }} />
    <p className="why">{STRATEGIES.find((s) => s.value === strategy)?.about}</p>

    <div className="grp" style={{ marginTop: 16 }}>
      {store.account ? <>
        <SwitchRow label="AI optimization" note={!online ? 'Back when you are online' : ai ? 'Rewrites with an AI model' : 'Basic rewrite on this device'} checked={ai} onChange={(on) => { setAi(on); void saveSettings({ openrouterEnabled: on }); }} />
        <Collapse open={ai && online}><ModeChoice mode={mode} onMode={(m) => { setMode(m); void chrome.storage.local.set({ selectedOptimizeMode: m }); }} /></Collapse>
      </> : !store.loading && (
        <div className="row"><span className="tx"><b>AI optimization</b><small>Needs a free account</small></span><button type="button" className="ghost sm" onClick={go.signIn}>Sign in</button></div>
      )}
      <button type="button" className="row" aria-haspopup="dialog" onClick={() => sheet.open('Tone', <ToneSheet tone={tone} onPick={(id) => { setTone(id); void saveSettings({ defaultTone: id }, site); }} />)}>
        <span className="tx"><b>Tone</b></span>
        <span className="val">{TONES.find((t) => t.toLowerCase() === tone) ?? tone}<Icon name="updown" size={15} /></span>
      </button>
    </div>
    {store.account && !store.expired && <CreditsRow />}
  </>;
}

function Sites() {
  const { back } = useSignIn();
  if (back) return (
    <div className="card msgc">
      <h2>You are signed in</h2>
      <button type="button" className="cta wide" onClick={back.go}>{backLabel(back.site)}</button>
    </div>
  );
  return (
    <div className="card msgc">
      <h2>Open a chat to start</h2>
      <div className="grp sites">
        {(Object.keys(OPEN) as SiteId[]).map((id) => (
          <button key={id} type="button" className="row" onClick={() => { void chrome.tabs.create({ url: OPEN[id] }); }}>
            <span className="tx"><b>{SITES[id]}</b></span><span className="ico"><Icon name="out" size={18} /></span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Our code gets into a page when the page loads. This one was open before PromptPro was installed or updated. */
function Reload() {
  const { tabId } = useChat();
  return (
    <div className="card msgc">
      <h2>Reload this page</h2>
      <p className="soft reload">PromptPro was installed or updated after you opened this chat. If you have started a message, copy it first.</p>
      <button type="button" className="cta wide" onClick={() => { void chrome.tabs.reload(tabId!); }}>Reload</button>
    </div>
  );
}

/** The message in the open chat, with the two things people do to it: add notes and upgrade. */
function Message({ text, cost, mode, onUpgrade }: { text: string; cost: ReturnType<typeof upgradeCost>; mode: Mode; onUpgrade: (basic: boolean) => void }) {
  const { project, blocks, plan, settings, firstUse } = useStore();
  const { site, page } = useChat();
  const go = useGo();
  const sheet = useSheet();
  const notes = useNotes();
  const place = project?.name ?? 'General';
  const { notes: some, rules, words } = tally(blocksInUse(blocks, project?.id ?? null));
  const n = some + rules;
  const box = page?.hasBox !== false;
  const [does, says, icon, size]: [() => void, string, IconName, number] =
    page?.notes === 'added' || (page?.notes === 'update' && !n) ? [notes.remove, 'Remove notes from your message', 'ok', 18]
      : page?.notes === 'update' ? [notes.add, 'Update the notes in your message', 'again', 17]
        : n ? [notes.add, `Add ${words} to your message`, 'plus', 18]
          : [() => go.tab('context'), 'Choose notes', 'next', 16];
  const back = resets(plan.creditsResetAt) ? `More on ${shortDate(plan.creditsResetAt!)}. ` : '';
  return (
    <section className="card msgc" aria-label="Your message">
      <div className="mh">
        <h2>Your message</h2>
        {text && settings.showScoreBadge && <span className="score">Score <b style={{ color: page!.score >= 80 ? 'var(--ok)' : 'var(--ink)' }}>{page!.score}</b></span>}
      </div>
      <p className={`draft${text ? '' : ' no'}`}>{text || (box ? `Write in ${SITES[site!]} and your message shows here.` : 'There is no message box on this page.')}</p>
      <div className="caps">
        <button type="button" aria-haspopup="dialog" aria-label={`Project: ${place}. Change project`} onClick={() => sheet.open('Projects', <ProjectSheet />)}>
          <Icon name="context" size={17} /><span>{place}</span><Icon name="updown" size={14} />
        </button>
        <small>{words || 'No notes on'}</small>
        <button type="button" className={page?.notes === 'added' ? 'in' : undefined} aria-label={says} title={says} disabled={!box && n > 0} onClick={does}><Icon name={icon} size={size} /></button>
      </div>
      {cost.kind !== 'none' ? (
        <button type="button" className="cta wide" disabled={!text} onClick={() => onUpgrade(false)}><span>Upgrade</span><small>{cost.kind === 'ai' ? <><Ticker value={cost.credits} /> {cost.credits === 1 ? 'credit' : 'credits'}</> : cost.label}</small></button>
      ) : cost.credits ? <>
        <button type="button" className="ghost wide" disabled={!text} onClick={() => onUpgrade(true)}>{cost.label}</button>
        <p className="why warn">{plan.creditsBalance > 0 ? `${MODES[mode].name} needs ${count(cost.credits, 'credit')} and you have ${plan.creditsBalance}.` : 'No credits left.'} {back}<button type="button" className="link" onClick={() => go.plans()}>See plans</button></p>
      </> : <>
        <button type="button" className="cta wide" onClick={go.signIn}>{cost.label}</button>
        <p className="why">Your session ended. <button type="button" className="link" disabled={!text} onClick={() => onUpgrade(true)}>Use the basic rewrite</button></p>
      </>}
      {box && !firstUse.upgraded && <Tip text={text} site={SITES[site!]} />}
    </section>
  );
}

/** What to do next, until the first upgrade has worked */
function Tip({ text, site }: { text: string; site: string }) {
  const { firstUse } = useStore();
  const write = useWrite();
  const toast = useToast();
  if (text) return (
    <p className="tip"><span>Press Upgrade. Your message changes only when you say so.</span>
      <button type="button" className="link" onClick={() => { void chrome.storage.local.set({ firstUse: { ...firstUse, upgraded: true } }); }}>Hide tip</button></p>
  );
  return (
    <p className="tip"><span>Write anything in {site}. No idea?</span>
      <button type="button" className="link" onClick={() => { void write.insert(EXAMPLE, (undo) => toast('Example added', undo)); }}>Use an example</button></p>
  );
}

/** The mode: a title that opens the list, and the slider. */
function ModeChoice({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }) {
  const { plan } = useStore();
  const sheet = useSheet();
  const [under, setUnder] = useState<Mode>(mode); // the finger
  const [hint, setHint] = useState('');
  const last = MODE_KEYS.filter((m) => plan.allowedModes.includes(m)).at(-1) ?? 'quick';
  const locked = (m: Mode) => MODE_KEYS.indexOf(m) > MODE_KEYS.indexOf(last);
  const needs = (m: Mode) => PLANS[planWith(m)].name;
  const needPlan = (m: Mode) => sheet.open(`${MODES[m].name} needs ${needs(m)}`, <LockedMode mode={m} />);
  return (
    <div className="modes">
      <Menu label="AI mode" items={MODE_KEYS.map((m) => ({
        key: m, title: MODES[m].name, note: MODES[m].about, emoji: MODES[m].emoji, checked: m === mode,
        value: locked(m) ? `${needs(m)} 🔒` : count(MODES[m].cost, 'credit'),
        onPick: () => (locked(m) ? needPlan(m) : onMode(m))
      }))} trigger={
        <button type="button" className="modeT" aria-label={`AI mode: ${MODES[mode].name}, ${count(MODES[mode].cost, 'credit')}. Choose from a list`}>
          <b><Swap text={MODES[under].name} /></b>
          <span><Swap text={locked(under) ? `needs ${needs(under)}` : count(MODES[under].cost, 'credit')} /></span>
          <Icon name="next" size={15} />
        </button>
      } />
      <ModeSlider value={mode} last={last} onChange={onMode} onShow={setUnder} onLocked={needPlan} onHint={(m) => setHint(`${MODES[m].name} needs the ${needs(m)} plan`)} />
      <span className="sr" aria-live="polite">{hint}</span>
    </div>
  );
}

function LockedMode({ mode }: { mode: Mode }) {
  const go = useGo();
  const sheet = useSheet();
  const need = planWith(mode);
  return <>
    <p className="soft">{MODES[mode].name} uses a stronger AI model and costs {count(MODES[mode].cost, 'credit')} per upgrade. {PLANS[need].name} includes it, with {PLANS[need].credits.toLocaleString('en')} credits a month.</p>
    <button type="button" className="cta wide" onClick={() => go.plans(need)}>See plans</button>
    <button type="button" className="ghost wide next" onClick={sheet.close}>Not now</button>
  </>;
}

const LOW = 0.1;
function CreditsRow() {
  const { plan } = useStore();
  const sheet = useSheet();
  if (!plan.known) return <div className="grp"><div className="row" role="status" aria-label="Loading credits"><div className="tx"><div className="bone" /></div></div></div>;
  const share = plan.monthlyCredits > 0 ? Math.min(1, Math.max(0, plan.creditsBalance / plan.monthlyCredits)) : 0;
  const when = resets(plan.creditsResetAt);
  return (
    <div className="grp">
      <button type="button" className="row credits" aria-haspopup="dialog" onClick={() => sheet.open('Credits', <CreditsSheet />)}>
        <span className="line">
          <b>{plan.isAdmin ? 'Unlimited credits' : <><Ticker value={plan.creditsBalance} /> of {plan.monthlyCredits.toLocaleString('en')} credits left</>}</b>
          {when && !plan.isAdmin && <span>Resets {when}</span>}
        </span>
        {!plan.isAdmin && <span className={`meter${share <= LOW ? ' low' : ''}`}><i style={{ transform: `scaleX(${share})` }} /></span>}
      </button>
    </div>
  );
}

export function CreditsSheet() {
  const { plan } = useStore();
  const go = useGo();
  const when = resets(plan.creditsResetAt);
  const line = (name: string, value: ReactNode) => <div className="row" key={name}><span className="tx"><b>{name}</b></span><span className="val">{value}</span></div>;
  return <>
    <div className="grp">
      {line('Left this month', plan.isAdmin ? 'Unlimited' : <><Ticker value={plan.creditsBalance} /> of {plan.monthlyCredits.toLocaleString('en')}</>)}
      {when && !plan.isAdmin && line('Resets', when[0].toUpperCase() + when.slice(1))}
    </div>
    <h3 className="day">What an upgrade costs</h3>
    <div className="grp">
      {MODE_KEYS.map((m) => line(MODES[m].name, count(MODES[m].cost, 'credit')))}
      {line('Basic rewrite', 'Free')}
    </div>
    <button type="button" className="ghost wide" style={{ marginTop: 14 }} onClick={() => go.plans()}>See plans</button>
  </>;
}
