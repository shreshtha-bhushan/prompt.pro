import { useRef, type ReactNode } from 'react';
import { ask } from '../lib/chrome';
import { useGo } from '../lib/go';
import { useOnline } from '../lib/hooks';
import { PLANS, planAfter, planName } from '../lib/plans';
import { limitOf } from '../lib/shared';
import { useStore } from '../lib/store';
import { Icon, type IconName } from '../ui/icons';
import { StateButton, useAction } from '../ui/StateButton';
import { useSheet } from '../ui/surfaces';

/** Grey bars in the shape of what is coming */
export const Bones = ({ rows }: { rows: number }) => (
  <div className="grp" style={{ marginTop: 16 }} role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => <div className="row" key={i}><div className="tx"><div className="bone" /><div className="bone" /></div></div>)}
  </div>
);

export const Empty = ({ icon, title, children, action, onAction }: { icon: IconName; title: string; children: ReactNode; action?: string; onAction?: () => void }) => (
  <div className="none">
    <Icon name={icon} size={34} />
    <h2>{title}</h2>
    <p>{children}</p>
    {action && <button type="button" className="cta sm" onClick={onAction}>{action}</button>}
  </div>
);

/** What the account holds, and its plan and credits: they may have changed on the website */
export const syncAccount = async () => (await Promise.all([ask('SYNC_ACCOUNT'), ask('REFRESH_ENTITLEMENT')]))[0].ok;

/** One line above a list when the account can't be reached or the session has ended */
export function Tell() {
  const { account, expired, sync } = useStore();
  const { signIn } = useGo();
  const online = useOnline();
  const [state, again] = useAction(syncAccount);
  if (expired) return <div className="tell" role="status"><span>Your session ended. Everything on this device is still here.</span><button type="button" className="ghost sm" onClick={signIn}>Sign in</button></div>;
  if (!account || (online && sync?.state !== 'offline' && sync?.state !== 'error')) return null;
  return (
    <div className="tell" role="status">
      <span>Couldn't reach your account. This is what is saved on this device.</span>
      <StateButton className="ghost sm" state={state === 'ok' ? '' : state} words={{ busy: 'Trying', bad: 'Try again' }} onClick={again}>Try again</StateButton>
    </div>
  );
}

/** The plan has no room for another one. */
export function LimitSheet({ kind }: { kind: 'contextBlocks' | 'savedPrompts' }) {
  const { plan } = useStore();
  const { plans } = useGo();
  const sheet = useSheet();
  const next = planAfter(plan.tier);
  const what = kind === 'contextBlocks' ? 'note' : 'prompt';
  const more = next && PLANS[next][kind === 'contextBlocks' ? 'notes' : 'prompts'];
  return <>
    <p className="soft">
      The {planName(plan.tier)} plan keeps {limitOf(plan.limits, kind)} {what}s. Delete one you no longer need{next && `, or move to ${PLANS[next].name} for ${more ?? 'as many as you like'}`}.
    </p>
    {next && <button type="button" className="cta wide" onClick={() => plans(next)}>See plans</button>}
    <button type="button" className="ghost wide next" onClick={sheet.close}>Not now</button>
  </>;
}

/** Runs once, however often it is pressed while it works */
export function useOnce(run: () => Promise<unknown>) {
  const busy = useRef(false);
  return async () => {
    if (busy.current) return;
    busy.current = true;
    try { await run(); } finally { busy.current = false; }
  };
}
