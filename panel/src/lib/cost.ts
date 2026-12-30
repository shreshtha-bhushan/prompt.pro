import { count } from '@ui/lib/format';
import { MODES } from '@ui/lib/modes';
import type { Store } from './store';

export interface Cost {
  /** 'none': it can't start as it is. The label says what can be done. */
  kind: 'ai' | 'basic' | 'none';
  credits: number;
  label: string;
}

const FREE: Cost = { kind: 'basic', credits: 0, label: 'Free, on this device' };

export function upgradeCost({ settings, expired, account, plan, mode }: Pick<Store, 'settings' | 'expired' | 'account' | 'plan' | 'mode'>, online: boolean): Cost {
  if (!online || !settings.openrouterEnabled) return FREE;
  if (expired) return { kind: 'none', credits: 0, label: 'Sign in to upgrade' };
  if (!account) return FREE;
  const credits = MODES[mode].cost;
  if (plan.known && !plan.isAdmin && plan.creditsBalance < credits) return { kind: 'none', credits, label: 'Use the basic rewrite' };
  return { kind: 'ai', credits, label: count(credits, 'credit') };
}
