import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { fakeChrome, signedIn } from '../test/chrome';

const GUEST = { skipLogin: true, firstUse: { welcomed: true, upgraded: true } };
async function open(options: Parameters<typeof fakeChrome>[0] = {}) {
  const user = userEvent.setup();
  const c = fakeChrome({ store: signedIn({ firstUse: { welcomed: true, upgraded: true } }), ...options, answers: {
    UPDATE_SETTINGS: async (p: any) => { await c.api.storage.local.set({ settings: { ...c.data.settings, ...p } }); return { success: true }; }, ...options.answers
  } });
  const view = render(<App />);
  await c.settle();
  await user.click(screen.getByRole('button', { name: 'Profile and settings' }));
  const page = within(screen.getByRole('region', { name: 'Profile' }));
  const press = async (name: string | RegExp) => { await user.click(page.getByRole('button', { name })); await c.settle(); };
  return { c, user, page, press, view };
}
const noon = (daysAgo: number) => new Date(new Date().setHours(12, 0, 0, 0)).setDate(new Date().getDate() - daysAgo);
const upgrade = (id: string, timestamp: number) => ({ id, text: `Text ${id}`, originalText: `was ${id}`, timestamp, owner: 'user_a', site: 'ChatGPT' });

describe('Profile', () => {
  it('says who is signed in, the plan and the credits', async () => {
    const { page, user } = await open();
    expect(page.getByText('Asha Rao')).toBeInTheDocument();
    expect(page.getByText('Plus plan')).toBeInTheDocument();
    await user.click(page.getByRole('button', { name: /Credits ?342 of 500/ }));
    expect(screen.getByRole('dialog', { name: 'Credits' })).toBeInTheDocument();
  });

  it.each([
    ['Autocomplete', 'autocompleteEnabled', false], ['No filler', 'noFluff', false], ['Low token mode', 'lowTokenEnabled', true],
    ['Remember each site', 'siteMemory', false], ['Score badge', 'showScoreBadge', false]
  ])('%s changes the setting that the chat reads', async (name, key, value) => {
    const { c, user, page } = await open();
    const row = page.getByRole('switch', { name: new RegExp(name) });
    expect(row).toHaveAttribute('aria-checked', String(!value));
    await user.click(row);
    await c.settle();
    expect(c.asked('UPDATE_SETTINGS')).toEqual([{ [key]: value }]);
    expect(row).toHaveAttribute('aria-checked', String(value));
  });

  it('Usage analytics is the opposite of what is stored', async () => {
    const { c, user, page } = await open();
    const row = page.getByRole('switch', { name: /Usage analytics/ });
    expect(row).toBeChecked();
    await user.click(row); await c.settle();
    expect(c.data.pp_analytics_opt_out).toBe(true);
    await user.click(row); await c.settle();
    expect(c.data.pp_analytics_opt_out).toBe(false);
  });

  it('Sounds are off at first, and the choice stays after the panel is closed', async () => {
    const { c, user, page, view } = await open();
    expect(page.getByRole('switch', { name: /Sounds/ })).not.toBeChecked();
    await user.click(page.getByRole('switch', { name: /Sounds/ })); await c.settle();
    expect(c.data.panelSounds).toBe(true);
    view.unmount();
    const again = await open({ store: c.data });
    expect(again.page.getByRole('switch', { name: /Sounds/ })).toBeChecked();
  });

  it('Sync now says how it goes', async () => {
    let done = (_: object) => {};
    const { c, page, press } = await open({ answers: { SYNC_ACCOUNT: { ok: true } } });
    c.answers.SYNC_ACCOUNT = () => new Promise((r) => { done = r; });
    const row = () => page.getByRole('button', { name: /Sync now/ });
    await press(/Sync now/);
    expect(row()).toHaveTextContent('Syncing');
    done({ ok: true }); await c.settle();
    expect(row()).toHaveTextContent('Up to date');
    c.answers.SYNC_ACCOUNT = { ok: false, code: 'OFFLINE' };
    await press(/Sync now/);
    expect(row()).toHaveTextContent("Couldn't sync. Check your connection and try again.");
  });

  it('Sync now also asks for the plan, so an upgrade made on the website shows', async () => {
    const free = { ...signedIn().entitlementSnapshot, tier: 'free', creditsBalance: 50, monthlyCredits: 50 };
    const { c, page, press } = await open({ store: signedIn({ entitlementSnapshot: free }) });
    expect(page.getByRole('button', { name: /^Plan/ })).toHaveTextContent('Free');
    c.answers.REFRESH_ENTITLEMENT = async () => { await c.api.storage.local.set({ entitlementSnapshot: { ...free, tier: 'plus', creditsBalance: 500, monthlyCredits: 500 } }); return { success: true }; };
    await press(/Sync now/);
    expect(page.getByRole('button', { name: /^Plan/ })).toHaveTextContent('Plus');
    expect(page.getByRole('button', { name: /^Credits/ })).toHaveTextContent('500 of 500');
  });

  it('says what is too long for the account', async () => {
    const long = { id: 'h1', owner: 'user_a', text: 'x'.repeat(10001), timestamp: 1 };
    const { page } = await open({ store: signedIn({ promptDb: { history: [long, { ...long, id: 'h2', text: 'short' }], library: [], contextBlocks: [], historyLimit: 50 } }) });
    expect(page.getByRole('button', { name: /Sync now/ })).toHaveTextContent('1 upgrade is too long for your account and stays on this device.');
  });

  it('says what the plan has no room for, once a sync is done', async () => {
    const prompts = Array.from({ length: 251 }, (_, i) => ({ id: i ? `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` : 'lib_new', owner: 'user_a', title: `T${i}`, text: 'x', tags: [] }));
    const store = (library: object[]) => signedIn({ syncStatus: { state: 'synced', at: Date.now() }, promptDb: { history: [], library, contextBlocks: [], historyLimit: 50 } });
    const { page, c } = await open({ store: store(prompts) });
    const row = page.getByRole('button', { name: /Sync now/ });
    expect(row).toHaveTextContent('Your plan has no room for 1 prompt, so it stays on this device.');
    await c.api.storage.local.set(store(prompts.slice(0, 2))); await c.settle();
    expect(row).not.toHaveTextContent('no room');
  });

  it('signs out at once when everything is in the account', async () => {
    const { c, press } = await open({ answers: { SIGN_OUT: async () => { await c.api.storage.local.set({ authSession: undefined }); return { ok: true }; } } });
    await press('Sign out');
    expect(c.asked('SIGN_OUT')).toEqual([{}]);
    expect(screen.queryByRole('region', { name: 'Profile' })).toBeNull();
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Home');
  });

  it('[R] warns before unsent things are lost; only "Sign out anyway" loses them', async () => {
    const sent = { ...upgrade('b', noon(1)), id: '00000000-0000-4000-8000-000000000001' };
    const store = signedIn({ firstUse: { welcomed: true, upgraded: true }, promptDb: { history: [upgrade('a', noon(1)), sent], library: [], contextBlocks: [{ id: 'c1', title: 't', content: 'c', pending: true }], historyLimit: 50 } });
    const { c, user, press } = await open({ store, answers: { SIGN_OUT: (p: any) => (p.discard ? { ok: true } : { ok: false, code: 'UNSAVED' }) } });
    await press('Sign out');
    const sheet = within(screen.getByRole('dialog', { name: 'Not everything is saved' }));
    expect(sheet.getByText(/^1 upgrade and 1 note could not be sent/)).toBeInTheDocument();
    await user.click(sheet.getByRole('button', { name: 'Stay signed in' }));
    expect(c.asked('SIGN_OUT')).toEqual([{}]);
    await press('Sign out');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out anyway' }));
    await c.settle();
    expect(c.asked('SIGN_OUT')).toEqual([{}, {}, { discard: true }]);
  });

  it('says so when signing out did not work', async () => {
    const { press } = await open({ answers: { SIGN_OUT: { ok: false, code: 'OFFLINE' } } });
    await press('Sign out');
    expect(screen.getByText("Couldn't sign out. Try again.")).toBeInTheDocument();
  });

  it('an ended session asks to sign in again, not to sync', async () => {
    const { c, page, press } = await open({ store: signedIn({ authExpired: true, firstUse: { welcomed: true, upgraded: true } }) });
    expect(page.queryByRole('button', { name: /Sync now/ })).toBeNull();
    expect(page.getByText(/Your session ended/)).toBeInTheDocument();
    await press('Sign in');
    expect(c.asked('START_SIGN_IN')).toHaveLength(1);
  });

  it('without an account: sign in and the preferences, no plan and no sign out', async () => {
    const { c, page, press } = await open({ store: GUEST });
    expect(page.getByText('No account')).toBeInTheDocument();
    for (const name of [/Sync now/, /Plan/, /Credits/, /Sign out/]) expect(page.queryByRole('button', { name })).toBeNull();
    expect(page.getByRole('switch', { name: /Autocomplete/ })).toBeInTheDocument();
    await press('Sign in');
    expect(c.asked('START_SIGN_IN')).toHaveLength(1);
  });

  it('account and privacy open on our website', async () => {
    const { c, press } = await open();
    await press(/Account and billing/);
    await press(/Privacy policy/);
    expect([c.asked('OPEN_ACCOUNT').length, c.asked('OPEN_PRIVACY').length]).toEqual([1, 1]);
  });
});

describe('Activity in Profile', () => {
  const store = (times: number[] | null, history: object[], owner = 'user_a') => signedIn({
    promptDb: { history, library: [], contextBlocks: [], historyLimit: 50 }, ...(times ? { activity: { owner, times } } : {})
  });

  it('is not there until the server sends it, nor with the times of another account', async () => {
    const { page, view } = await open({ store: store(null, [upgrade('a', noon(1))]) });
    expect(page.queryByRole('region', { name: 'Activity' })).toBeNull();
    view.unmount();
    const other = await open({ store: store([noon(1)], [], 'user_b') });
    expect(other.page.queryByRole('region', { name: 'Activity' })).toBeNull();
  });

  it('a day opens History with only that day', async () => {
    const { c, user } = await open({ store: store([noon(1), noon(3)], [upgrade('one', noon(1)), upgrade('two', noon(3))]) });
    await user.click(screen.getAllByRole('button', { name: /, 1 upgrade$/ })[0]); // the older one
    await c.settle();
    expect(screen.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
    const pane = within(screen.getByRole('tabpanel'));
    expect(pane.getByText('Was two')).toBeInTheDocument();
    expect(pane.queryByText('Was one')).toBeNull();
    await user.click(pane.getByRole('button', { name: /^Remove the filter/ }));
    expect(pane.getByText('Was one')).toBeInTheDocument();
    expect(pane.getByRole('button', { name: 'Sort and filter' })).toHaveFocus();
  });

  it('a day that is not all on this device opens in the dashboard', async () => {
    const { c, user } = await open({ store: store([noon(3), noon(3)], [upgrade('two', noon(3))]) });
    await user.click(screen.getByRole('button', { name: /, 2 upgrades$/ }));
    await c.settle();
    expect(c.asked('OPEN_HISTORY')).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Profile' })).toBeInTheDocument();
  });

  it('counts an upgrade that the account has not counted yet', async () => {
    const { page } = await open({ store: store([noon(3)], [upgrade('new', noon(0)), upgrade('two', noon(3))]) });
    expect(page.getAllByRole('button', { name: /, 1 upgrade$/ })).toHaveLength(2);
  });

  it('the day goes when another tab is chosen', async () => {
    const { c, user } = await open({ store: store([noon(1), noon(3)], [upgrade('one', noon(1)), upgrade('two', noon(3))]) });
    await user.click(screen.getAllByRole('button', { name: /, 1 upgrade$/ })[0]);
    await c.settle();
    await user.click(screen.getByRole('tab', { name: 'Home' }));
    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(within(screen.getByRole('tabpanel')).getByText('Was one')).toBeInTheDocument();
  });
});
