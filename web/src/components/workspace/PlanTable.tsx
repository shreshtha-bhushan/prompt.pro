import { historyKeptDays, PLAN_CONFIG, planLabel, type OptimizationMode, type PlanTier } from '@/lib/plans';
import { MODES } from '@/ui/lib/modes';

const PLANS = ['free', 'plus', 'max'] as PlanTier[];
type Plan = (typeof PLAN_CONFIG)[PlanTier];
const limit = (n: number | 'unlimited') => (n === 'unlimited' ? 'Unlimited' : n.toLocaleString('en'));
const ROWS: [string, (plan: Plan) => string][] = [
  ['Credits a month', (p) => limit(p.monthlyCredits)],
  ['AI modes', (p) => (Object.keys(p.modes) as OptimizationMode[]).filter((m) => p.modes[m].enabled).map((m) => MODES[m].name).join(', ')],
  ['Saved prompts', (p) => limit(p.savedPrompts)],
  ['Context notes', (p) => limit(p.contextBlocks)],
  ['History', (p) => `${historyKeptDays(p.id, null, new Date(0))} days`],
  ['Score charts', (p) => (p.id === 'free' ? 'No' : 'Yes')],
];

/** `current`: null when it is not known. An admin has everything already. */
export function PlanTable({ current, isAdmin }: { current: PlanTier | null; isAdmin: boolean }) {
  const at = PLANS.indexOf(current ?? 'free');
  const mine = (plan: PlanTier) => (!isAdmin && plan === current ? 'mine' : undefined);
  const action = (plan: PlanTier, i: number) => {
    if (isAdmin) return null;
    if (plan === current) return <span className="soft">Your plan</span>;
    // Leaving a paid plan is done where it is paid
    if (plan === 'free') return current && <a className="ghost sm" href="/dashboard/billing/manage" target="_blank" rel="noopener noreferrer">Cancel in Whop</a>;
    return <a className={`${i === at + 1 ? 'cta' : 'ghost'} sm`} href={`/upgrade?tier=${plan}`}>{i > at ? 'Get' : 'Change to'} {planLabel(plan)}</a>;
  };
  return (
    <div className="grp plansW" tabIndex={0} role="group" aria-label="Compare plans">
      <table className="plans">
        <thead><tr><td />{PLANS.map((id) => { const { name, price, priceYear } = PLAN_CONFIG[id]; return <th key={id} scope="col" className={mine(id)}>{name} <b>${price}</b> <small>{price ? <>a month, <br />or ${priceYear} a year</> : 'always free'}</small></th>; })}</tr></thead>
        <tbody>{ROWS.map(([name, of]) => <tr key={name}><th scope="row">{name}</th>{PLANS.map((id) => <td key={id} className={mine(id)}>{of(PLAN_CONFIG[id])}</td>)}</tr>)}</tbody>
        {!isAdmin && <tfoot><tr><th scope="row"><span className="sr">Choose</span></th>{PLANS.map((id, i) => <td key={id} className={mine(id)}>{action(id, i)}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
