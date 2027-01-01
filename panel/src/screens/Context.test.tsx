import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import '../../../shared/context-rules.js';
import { App } from '../App';
import { chatPage, fakeChrome, signedIn } from '../test/chrome';
import { noteWorker } from '../test/notes';

const NOTES = [
  { id: 'n1', title: 'React stack', content: 'Next.js and TypeScript.', projectId: 'p1', active: true },
  { id: 'n2', title: 'Launch date', content: 'Launch is in March.', projectId: 'p1', active: false, createdAt: new Date(new Date().getFullYear(), 0, 5, 12).toISOString(), source: { site: 'chatgpt', url: 'https://chatgpt.com/c/abc' } },
  { id: 'n4', title: 'Brand tone', content: 'Confident.', projectId: null, active: true }
];
const store = (blocks: object[] = NOTES, more: object = {}) => signedIn({ promptDb: { history: [], library: [], contextBlocks: blocks, historyLimit: 50 }, ...more });

async function open(options: Parameters<typeof fakeChrome>[0] = {}) {
  const c = fakeChrome({ store: store(), page: chatPage({ text: 'hello' }), ...options });
  render(<App />);
  await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Context' }));
  return { c, user, pane: screen.getByRole('tabpanel') };
}

describe('Context', () => {
  it("shows only the project's own notes, never General's", async () => {
    const { pane } = await open();
    expect(pane).toHaveTextContent('React stack');
    expect(pane).toHaveTextContent('Launch date');
    expect(pane).not.toHaveTextContent('Brand tone');
    expect(pane).toHaveTextContent('1 of 2 notes on');
  });

  it('filters and sorts the notes for the eye', async () => {
    const web = { id: 'n5', title: 'A guide', content: 'From the web, and long enough to be the longest.', projectId: 'p1', active: false, source: { site: 'web', url: 'https://example.com/a' } };
    const { user, pane } = await open({ store: store([...NOTES, web]) });
    const titles = () => within(pane).queryAllByRole('button', { name: /^Edit / }).map((b) => b.getAttribute('aria-label')!.slice(5));
    const pick = async (group: string, choice: string) => {
      await user.click(screen.getByRole('button', { name: /^Sort and filter/ }));
      const box = within(screen.getByRole('dialog', { name: 'Sort and filter' }));
      await user.click(within(box.getByRole('radiogroup', { name: group })).getByRole('radio', { name: choice }));
      await user.click(box.getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    expect(titles()).toEqual(['React stack', 'Launch date', 'A guide']);
    await pick('Sort', 'Name, A to Z');
    expect(titles()).toEqual(['A guide', 'Launch date', 'React stack']);
    await pick('On or off', 'Off');
    expect(titles()).toEqual(['A guide', 'Launch date']);
    await pick('Source', 'From a website');
    expect(titles()).toEqual(['A guide']);
    await pick('On or off', 'On');
    expect(pane).toHaveTextContent('No note fits these filters.');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(titles()).toEqual(['A guide', 'Launch date', 'React stack']);
  });

  it('a switch tells the worker, and shows at once', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('switch', { name: 'Launch date' }));
    expect(c.asked('CONTEXT_SET_ACTIVE')).toEqual([{ id: 'n2', active: true }]);
    expect(screen.getByRole('switch', { name: 'Launch date' })).toBeChecked();
  });

  it.each([
    ['add', NOTES, 'Not in your message yet', 'Add', 'PANEL_ADD_NOTES'],
    ['added', NOTES, 'In your ChatGPT message', 'Remove', 'PANEL_REMOVE_NOTES'],
    ['update', NOTES, 'Your message has older notes', 'Update', 'PANEL_ADD_NOTES'],
    ['update', NOTES.map((n) => ({ ...n, active: false })), 'Still in your ChatGPT message', 'Remove', 'PANEL_REMOVE_NOTES']
  ] as const)('%s: says where the notes are', async (notes, blocks, words, button, message) => {
    const { c, user, pane } = await open({ store: store([...blocks]), page: chatPage({ text: 'hello', notes }) });
    expect(pane).toHaveTextContent(words);
    await user.click(within(pane).getByRole('button', { name: button }));
    expect(c.toldPage(message)).toHaveLength(1);
  });

  it('without a chat there is nothing to add to', async () => {
    const { pane } = await open({ page: null });
    expect(pane).toHaveTextContent('Open a supported chat to add them');
    expect(within(pane).queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('shows exactly what would be added, and how much an upgrade reads', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'See what gets added' }));
    const sheet = screen.getByRole('dialog', { name: 'What ChatGPT gets' });
    const { formatAttachment } = (globalThis as any).PromptProContext;
    expect(sheet.querySelector('.paper')!.textContent).toBe(formatAttachment('PromptPro', [NOTES[0]]).trimEnd());
    expect(within(sheet).getByRole('region', { name: 'What an upgrade reads' })).toHaveTextContent('23 of 12,000 characters');
    await user.click(within(sheet).getByRole('button', { name: 'Add to my message' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('warns about a note that is too long to be read whole', async () => {
    const { pane, user } = await open({ store: store([{ ...NOTES[0], content: 'x'.repeat(5255) }]) });
    expect(pane).toHaveTextContent('1 note is too long for an upgrade, so it uses the first 4,000 characters.');
    await user.click(screen.getByRole('button', { name: 'See what gets added' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('First 4,000 of 5,255');
  });

  it('nothing saved yet: says what notes are for', async () => {
    const { pane, user } = await open({ store: store([]) });
    expect(pane).toHaveTextContent('Nothing saved for PromptPro');
    await user.click(within(pane).getAllByRole('button', { name: 'New note' }).at(-1)!);
    expect(screen.getByRole('dialog', { name: 'New note' })).toBeInTheDocument();
  });
});

describe('A note', () => {
  it('a new one goes to the project on screen, with one id for every try', async () => {
    const { c, user } = await open({ answers: { CONTEXT_SAVE_BLOCK: { ok: false, code: 'OFFLINE', message: "Couldn't save. Check your connection and try again." } } });
    await user.click(screen.getByRole('button', { name: 'New note' }));
    expect(screen.getByLabelText('Title')).toHaveFocus();
    await user.type(screen.getByLabelText('Title'), ' Voice ');
    await user.type(screen.getByLabelText('Note'), 'Short sentences.');
    await user.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save. Check your connection. Your text is still here.");
    expect(screen.getByLabelText('Note')).toHaveValue('Short sentences.');
    c.answers.CONTEXT_SAVE_BLOCK = { ok: true };
    await user.click(screen.getByRole('button', { name: /Try again|Save note/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [one, two] = c.asked('CONTEXT_SAVE_BLOCK');
    expect(one).toEqual({ id: expect.any(String), title: 'Voice', content: 'Short sentences.', projectId: 'p1', active: true, forAccount: 'user_a' });
    expect(two).toEqual(one);
  });

  it('spaces alone are not a note', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: 'New note' }));
    await user.type(screen.getByLabelText('Title'), 'Voice');
    await user.type(screen.getByLabelText('Note'), '   ');
    await user.click(screen.getByRole('button', { name: 'Save note' }));
    expect(c.asked('CONTEXT_SAVE_BLOCK')).toEqual([]);
  });

  it('an old one is edited, and moved with a menu inside the drawer', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: 'Edit React stack' }));
    const sheet = screen.getByRole('dialog', { name: 'Edit note' });
    expect(within(sheet).getByLabelText('Title')).toHaveValue('React stack');
    await user.click(within(sheet).getByRole('button', { name: 'Project PromptPro' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Harbor Studio' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(c.asked('CONTEXT_SAVE_BLOCK')).toEqual([{ id: 'n1', title: 'React stack', content: 'Next.js and TypeScript.', projectId: 'p2', forAccount: 'user_a' }]));
  });

  it('one from a chat says so, and opens that chat', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: 'Edit Launch date' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Saved from ChatGPT, 5 Jan.');
    await user.click(screen.getByRole('button', { name: 'Open the chat' }));
    expect(c.opened).toEqual(['https://chatgpt.com/c/abc']);
  });

  it('never opens an address that is not one of the four chats', async () => {
    const { user } = await open({ store: store([{ ...NOTES[1], source: { site: 'chatgpt', url: 'https://evil.example/c/abc' } }]) });
    await user.click(screen.getByRole('button', { name: 'Edit Launch date' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Saved from ChatGPT');
    expect(screen.queryByRole('button', { name: 'Open the chat' })).toBeNull();
  });

  it('at the limit of the plan, a sheet says so before the form', async () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ id: `x${i}`, title: `T${i}`, content: 'c', projectId: i < 2 ? 'p1' : null }));
    const { user } = await open({ store: store(five, { entitlementSnapshot: { ...signedIn().entitlementSnapshot, tier: 'free', limits: { contextBlocks: 5 } } }) });
    await user.click(screen.getByRole('button', { name: 'New note' }));
    expect(screen.getByRole('dialog', { name: 'All 5 notes are used' })).toHaveTextContent('The Free plan keeps 5 notes. Delete one you no longer need, or move to Plus for 100.');
  });

  it('deleting it offers Undo', async () => {
    const { c, user } = await open({ answers: { DELETE_LATER: { ok: true, key: 'k1' }, UNDO_DELETE: { ok: true } } });
    screen.getByRole('button', { name: 'Edit React stack' }).focus();
    await user.keyboard('{Delete}');
    await user.click(within(await screen.findByRole('dialog', { name: 'Delete this note?' })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(c.asked('DELETE_LATER')).toHaveLength(1));
    expect(c.asked('DELETE_LATER')).toEqual([{ kind: 'note', items: [{ id: 'n1', title: 'React stack', text: 'Next.js and TypeScript.' }], forAccount: 'user_a' }]);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(c.asked('UNDO_DELETE')).toEqual([{ key: 'k1', forAccount: 'user_a' }]);
  });

  it('asked from its editor, Keep goes back to what was typed', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: 'Edit React stack' }));
    await user.type(screen.getByLabelText('Title'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Delete note' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this note?' })).getByRole('button', { name: 'Keep' }));
    expect(within(screen.getByRole('dialog', { name: 'Edit note' })).getByLabelText('Title')).toHaveValue('React stack 2');
    expect(c.asked('DELETE_LATER')).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Delete note' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this note?' })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(c.asked('DELETE_LATER')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a right-click offers the same', async () => {
    const { user } = await open();
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Edit React stack' }), { button: 2, clientX: 20, clientY: 20 });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Edit', 'Delete']);
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(screen.getByRole('dialog', { name: 'Edit note' })).toBeInTheDocument();
  });
});

describe('A project', () => {
  it('can be renamed', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: 'Project options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename project' }));
    const name = screen.getByLabelText('Name');
    expect(name).toHaveValue('PromptPro');
    await user.clear(name);
    await user.type(name, 'PromptPro 2');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(c.asked('CONTEXT_SAVE_PROJECT')).toEqual([{ id: 'p1', name: 'PromptPro 2' }]));
  });

  it('is deleted only after a question that names its notes', async () => {
    const { c, user } = await open();
    await user.click(screen.getByRole('button', { name: 'Project options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete project' }));
    const sheet = screen.getByRole('dialog', { name: 'Delete PromptPro?' });
    expect(sheet).toHaveTextContent('This deletes the project and its 2 notes from this device and your account. You can’t undo it.');
    expect(c.asked('CONTEXT_DELETE_PROJECT')).toEqual([]);
    await user.click(within(sheet).getByRole('button', { name: 'Delete project' }));
    await waitFor(() => expect(c.asked('CONTEXT_DELETE_PROJECT')).toEqual([{ id: 'p1' }]));
  });

  it('General has no options', async () => {
    await open({ store: store(NOTES, { currentProjectId: null }) });
    expect(screen.queryByRole('button', { name: 'Project options' })).toBeNull();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Brand tone');
  });
});

describe('The account', () => {
  it('is asked for news when the panel opens; without an account nothing is sent', async () => {
    const { c } = await open();
    expect(c.asked('SYNC_ACCOUNT')).toHaveLength(1);
    expect(c.asked('REFRESH_ENTITLEMENT')).toHaveLength(1);
  });
  it('is not asked without one', async () => {
    const { c } = await open({ store: { skipLogin: true } });
    expect(c.sent.map((m) => m.type)).not.toContain('SYNC_ACCOUNT');
    expect(c.sent.map((m) => m.type)).not.toContain('REFRESH_ENTITLEMENT');
  });
  it('when it could not be reached, says so and tries again', async () => {
    const { c, user, pane } = await open({ store: store(NOTES, { syncStatus: { state: 'offline', at: 1 } }) });
    expect(pane).toHaveTextContent("Couldn't reach your account. This is what is saved on this device.");
    await user.click(within(pane).getByRole('button', { name: 'Try again' }));
    await act(async () => {});
    expect(c.asked('SYNC_ACCOUNT')).toHaveLength(2);
    vi.restoreAllMocks();
  });
});

describe('Copy to project', () => {
  const FROM = [{ id: 'n1', title: 'Voice', content: 'Warm.', projectId: 'p1', active: true, kind: null, source: { site: 'claude', url: 'https://claude.ai/chat/1' } }];
  async function copy(options: { store?: object; answers?: object; blocks?: object[] } = {}) {
    const worker = noteWorker();
    const at = await open({ store: store(options.blocks ?? FROM, options.store), answers: { ...worker.answers, ...options.answers } });
    worker.on(at.c);
    await at.user.click(screen.getByRole('button', { name: 'Edit Voice' }));
    const button = screen.queryByRole('button', { name: 'Copy to project' });
    return { ...at, button, pick: async (name: string) => { await at.user.click(button!); await at.user.click(screen.getByRole('menuitem', { name })); } };
  }

  it('offers every other place, and makes a copy that is off', async () => {
    const { c, user, button, pick } = await copy();
    await user.click(button!);
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Harbor Studio', 'General']);
    await user.keyboard('{Escape}');
    await pick('Harbor Studio');
    expect(await screen.findByText('Copied to Harbor Studio')).toBeInTheDocument();
    const [sent] = c.asked('CONTEXT_SAVE_BLOCK');
    expect(sent).toEqual({ id: expect.any(String), title: 'Voice', content: 'Warm.', projectId: 'p2', source: FROM[0].source, active: false, forAccount: 'user_a' });
    expect(sent.id).not.toBe('n1');
    expect(c.data.promptDb.contextBlocks[0]).toEqual(FROM[0]);
  });

  it('is not there for a new note, or when there is no other place', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'New note' }));
    expect(screen.queryByRole('button', { name: 'Copy to project' })).toBeNull();
    document.body.replaceChildren();
    const { button } = await copy({ store: { projects: [], currentProjectId: null }, blocks: [{ ...FROM[0], projectId: null }] });
    expect(button).toBeNull();
  });

  it('Undo deletes the copy only, and says so when it could not', async () => {
    const one = await copy();
    await one.pick('General');
    await one.user.click(await screen.findByRole('button', { name: 'Undo' }));
    const [sent] = one.c.asked('CONTEXT_SAVE_BLOCK');
    expect(one.c.asked('CONTEXT_DELETE_BLOCK')).toEqual([{ id: sent.id }]);
    await waitFor(() => expect(one.c.data.promptDb.contextBlocks.map((b: any) => b.id)).toEqual(['n1']));
    document.body.replaceChildren();
    const two = await copy({ answers: { CONTEXT_DELETE_BLOCK: { ok: false, code: 'OFFLINE' } } });
    await two.pick('Harbor Studio');
    await two.user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Delete the copy in Harbor Studio.")).toBeInTheDocument();
  });

  it('is off while there are unsaved words', async () => {
    const { user, button } = await copy();
    await user.type(screen.getByLabelText('Note'), '!');
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText('Note'), '{Backspace}');
    expect(button).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Project PromptPro' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'General' }));
    expect(button).toBeDisabled();
  });

  it('at the limit of the plan nothing is copied', async () => {
    const five = [FROM[0], ...Array.from({ length: 4 }, (_, i) => ({ ...FROM[0], id: `x${i}`, title: `T${i}` }))];
    const { c, pick } = await copy({ blocks: five, store: { entitlementSnapshot: { ...signedIn().entitlementSnapshot, tier: 'free', limits: { contextBlocks: 5 } } } });
    await pick('General');
    expect(screen.getByRole('dialog', { name: 'All 5 notes are used' })).toBeInTheDocument();
    expect(c.asked('CONTEXT_SAVE_BLOCK')).toEqual([]);
  });

  it.each([
    ['PROJECT_GONE', 'That project no longer exists. Choose another.'],
    ['ACCOUNT_CHANGED', "You've switched accounts."]
  ])('%s: says so, and copies nothing', async (code, message) => {
    const { c, pick } = await copy({ answers: { CONTEXT_SAVE_BLOCK: { ok: false, code, message } } });
    await pick('Harbor Studio');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(c.data.promptDb.contextBlocks).toHaveLength(1);
  });
});
