import { describe, expect, it } from 'vitest';
import { upgradeCost } from './cost';
import { toStore } from './store';
import { signedIn } from '../test/chrome';

const plan = (more: object) => ({ entitlementSnapshot: { ...signedIn().entitlementSnapshot, ...more } });
const cost = (raw: object, online = true) => upgradeCost(toStore(raw), online);

describe('upgradeCost', () => {
  it.each([
    ['Quick, 342 credits', signedIn(), true, { kind: 'ai', credits: 1, label: '1 credit' }],
    ['Max on Ultra', signedIn({ ...plan({ tier: 'max', allowedModes: ['quick', 'advanced', 'max'], creditsBalance: 1840 }), selectedOptimizeMode: 'max' }), true, { kind: 'ai', credits: 10, label: '10 credits' }],
    ['signed out', {}, true, { kind: 'basic', credits: 0, label: 'Free, on this device' }],
    ['AI optimization off', signedIn({ settings: { openrouterEnabled: false } }), true, { kind: 'basic', credits: 0, label: 'Free, on this device' }],
    ['session ended', signedIn({ authExpired: true }), true, { kind: 'none', credits: 0, label: 'Sign in to upgrade' }],
    ['offline', signedIn(), false, { kind: 'basic', credits: 0, label: 'Free, on this device' }],
    ['credits below the cost', signedIn({ ...plan({ creditsBalance: 3 }), selectedOptimizeMode: 'advanced' }), true, { kind: 'none', credits: 5, label: 'Use the basic rewrite' }],
    ['an admin is never out of credits', signedIn(plan({ isAdmin: true, creditsBalance: 0 })), true, { kind: 'ai', credits: 1, label: '1 credit' }]
  ])('%s', (_name, raw, online, expected) => {
    expect(cost(raw as object, online as boolean)).toEqual(expected);
  });

  it('does not call an account out of credits before its plan is known', () => {
    expect(cost(signedIn({ entitlementSnapshot: undefined }))).toMatchObject({ kind: 'ai', credits: 1 });
  });
});
