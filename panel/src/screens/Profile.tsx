import type { ReactNode } from 'react';
import { ask, type Settings } from '../lib/chrome';
import { ago, initials, listCounts, midnight } from '@ui/lib/format';
import { useGo } from '../lib/go';
import { PLANS, planName } from '../lib/plans';
import { saveSettings } from '../lib/settings';
import { isLimitReached, LONGEST_PROMPT, LONGEST_UPGRADE } from '../lib/shared';
import { sound } from '@ui/lib/sound';
import { useStore } from '../lib/store';
import { Activity } from '@ui/Activity';
import { Icon } from '@ui/icons';
import { Row } from '@ui/Row';
import { StateButton, useAction } from '@ui/StateButton';
import { Status } from '@ui/Status';
import { Page, usePage, useSheet } from '@ui/surfaces';
import { SwitchRow } from '@ui/Switch';
import { useToast } from '@ui/Toast';
import { CreditsSheet } from './Home';
import { syncAccount, Tell } from './parts';

/** An item the account has given an id. The service worker uses the same rule. */
const isUuid = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

type OnOff = { [K in keyof Settings]-?: Settings[K] extends boolean ? K : never }[keyof Settings];

export function Profile() {
  const { account, expired, plan, analytics, sounds } = useStore();
  const go = useGo();
  const page = usePage();
  const sheet = useSheet();
  const signIn = () => { page.close(); go.signIn(); };
  const keep = (changes: object) => { void chrome.storage.local.set(changes); };
  const out = <Icon name="out" size={18} />;
  return (
    <Page title="Profile">
      {account ? <>
        <Who face={initials(account.name || account.email)} name={account.name || account.email}>{plan.known ? `${planName(plan.tier)} plan` : account.name && account.email}</Who>
        {expired && <Tell />}
        <div className="grp">
          {!expired && <SyncRow />}
          <Row title="Account and billing" note="Opens your dashboard" end={<span className="ico">{out}</span>} onClick={() => { void ask('OPEN_ACCOUNT'); }} />
          {plan.known && <Row title="Plan" value={planName(plan.tier)} onClick={() => go.plans()} />}
          {plan.known && <Row title="Credits" value={plan.isAdmin ? 'Unlimited' : `${plan.creditsBalance.toLocaleString('en')} of ${plan.monthlyCredits.toLocaleString('en')}`} onClick={() => sheet.open('Credits', <CreditsSheet />)} />}
        </div>
      </> : <>
        <Who face={<Icon name="person" size={26} />} name="No account">Prompts and notes are saved on this device</Who>
        <button type="button" className="cta wide" onClick={signIn}>Sign in</button>
      </>}

      <Calendar />

      <h2 className="lab">Writing</h2>
      <div className="grp">
        <Preference name="autocompleteEnabled" label="Autocomplete" note="Suggests words as you type. Free AI models may keep this text and train on it." />
        <Preference name="noFluff" label="No filler" note="Removes words that add nothing." />
        <Preference name="lowTokenEnabled" label="Low token mode" note="Keeps upgraded prompts short." />
      </div>
      <h2 className="lab">In chats</h2>
      <div className="grp">
        <Preference name="siteMemory" label="Remember each site" note="Keeps a separate strategy and tone for each AI site." />
        <Preference name="showScoreBadge" label="Score badge" note="Shows the prompt score beside the message box." />
        <SwitchRow label="Sounds" note="Quiet ticks in this panel when you slide, switch and finish." checked={sounds} onChange={(on) => { sound.on = on; keep({ panelSounds: on }); }} />
      </div>
      <h2 className="lab">Privacy</h2>
      <div className="grp">
        <SwitchRow label="Usage analytics" note="Shares how you use PromptPro, to improve it." checked={analytics} onChange={(on) => keep({ pp_analytics_opt_out: !on })} />
        <Row title="Privacy policy" end={<span className="ico">{out}</span>} onClick={() => { void ask('OPEN_PRIVACY'); }} />
      </div>
      {account && <SignOut />}
    </Page>
  );
}

const Who = ({ face, name, children }: { face: ReactNode; name: string; children: ReactNode }) => (
  <div className="who"><span className="face" aria-hidden="true">{face}</span><div><b>{name}</b><span>{children}</span></div></div>
);

function Preference({ name, label, note }: { name: OnOff; label: string; note: string }) {
  const { settings } = useStore();
  return <SwitchRow label={label} note={note} checked={settings[name]} onChange={(on) => { void saveSettings({ [name]: on }); }} />;
}

function SyncRow() {
  const { sync, history, library, blocks, plan } = useStore();
  const [mine, run] = useAction(syncAccount);
  const state = mine || (sync?.state === 'syncing' ? 'busy' : '');
  const long = listCounts([[history.filter((h) => onlyHere(h) && h.text.length > LONGEST_UPGRADE).length, 'upgrade'], [library.filter((l) => onlyHere(l) && l.text.length > LONGEST_PROMPT).length, 'prompt']]);
  const kept = !long ? '' : /^1 \w+$/.test(long) ? `. ${long} is too long for your account and stays on this device.` : `. ${long} are too long for your account and stay on this device.`;
  // After a sync, what fits and is still only here was refused by the account
  const full = (kind: 'savedPrompts' | 'contextBlocks', all: object[]) => isLimitReached(plan.limits, kind, all.length);
  const refused = listCounts([
    [full('savedPrompts', library) ? library.filter((l) => onlyHere(l) && l.text.length <= LONGEST_PROMPT).length : 0, 'prompt'],
    [full('contextBlocks', blocks) ? blocks.filter((b) => b.pending).length : 0, 'note']
  ]);
  const noRoom = !refused ? '' : `${kept ? '' : '.'} Your plan has no room for ${refused}, so ${/^1 \w+$/.test(refused) ? 'it stays' : 'they stay'} on this device.`;
  const note = {
    busy: 'Syncing', ok: 'Up to date', bad: "Couldn't sync. Check your connection and try again.",
    '': sync?.state === 'synced' ? `Updated ${ago(sync.at)}${kept}${noRoom}` : 'Not synced'
  }[state];
  return (
    <button type="button" className="row" aria-disabled={state === 'busy' || undefined} onClick={() => { if (state !== 'busy') void run(); }}>
      <span className="tx wrap"><b>Sync now</b><small aria-live="polite">{note}</small></span>
      <span className="ico">{state ? <Status state={state} /> : <Icon name="again" size={18} />}</span>
    </button>
  );
}

/** Not there until our server sends the times of this account */
function Calendar() {
  const { activity, history, plan } = useStore();
  const go = useGo();
  const page = usePage();
  if (!activity) return null;
  const here = new Map<number, number[]>();
  for (const { timestamp: t } of history) here.set(midnight(t), [...(here.get(midnight(t)) ?? []), t]);
  const counted = new Map<number, number>();
  for (const t of activity) counted.set(midnight(t), (counted.get(midnight(t)) ?? 0) + 1);
  // The account counts a new upgrade only at the next sync
  const newer = [...here].flatMap(([day, times]) => times.slice(counted.get(day) ?? 0));
  const open = (day: number, n: number) => {
    if ((here.get(day)?.length ?? 0) < n) return void ask('OPEN_HISTORY');
    page.close();
    go.day(day);
  };
  return <Activity times={[...activity, ...newer]} days={plan.tier === 'admin' ? 365 : PLANS[plan.tier].days} onDay={open} />;
}

function SignOut() {
  const sheet = useSheet();
  const toast = useToast();
  const [state, leave] = useAction(async () => {
    const res = await ask('SIGN_OUT');
    if (res.ok) return;
    if (res.code === 'UNSAVED') sheet.open('Not everything is saved', <Unsaved />);
    else toast("Couldn't sign out. Try again.", undefined, 'bad');
    return false;
  });
  return (
    <div className="grp last">
      <button type="button" className="row" aria-disabled={state === 'busy' || undefined} onClick={() => { if (state !== 'busy') void leave(); }}>
        <span className="tx red"><b>{state === 'busy' ? 'Signing out' : 'Sign out'}</b></span>
      </button>
    </div>
  );
}

/** The account does not have it */
const onlyHere = (x: { id: string; synced?: boolean }) => !x.synced && !isUuid(x.id);

/** What only this device has would be gone */
function Unsaved() {
  const { history, library, blocks, pendingDeletes, account } = useStore();
  const sheet = useSheet();
  const toast = useToast();
  const [state, leave] = useAction(async () => {
    const res = await ask('SIGN_OUT', { discard: true });
    if (!res.ok) { toast("Couldn't sign out. Try again.", undefined, 'bad'); return false; }
    sheet.close();
  });
  const lost = listCounts([[history.filter(onlyHere).length, 'upgrade'], [library.filter(onlyHere).length, 'prompt'], [blocks.filter((b) => b.pending || !isUuid(b.id)).length, 'note'], [pendingDeletes.length, 'deletion']]);
  return <>
    <p className="soft">{lost || 'Some of your latest changes'} could not be sent to {account?.email || 'your account'}. If you sign out now, you lose {lost ? 'this' : 'them'}.</p>
    <button type="button" className="cta wide" onClick={sheet.close}>Stay signed in</button>
    <StateButton className="ghost wide next red" state={state} words={{ busy: 'Signing out', bad: 'Try again' }} onClick={leave}>Sign out anyway</StateButton>
  </>;
}
