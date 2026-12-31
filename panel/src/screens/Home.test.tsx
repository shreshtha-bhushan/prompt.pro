import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ACCOUNT, chatPage, fakeChrome, signedIn } from '../test/chrome';
import { finger, size } from '@ui/test/gesture';

const NOTES = [
  { id: 'n1', title: 'React stack', content: 'Next.js and TypeScript.', projectId: 'p1', active: true },
  { id: 'n2', title: 'Audience', content: 'Developers.', projectId: 'p1', active: true },
  { id: 'n3', title: 'Site rules', content: 'No stock photos.', projectId: 'p2', active: true },
  { id: 'n4', title: 'Brand tone', content: 'Confident.', projectId: null, active: true }
];
const withNotes = (more: object = {}) => signedIn({ promptDb: { history: [], library: [], contextBlocks: NOTES, historyLimit: 50 }, ...more });
const snapshot = (more: object) => ({ entitlementSnapshot: { ...signedIn().entitlementSnapshot, ...more } });

async function open(options: Parameters<typeof fakeChrome>[0] = {}) {
  const c = fakeChrome({ store: withNotes(), page: chatPage({ text: 'write landing page copy', score: 59 }), ...options });
  render(<App />);
  await c.settle();
  return { c, user: userEvent.setup(), card: () => screen.getByRole('region', { name: 'Your message' }) };
}
const offline = (value: boolean) => act(async () => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(!value); dispatchEvent(new Event(value ? 'offline' : 'online')); });
beforeEach(() => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });

describe('Home: every state', () => {
  it('greets by first name and says where it is ready', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(/^Good (Morning|Afternoon|Evening), ?Asha\.$/);
  });

  it.each([
    [{ username: 'bhushan_free', name: 'Free Trial' }, 'Bhushan_free'], [{ name: 'Free Trial' }, 'Free'], [{ name: '', email: 'sam@example.test' }, 'Sam']
  ])('uses the same name as the dashboard: %o', async (user, name) => {
    await open({ store: withNotes({ authSession: { ...ACCOUNT, user: { ...ACCOUNT.user, ...user } } }) });
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(new RegExp(`, ?${name}\\.$`));
    expect(screen.getByText('Ready in ChatGPT')).toBeInTheDocument();
  });

  it('shows the message, its score, the project and the cost', async () => {
    const { card } = await open();
    expect(card()).toHaveTextContent('write landing page copy');
    expect(card()).toHaveTextContent('Score 59');
    expect(within(card()).getByRole('button', { name: 'Project: PromptPro. Change project' })).toBeInTheDocument();
    expect(card()).toHaveTextContent('2 notes');
    expect(within(card()).getByRole('button', { name: /^Upgrade/ })).toHaveTextContent('1 credit');
  });

  it('hides the score when that is turned off', async () => {
    const { card } = await open({ store: withNotes({ settings: { showScoreBadge: false } }) });
    expect(card()).not.toHaveTextContent('Score');
  });

  it('no supported chat: offers the four sites', async () => {
    const { c, user } = await open({ page: null });
    expect(screen.getByRole('heading', { name: 'Open a chat to start' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Claude' }));
    expect(c.opened).toEqual(['https://claude.ai/new']);
  });

  it('[R] a chat from before the extension was installed: asks to reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { c, user } = await open({ page: 'refuses' });
    expect(await screen.findByRole('heading', { name: 'Reload this page' })).toBeInTheDocument();
    expect(screen.queryByText('Open a chat to start')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(c.api.tabs.reload).toHaveBeenCalledWith(1);
    vi.useRealTimers();
  });

  it('a page of the site without a message box says so', async () => {
    const { card } = await open({ page: chatPage({ hasBox: false }) });
    expect(card()).toHaveTextContent('There is no message box on this page.');
    expect(within(card()).getByRole('button', { name: /^Upgrade/ })).toBeDisabled();
  });

  it('empty message: Upgrade is off', async () => {
    const { card } = await open({ page: chatPage({ text: '  ' }) });
    expect(card()).toHaveTextContent('Write in ChatGPT and your message shows here.');
    expect(within(card()).getByRole('button', { name: /^Upgrade/ })).toBeDisabled();
  });

  it('session ended: sign in, or the basic rewrite', async () => {
    const { card } = await open({ store: withNotes({ authExpired: true }) });
    expect(screen.queryByRole('status', { name: 'Loading credits' })).toBeNull(); // nobody is asking for them
    expect(within(card()).getByRole('button', { name: 'Sign in to upgrade' })).toBeEnabled();
    expect(within(card()).getByRole('button', { name: 'Use the basic rewrite' })).toBeEnabled();
    expect(card()).toHaveTextContent('write landing page copy');
  });

  it('offline: the basic rewrite, and back again', async () => {
    const { card } = await open();
    await offline(true);
    expect(card()).toHaveTextContent('Free, on this device');
    expect(screen.getByText('Offline. Basic rewrites still work.')).toBeInTheDocument();
    await offline(false);
    expect(card()).toHaveTextContent('1 credit');
  });

  it('no credits: the basic rewrite, when they return, and plans', async () => {
    const { card } = await open({ store: withNotes({ ...snapshot({ creditsBalance: 3, creditsResetAt: '2099-01-09T12:00:00Z' }), selectedOptimizeMode: 'advanced' }) });
    expect(within(card()).getByRole('button', { name: 'Use the basic rewrite' })).toBeEnabled();
    expect(card()).toHaveTextContent('Advanced needs 5 credits and you have 3. More on 9 Jan 2099.');
    expect(within(card()).getByRole('button', { name: 'See plans' })).toBeInTheDocument();
  });

  it('signed out: basic, General only, and sign-in where an account is needed', async () => {
    const { card } = await open({ store: { skipLogin: true, promptDb: { contextBlocks: [NOTES[3]], history: [], library: [] } } });
    expect(card()).toHaveTextContent('Free, on this device');
    expect(card()).toHaveTextContent('General');
    expect(screen.getByText('Needs a free account')).toBeInTheDocument();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByText(/credits left/)).toBeNull();
  });
});

describe('Home: the hero', () => {
  const hero = () => document.querySelector('.hero')!;
  it('stays full while someone writes, and is compact on the way back while a message waits', async () => {
    const { c, user } = await open({ page: chatPage() });
    expect(hero()).not.toHaveClass('small');
    await c.say({ text: 'plan a trip' });
    expect(hero()).not.toHaveClass('small');
    await user.click(screen.getByRole('tab', { name: 'Context' }));
    await user.click(screen.getByRole('tab', { name: 'Home' }));
    expect(hero()).toHaveClass('small');
    await c.say({ text: '' });
    await offline(true);
    expect(hero()).toHaveClass('small');
    await user.click(screen.getByRole('tab', { name: 'Context' }));
    await user.click(screen.getByRole('tab', { name: 'Home' }));
    expect(hero()).not.toHaveClass('small');
  });
});

describe('Home: notes', () => {
  it('+ adds them, and is a tick only when the page says so', async () => {
    const { c, user, card } = await open();
    await user.click(within(card()).getByRole('button', { name: 'Add 2 notes to your message' }));
    expect(c.toldPage('PANEL_ADD_NOTES')).toHaveLength(1);
    expect(within(card()).queryByRole('button', { name: 'Remove notes from your message' })).toBeNull();
    await c.say({ notes: 'added' });
    await user.click(within(card()).getByRole('button', { name: 'Remove notes from your message' }));
    expect(c.toldPage('PANEL_REMOVE_NOTES')).toHaveLength(1);
    await c.say({ notes: 'update' });
    expect(within(card()).getByRole('button', { name: 'Update the notes in your message' })).toBeInTheDocument();
  });

  it('says so when the page could not', async () => {
    const { user, card } = await open({ answers: { PANEL_ADD_NOTES: { ok: false } } });
    await user.click(within(card()).getByRole('button', { name: 'Add 2 notes to your message' }));
    expect(await screen.findByText("Couldn't add the notes. Check your message box.")).toBeInTheDocument();
  });

  it('without a note in use, it leads to Context', async () => {
    const { user, card } = await open({ store: signedIn() });
    expect(card()).toHaveTextContent('No notes on');
    await user.click(within(card()).getByRole('button', { name: 'Choose notes' }));
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Context');
  });
});

describe('Home: choices', () => {
  it('strategy and tone are saved for this site, and as the usual choice', async () => {
    const { c, user } = await open({ store: withNotes({ settings: { siteMemory: true, sites: { claude: { defaultStrategy: 'concise' }, chatgpt: { defaultTone: 'formal' } } } }) });
    expect(screen.getByRole('radio', { name: /Enhance/ })).toBeChecked();
    expect(screen.getByRole('button', { name: /^Tone/ })).toHaveTextContent('Formal');
    await user.click(screen.getByRole('radio', { name: /Elaborate/ }));
    expect(screen.getByRole('radio', { name: /Elaborate/ })).toBeChecked();
    await waitFor(() => expect(c.asked('UPDATE_SETTINGS')).toEqual([{ defaultStrategy: 'elaborate', sites: { claude: { defaultStrategy: 'concise' }, chatgpt: { defaultTone: 'formal', defaultStrategy: 'elaborate' } } }]));
    await user.click(screen.getByRole('button', { name: /^Tone/ }));
    expect(screen.getByRole('radio', { name: 'Formal' })).toHaveFocus();
    await user.click(screen.getByRole('radio', { name: 'Casual' }));
    await waitFor(() => expect(c.asked('UPDATE_SETTINGS')[1]).toMatchObject({ defaultTone: 'casual', sites: { chatgpt: { defaultTone: 'casual' } } }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('two quick choices do not undo each other', async () => {
    const { c, user } = await open({ store: withNotes({ settings: {} }) });
    c.answers.UPDATE_SETTINGS = (payload: object) => { c.api.storage.local.set({ settings: { ...c.data.settings, ...payload } }); return { success: true }; };
    await user.click(screen.getByRole('radio', { name: /Concise/ }));
    await user.click(screen.getByRole('switch', { name: /AI optimization/ }));
    await user.click(screen.getByRole('radio', { name: /Elaborate/ }));
    await c.settle();
    expect(c.data.settings).toMatchObject({ defaultStrategy: 'elaborate', openrouterEnabled: false, sites: { chatgpt: { defaultStrategy: 'elaborate' } } });
  });

  it('with site memory off, only the usual choice changes', async () => {
    const { c, user } = await open({ store: withNotes({ settings: { siteMemory: false, defaultStrategy: 'concise', sites: { chatgpt: { defaultStrategy: 'elaborate' } } } }) });
    expect(screen.getByRole('radio', { name: /Concise/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Enhance/ }));
    await waitFor(() => expect(c.asked('UPDATE_SETTINGS')).toEqual([{ defaultStrategy: 'enhance' }]));
  });

  it('AI optimization folds the mode away and makes it free', async () => {
    const { c, user, card } = await open();
    await user.click(screen.getByRole('switch', { name: /AI optimization/ }));
    await waitFor(() => expect(c.asked('UPDATE_SETTINGS')).toEqual([{ openrouterEnabled: false }]));
    expect(card()).toHaveTextContent('Free, on this device');
    expect(document.querySelector('.track')!.closest('[inert]')).not.toBeNull();
  });

  it('a mode is kept in storage and changes the cost', async () => {
    const { c, user, card } = await open();
    await user.click(screen.getByRole('button', { name: 'AI mode: Quick, 1 credit. Choose from a list' }));
    await user.click(screen.getByRole('menuitemradio', { name: /Advanced/ }));
    expect(c.data.selectedOptimizeMode).toBe('advanced');
    expect(card()).toHaveTextContent('5 credits');
  });

  it.each(['slider', 'list'])('a locked mode from the %s opens a sheet and does not become the mode', async (from) => {
    const { c, user } = await open();
    if (from === 'slider') {
      const track = screen.getByRole('slider');
      size(track, 344, 44);
      finger(track).down(22).move(320).rest().up();
    } else {
      await user.click(screen.getByRole('button', { name: /^AI mode/ }));
      expect(screen.getByRole('menuitemradio', { name: /Max/ })).toHaveTextContent('Ultra 🔒');
      await user.click(screen.getByRole('menuitemradio', { name: /Max/ }));
    }
    const sheet = await screen.findByRole('dialog', { name: 'Max needs Ultra' });
    expect(sheet).toHaveTextContent('costs 10 credits per upgrade');
    expect(sheet).toHaveTextContent('2,000 credits a month');
    expect(c.data.selectedOptimizeMode).not.toBe('max');
  });

  it('credits say what is left and what an upgrade costs', async () => {
    const { user } = await open();
    const row = screen.getByRole('button', { name: /342 of 500 credits left/ });
    expect(row).toHaveTextContent('Resets in 12 days');
    await user.click(row);
    expect(screen.getByRole('dialog', { name: 'Credits' })).toHaveTextContent(/Quick1 creditAdvanced5 creditsMax10 creditsBasic rewriteFree/);
  });
});

describe('Projects', () => {
  it('lists each with its notes, and General last with only its own', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: /^Project: PromptPro/ }));
    const all = within(screen.getByRole('dialog', { name: 'Projects' })).getAllByRole('radio');
    expect(all.map((r) => r.textContent)).toEqual(['PromptPro2 notes', 'Harbor Studio1 note', 'General1 note']);
    expect(all[0]).toBeChecked();
    expect(all[0]).toHaveFocus();
  });

  it('choosing one tells the worker, moves the tick, and closes', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: /^Project: PromptPro/ }));
    await user.click(screen.getByRole('radio', { name: /General/ }));
    expect(screen.getByRole('radio', { name: /General/ })).toBeChecked();
    expect(c.asked('CONTEXT_SET_PROJECT')).toEqual([{ id: null, site: 'chatgpt' }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a new one is made from the drawer, with a way back', async () => {
    const { c, user } = await open({ answers: { CONTEXT_SAVE_PROJECT: { ok: false, code: 'NAME_TAKEN', message: 'You already have a project called Acme.' } } });
    await user.click(screen.getByRole('button', { name: /^Project: PromptPro/ }));
    await user.click(screen.getByRole('button', { name: 'New project' }));
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await user.type(screen.getByLabelText('Name'), ' Acme {Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a project called Acme.');
    expect(screen.getByLabelText('Name')).toHaveValue(' Acme ');
    expect(c.asked('CONTEXT_SAVE_PROJECT')).toEqual([{ id: expect.any(String), name: 'Acme' }]);
    c.answers.CONTEXT_SAVE_PROJECT = { ok: true };
    await user.click(screen.getByRole('button', { name: /Try again|Create project/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [first, second] = c.asked('CONTEXT_SAVE_PROJECT');
    expect(second.id).toBe(first.id);
  });

  it('signed out, it asks to sign in', async () => {
    const { user } = await open({ store: { skipLogin: true } });
    await user.click(screen.getByRole('button', { name: /^Project: General/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Sign in to keep a separate set of notes for each client or project.');
  });
});

it('shows bars until the stored data is there', () => {
  fakeChrome({ store: withNotes() });
  render(<App />);
  expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0);
  fireEvent.scroll(document.querySelector('.pane')!);
});
