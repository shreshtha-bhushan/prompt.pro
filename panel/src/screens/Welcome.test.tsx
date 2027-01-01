import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { chatPage, fakeChrome, signedIn } from '../test/chrome';

const NEW = { firstUse: { welcomed: false, upgraded: false } };
const GUEST = { skipLogin: true, firstUse: { welcomed: true, upgraded: false } };
const SITE = 'https://app.promptpro.one/dashboard';
const MINUTE = 60_000;
type Options = Parameters<typeof fakeChrome>[0];

/** A panel, with the worker's part of signing in: START_SIGN_IN stores who waits, CANCEL_SIGN_IN removes it. */
async function open(options: Options = {}) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const c = fakeChrome({ ...options, answers: {
    START_SIGN_IN: async ({ windowId, backTo }: any) => { await c.api.storage.local.set({ signIn: { state: 'waiting', tabId: 100, windowId, backTo, startedAt: Date.now() } }); return { ok: true }; },
    CANCEL_SIGN_IN: async () => { await c.api.storage.local.remove('signIn'); return { ok: true }; },
    UPDATE_SETTINGS: async (payload: any) => { await c.api.storage.local.set({ settings: { ...c.data.settings, ...payload } }); return { ok: true }; },
    ...options.answers
  } });
  const view = render(<App />);
  await c.settle(); await c.settle();
  const press = async (name: string | RegExp) => { await user.click(screen.getByRole('button', { name })); await c.settle(); };
  /** The website's tab comes to the front, the user signs in, and the worker stores it. */
  const signsIn = async (id = 'user_a') => {
    await c.store(signedIn({ skipLogin: false, authExpired: false }, id));
    await c.store({ signIn: undefined });
  };
  return { c, user, view, press, signsIn };
}
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const welcome = () => screen.queryByRole('region', { name: 'Welcome' });
const gone = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(300); }); expect(welcome()).toBeNull(); };

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });

describe('Welcome', () => {
  it('a new installation: sign in or go on without, and the server hears nothing before that', async () => {
    const { c } = await open({ store: NEW });
    expect(title()).toBe('Better prompts, in the chat you already use');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use without an account' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(c.sent).toEqual([]);
  });

  it.each([
    ['signed in', signedIn({ firstUse: { welcomed: true, upgraded: true } })],
    ['without an account', GUEST],
    ['updated from the popup, signed in', signedIn()],
    ['updated from the popup, without an account', { skipLogin: true }]
  ])('back again, %s: Home at once', async (_name, store) => {
    await open({ store });
    expect(welcome()).toBeNull();
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Home');
  });

  it('nothing shows before what is stored is known', () => {
    fakeChrome({ store: NEW });
    render(<App />);
    expect(welcome()).toBeNull();
  });

  it('without an account: what an upgrade does, what leaves the device, then Home', async () => {
    const { c, press } = await open({ store: NEW });
    await press('Use without an account');
    expect(c.data.skipLogin).toBe(true);
    expect(title()).toBe('Upgrade a rough prompt');
    expect(screen.getByRole('img', { name: 'Step 1 of 2' })).toBeInTheDocument();
    await press('Next');
    expect(title()).toBe('What leaves your device');
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    await press('Agree and continue');
    expect(c.data.firstUse).toEqual({ welcomed: true, upgraded: false });
    await gone();
    expect(screen.getByRole('tab', { selected: true })).toHaveFocus();
  });

  it('Skip leads to what leaves the device, and one press later to Home', async () => {
    const { press, c } = await open({ store: NEW });
    await press('Use without an account');
    await press('Skip');
    expect(title()).toBe('What leaves your device');
    await press('Agree and continue');
    expect(c.data.firstUse.welcomed).toBe(true);
  });

  it('autocomplete is off until the user turns it on there', async () => {
    const { press, c, user } = await open({ store: NEW });
    await press('Use without an account');
    await press('Skip');
    const auto = screen.getByRole('switch', { name: /Autocomplete/ });
    expect(auto).not.toBeChecked();
    await user.click(auto);
    await c.settle();
    expect(auto).toBeChecked();
    expect(c.asked('UPDATE_SETTINGS')).toEqual([{ autocompleteEnabled: true }]);
  });

  it('usage analytics can be turned off there, before anything is sent', async () => {
    const { press, c, user } = await open({ store: NEW });
    await press('Use without an account');
    await press('Skip');
    const usage = screen.getByRole('switch', { name: /Usage analytics/ });
    expect(usage).toBeChecked();
    await user.click(usage);
    await c.settle();
    expect(usage).not.toBeChecked();
    expect(c.data.pp_analytics_opt_out).toBe(true);
  });

  it('a panel closed in the middle goes on with the steps, not with the sign-in', async () => {
    await open({ store: { ...NEW, skipLogin: true } });
    expect(title()).toBe('Upgrade a rough prompt');
  });

  it('the first sign-in: waits, then the steps', async () => {
    const { c, press, signsIn } = await open({ store: NEW });
    await press('Sign in');
    expect(c.asked('START_SIGN_IN')).toEqual([{ windowId: 1, backTo: 1 }]);
    expect(title()).toBe('Finish signing in');
    await signsIn();
    expect(title()).toBe('Upgrade a rough prompt');
  });

  it('[R] cancelling the first sign-in, or closing its tab, goes back to the choice', async () => {
    const { c, press } = await open({ store: NEW });
    await press('Sign in');
    await press('Cancel');
    expect(title()).toBe('Better prompts, in the chat you already use');
    expect(c.data).toEqual(NEW);
    await press('Sign in');
    await c.store({ signIn: undefined });
    expect(title()).toBe('Better prompts, in the chat you already use');
  });
});

describe('Signing in later', () => {
  it('success: Home of that account, with a way back to the chat', async () => {
    const { c, press, signsIn, user } = await open({ store: GUEST, tabs: [
      { id: 1, windowId: 1, active: true, url: 'https://claude.ai/chat/a', page: chatPage({ site: 'claude' }) }, { id: 100, windowId: 1, active: false, url: SITE }
    ] });
    await press('Sign in');
    expect(title()).toBe('Finish signing in');
    await c.activate(100);
    await signsIn();
    await gone();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Asha.');
    await user.click(screen.getByRole('button', { name: 'Back to Claude' }));
    await c.settle();
    expect(c.api.tabs.update).toHaveBeenCalledWith(1, { active: true });
    expect(screen.queryByRole('button', { name: 'Back to Claude' })).toBeNull();
    await c.activate(100);
    expect(screen.queryByRole('button', { name: 'Back to Claude' })).toBeNull(); // once is enough
  });

  it('cancelled and started again from the website: still a way back to the chat', async () => {
    const { c, press, signsIn } = await open({ store: GUEST, tabs: [
      { id: 1, windowId: 1, active: true, url: 'https://claude.ai/chat/a', page: chatPage({ site: 'claude' }) }, { id: 100, windowId: 1, active: false, url: SITE }
    ] });
    await press('Sign in');
    await c.activate(100);
    await press('Cancel');
    await gone();
    await press('Sign in');
    await signsIn();
    await gone();
    expect(screen.getByRole('button', { name: 'Back to Claude' })).toBeInTheDocument();
  });

  it('no way back to a chat that was closed', async () => {
    const { c, press, signsIn } = await open({ store: GUEST, tabs: [
      { id: 1, windowId: 1, active: true, url: 'https://claude.ai/chat/a', page: chatPage({ site: 'claude' }) }, { id: 100, windowId: 1, active: false, url: SITE }
    ] });
    await press('Sign in');
    await c.activate(100);
    await c.closeTab(1);
    await signsIn();
    await gone();
    expect(screen.queryByRole('button', { name: /Back to/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Open a chat to start' })).toBeInTheDocument();
  });

  it('[R] Cancel: back on the same screen, with what was there', async () => {
    const { c, press, user } = await open({ store: GUEST });
    const before = structuredClone(c.data);
    await user.click(screen.getByRole('tab', { name: 'Library' }));
    await user.click(screen.getAllByRole('button', { name: 'New prompt' })[0]);
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Draft');
    await c.store({ signIn: { state: 'waiting', tabId: 100, windowId: 1, backTo: 1, startedAt: Date.now() } });
    expect(title()).toBe('Finish signing in');
    await press('Cancel');
    await gone();
    expect(screen.getByRole('tab', { selected: true, hidden: true })).toHaveAccessibleName('Library');
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Draft');
    expect(c.data).toEqual(before);
  });

  it('[R] after 10 minutes, also when the worker says nothing', async () => {
    const { c, press } = await open({ store: GUEST });
    await press('Sign in');
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * MINUTE + 10); });
    expect(title()).toBe('Sign-in took too long');
    await press('Try again');
    expect(c.asked('START_SIGN_IN')).toHaveLength(2);
    expect(title()).toBe('Finish signing in');
    await c.store({ signIn: { ...c.data.signIn, state: 'late' } });
    await press('Use without an account');
    await gone();
    expect(c.data.signIn).toBeUndefined();
  });

  it('late at once when the panel is opened after the time', async () => {
    await open({ store: { ...GUEST, signIn: { state: 'waiting', tabId: 100, windowId: 1, backTo: 1, startedAt: Date.now() - 11 * MINUTE } } });
    expect(title()).toBe('Sign-in took too long');
  });

  it('with an account whose session ended, the other choice is Not now', async () => {
    const { press } = await open({ store: signedIn({ authExpired: true, signIn: { state: 'late', tabId: 100, windowId: 1, backTo: 1, startedAt: 1 } }) });
    expect(screen.queryByRole('button', { name: 'Use without an account' })).toBeNull();
    await press('Not now');
    await gone();
    expect(screen.getByRole('button', { name: 'Sign in to upgrade' })).toBeInTheDocument();
  });

  it('a sign-in that another window waits for covers nothing here', async () => {
    await open({ store: { ...GUEST, signIn: { state: 'waiting', tabId: 100, windowId: 2, backTo: 9, startedAt: Date.now() } } });
    expect(welcome()).toBeNull();
  });

  it('the website signs in after Cancel: the account is there and nothing closes', async () => {
    const { c, press, signsIn, user } = await open({ store: GUEST });
    await press('Sign in');
    await press('Cancel');
    await user.click(screen.getByRole('tab', { name: 'Library' }));
    await user.click(screen.getAllByRole('button', { name: 'New prompt' })[0]);
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Draft');
    await signsIn();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Draft');
    expect(screen.getByRole('button', { name: 'Profile and settings', hidden: true })).toHaveTextContent('AR');
    expect(c.asked('SYNC_ACCOUNT')).toHaveLength(1);
  });

  it('says how much of the guest went to the account, once it is there', async () => {
    const upgrade = (id: string) => ({ id, text: id, timestamp: 1, owner: null });
    const { c, press, signsIn } = await open({ store: { ...GUEST, promptDb: {
      history: ['a', 'b', 'c'].map(upgrade), library: [{ id: 'p', title: 'P', text: 'p', owner: null }],
      contextBlocks: [1, 2].map((n) => ({ id: `n${n}`, title: `N${n}`, content: 'x', projectId: null, active: true }))
    } } });
    await press('Sign in');
    await signsIn();
    await c.settle();
    await gone();
    expect(screen.getByText('Added to your account: 3 upgrades, 1 prompt and 2 notes')).toBeInTheDocument();
  });

  it('says nothing when the account could not be reached', async () => {
    const { c, press, signsIn } = await open({ store: { ...GUEST, promptDb: { history: [{ id: 'a', text: 'a', timestamp: 1, owner: null }], library: [], contextBlocks: [] } }, answers: { SYNC_ACCOUNT: { ok: false, code: 'OFFLINE' } } });
    await press('Sign in');
    await signsIn();
    await c.settle();
    await gone();
    expect(screen.queryByText(/Added to your account/)).toBeNull();
  });

  it('[R] the website signs out: Home without an account, and nothing of it on screen', async () => {
    const { c, user } = await open({ store: signedIn({ firstUse: { welcomed: true, upgraded: true }, promptDb: { history: [], library: [{ id: 'p', title: 'Secret plan', text: 'x', owner: 'user_a' }], contextBlocks: [] } }) });
    await user.click(screen.getByRole('tab', { name: 'Library' }));
    expect(document.body).toHaveTextContent('Secret plan');
    await c.store({ authSession: undefined });
    expect(welcome()).toBeNull();
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Home');
    expect(document.body).not.toHaveTextContent('Secret plan');
  });
});

describe('The first upgrade', () => {
  const tip = () => document.querySelector('.tip');

  it('no chat: the four sites', async () => {
    await open({ store: GUEST, page: null });
    expect(screen.getByRole('heading', { name: 'Open a chat to start' })).toBeInTheDocument();
    expect(tip()).toBeNull();
  });

  it('no message: writes an example, but only in an empty box, and can take it back', async () => {
    const { c, press, user } = await open({ store: GUEST, answers: {
      PANEL_READ: { ok: true, text: '', url: 'https://chatgpt.com/c/one' },
      PANEL_WRITE: (m: any) => ({ ok: true, previous: m.expected, written: m.text })
    } });
    expect(tip()).toHaveTextContent('Write anything in ChatGPT');
    await press('Use an example');
    expect(c.toldPage('PANEL_WRITE')).toEqual([{ type: 'PANEL_WRITE', text: 'write landing page copy for my scheduling tool', expected: '', url: 'https://chatgpt.com/c/one' }]);
    expect(screen.getByText('Example added')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await c.settle();
    expect(c.toldPage('PANEL_WRITE')[1]).toMatchObject({ text: '', expected: 'write landing page copy for my scheduling tool' });
  });

  it('[R] something was written just before: the example does not replace it', async () => {
    const { c, press } = await open({ store: GUEST, answers: {
      PANEL_READ: { ok: true, text: 'mine', url: 'https://chatgpt.com/c/one' },
      PANEL_WRITE: (m: any) => (m.expected === 'mine' ? { ok: true, previous: 'mine', written: m.text } : { ok: false, code: 'CHANGED', now: 'mine' })
    } });
    await press('Use an example');
    expect(c.toldPage('PANEL_WRITE').every((m) => m.expected === '')).toBe(true);
    expect(within(screen.getByRole('dialog')).getByText('Your chat has a message')).toBeInTheDocument();
  });

  it('a message: press Upgrade; and the line can be hidden for good', async () => {
    const { c, press } = await open({ store: GUEST, page: chatPage({ text: 'hello' }) });
    expect(tip()).toHaveTextContent('Press Upgrade. Your message changes only when you say so.');
    await press('Hide tip');
    expect(tip()).toBeNull();
    expect(c.data.firstUse).toEqual({ welcomed: true, upgraded: true });
  });

  it('gone after the first upgrade that works', async () => {
    const { c } = await open({ store: GUEST });
    expect(tip()).not.toBeNull();
    await c.store({ firstUse: { welcomed: true, upgraded: true } });
    expect(tip()).toBeNull();
  });
});
