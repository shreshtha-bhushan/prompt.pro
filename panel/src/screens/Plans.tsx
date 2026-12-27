import { useState } from 'react';
import { ask } from '../lib/chrome';
import { count, listed } from '../lib/format';
import { PLAN_IDS, PLANS, planAfter, type PlanId } from '../lib/plans';
import { MODES } from '../lib/modes';
import { useStore } from '../lib/store';
import { Segments } from '../ui/Segments';
import { Swap } from '../ui/Swap';
import { Ticker } from '../ui/Ticker';

const OPTIONS = PLAN_IDS.map((id) => ({ value: id, label: PLANS[id].name }));
const orNone = (n: number | null) => n?.toLocaleString('en') ?? 'Unlimited';

/** What each plan has. `need` is the plan that someone came here for. */
export function Plans({ need }: { need?: PlanId }) {
  const { account, plan } = useStore();
  const now = plan.tier === 'admin' || (account && !plan.known) ? null : plan.tier;
  const [id, setId] = useState<PlanId>(need ?? planAfter(plan.tier) ?? 'max');
  const p = PLANS[id];
  const up = !now || PLAN_IDS.indexOf(id) > PLAN_IDS.indexOf(now);
  const rows: [string, string | number][] = [
    ['Credits a month', p.credits], ['AI modes', listed(p.modes.map((m) => MODES[m].name))],
    ['Saved prompts', orNone(p.prompts)], ['Context notes', orNone(p.notes)], ['History', count(p.days, 'day')]
  ];
  return <>
    <Segments label="Plan" value={id} options={OPTIONS} onChange={setId} />
    <p className="price">$<Ticker value={p.price} /> <small><Swap text={p.price ? 'a month' : 'for as long as you like'} /></small></p>
    <div className="grp facts">
      {rows.map(([name, value]) => <div className="row" key={name}><span className="tx"><b>{name}</b></span><span className="val">{typeof value === 'number' ? <Ticker value={value} /> : <Swap text={value} />}</span></div>)}
    </div>
    {plan.tier !== 'admin' && (
      <button type="button" className="cta wide" disabled={id === now || (!now && id === 'free')}
        onClick={() => { void (up ? ask('OPEN_UPGRADE', { tier: id }) : ask('OPEN_BILLING')); }}>
        <Swap text={id === now ? 'Your plan' : `${up ? 'Get' : 'Change to'} ${p.name}`} />
      </button>
    )}
  </>;
}
