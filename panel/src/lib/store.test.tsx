import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StoreProvider, useStore } from './store';
import { fakeChrome, signedIn } from '../test/chrome';

async function read(store: Record<string, unknown>) {
  const c = fakeChrome({ store });
  const hook = renderHook(() => useStore(), { wrapper: StoreProvider });
  await c.settle();
  return { c, get now() { return hook.result.current; } };
}

const upgrade = (owner: string | null) => ({ id: `u-${owner}`, owner, tabId: 1, state: 'sent', text: 'hi', startedAt: 1 });

describe('useStore', () => {
  it('after the session ended, the plan is not known: what is stored can be a stand-in', async () => {
    expect((await read(signedIn())).now.plan.known).toBe(true);
    expect((await read(signedIn({ authExpired: true }))).now.plan.known).toBe(false);
  });

  it('is loading until the storage has answered', async () => {
    const c = fakeChrome({ store: signedIn() });
    const hook = renderHook(() => useStore(), { wrapper: StoreProvider });
    expect(hook.result.current.loading).toBe(true);
    await c.settle();
    expect(hook.result.current).toMatchObject({ loading: false, account: { id: 'user_a', name: 'Asha Rao' }, plan: { tier: 'plus', creditsBalance: 342 }, project: { id: 'p1' } });
  });

  it('follows every change', async () => {
    const panel = await read(signedIn());
    await panel.c.store({ currentProjectId: 'p2', selectedOptimizeMode: 'advanced' });
    expect(panel.now.project?.name).toBe('Harbor Studio');
    expect(panel.now.mode).toBe('advanced');
  });

  it('knows the defaults of a fresh installation', async () => {
    const panel = await read({});
    expect(panel.now).toMatchObject({ account: null, expired: false, mode: 'quick', history: [], library: [], blocks: [], projects: [], project: null });
    expect(panel.now.settings).toMatchObject({ defaultStrategy: 'enhance', siteMemory: true, showScoreBadge: true, openrouterEnabled: true });
  });

  it('ignores a balance, upgrades, prompts and notes of another account', async () => {
    const panel = await read(signedIn({
      entitlementSnapshot: { owner: 'user_b', tier: 'max', creditsBalance: 1999, monthlyCredits: 2000, allowedModes: ['quick', 'advanced', 'max'] },
      upgrades: [upgrade('user_b'), upgrade('user_a')],
      pendingDeletes: [{ key: 'k', owner: 'user_b', state: 'waiting' }],
      contextMeta: { ownerId: 'user_b' },
      promptDb: {
        history: [{ id: 'h1', text: 'theirs', owner: 'user_b' }, { id: 'h2', text: 'mine', owner: 'user_a' }],
        library: [{ id: 'l1', title: 'theirs', text: 'x', owner: 'user_b' }],
        contextBlocks: [{ id: 'n1', title: 'theirs', content: 'x' }]
      }
    }));
    expect(panel.now.plan).toMatchObject({ tier: 'free', known: false });
    expect(panel.now.upgrades.map((u) => u.id)).toEqual(['u-user_a']);
    expect(panel.now.history.map((h) => h.text)).toEqual(['mine']);
    expect(panel.now.library).toEqual([]);
    expect(panel.now.blocks).toEqual([]);
    expect(panel.now.projects).toEqual([]);
    expect(panel.now.pendingDeletes).toEqual([]);
  });

  it('shows signed out only what belongs to nobody', async () => {
    const panel = await read({
      upgrades: [upgrade('user_a'), upgrade(null)],
      promptDb: { history: [{ id: 'h1', text: 'theirs', owner: 'user_a' }, { id: 'h2', text: 'mine', owner: null }, { id: 'h3', text: 'old' }], library: [], contextBlocks: [] }
    });
    expect(panel.now.history.map((h) => h.id)).toEqual(['h2', 'h3']);
    expect(panel.now.upgrades.map((u) => u.id)).toEqual(['u-null']);
  });

  it('never keeps a mode the plan does not have', async () => {
    const panel = await read(signedIn({ selectedOptimizeMode: 'max' }));
    expect(panel.now.mode).toBe('quick');
  });
});
