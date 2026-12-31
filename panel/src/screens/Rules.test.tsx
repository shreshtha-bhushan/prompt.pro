import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { chatPage, fakeChrome, signedIn } from '../test/chrome';
import { noteWorker } from '../test/notes';

const FIVE = ['No more than 60 words', 'Never say “cheap” or “best”', 'Always mention “free visit”', 'No emojis', 'Sound warm'];
const rules = (list = FIVE, more: object = {}) => ({ id: 'r1', title: 'Rules', content: list.map((r) => `- ${r}`).join('\n'), projectId: 'p1', active: true, kind: 'rules', ...more });
const VOICE = { id: 'n1', title: 'Voice', content: 'Warm.', projectId: 'p1', active: true, kind: null };
const DATES = { id: 'n2', title: 'Dates', content: 'March.', projectId: 'p1', active: false, kind: null };

async function open(blocks: object[], { answers = {}, ...more }: Record<string, any> = {}) {
  const worker = noteWorker();
  const c = fakeChrome({
    store: signedIn({ promptDb: { history: [], library: [], contextBlocks: blocks, historyLimit: 50 }, ...more }),
    page: chatPage({ text: 'hello' }), answers: { ...worker.answers, ...answers }
  });
  worker.on(c);
  render(<App />);
  await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Context' }));
  const pane = document.getElementById('p-context')!;
  return {
    c, user, pane,
    row: () => within(pane).queryByRole('button', { name: /^Rules/ }),
    page: async () => { await user.click(within(pane).getByRole('button', { name: /^Rules/ })); return screen.getByRole('region', { name: 'Rules' }); },
    lines: () => (c.data.promptDb.contextBlocks.find((b: any) => b.kind === 'rules' && b.projectId === 'p1')?.content ?? '').split('\n'),
    saved: () => c.asked('CONTEXT_SAVE_BLOCK')
  };
}
const dialog = (name: string) => screen.getByRole('dialog', { name });
/** It asks first, in the same drawer */
const drop = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Delete rule' }));
  await user.click(within(dialog('Delete this rule?')).getByRole('button', { name: 'Delete' }));
};
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
afterEach(() => { vi.restoreAllMocks(); });

describe('Rules in Context', () => {
  it('without rules: one row that says what they are for, and no switch', async () => {
    const { row } = await open([VOICE]);
    expect(row()).toHaveTextContent('RulesWhat every reply must follow');
    expect(screen.queryByRole('switch', { name: 'Rules' })).toBeNull();
  });

  it('is there for a project that has nothing yet', async () => {
    const { row, pane } = await open([]);
    expect(pane).toHaveTextContent('Nothing saved for PromptPro');
    expect(row()).toBeInTheDocument();
  });

  it('with rules: how many, the first one, and a switch', async () => {
    const { c, user, row } = await open([VOICE, rules()]);
    expect(row()).toHaveTextContent('5 rules. No more than 60 words');
    await user.click(screen.getByRole('switch', { name: 'Rules' }));
    expect(c.asked('CONTEXT_SET_ACTIVE')).toEqual([{ id: 'r1', active: false }]);
    expect(screen.getByRole('switch', { name: 'Rules' })).not.toBeChecked();
  });

  it('is no note in the list, is counted apart, and comes first in what the chat gets', async () => {
    const { user, pane } = await open([VOICE, DATES, rules(['No emojis'])]);
    expect(within(pane).queryByRole('button', { name: 'Edit Rules' })).toBeNull();
    expect(pane).toHaveTextContent('1 of 2 notes on, 1 rule on');
    await user.click(screen.getByRole('button', { name: 'See what gets added' }));
    expect(screen.getByRole('dialog').querySelector('.paper')!.textContent).toMatch(/^Context: PromptPro\n\nRules\n- No emojis\n\nVoice/);
  });

  it('without other notes there are only rules to count', async () => {
    const { user, pane } = await open([rules(['No emojis', 'Never say “cheap”'])]);
    expect(pane).toHaveTextContent('2 rules on');
    expect(pane).not.toHaveTextContent(/\d notes?/);
    await user.click(screen.getByRole('switch', { name: 'Rules' }));
    expect(pane).toHaveTextContent('Rules off');
  });

  it('General has none, and neither has someone without an account', async () => {
    const { row } = await open([{ ...VOICE, projectId: null }], { currentProjectId: null });
    expect(row()).toBeNull();
  });

  it('never shows the rules of another project', async () => {
    const { pane, row } = await open([rules(['Only for Harbor'], { projectId: 'p2' })]);
    expect(pane).not.toHaveTextContent('Only for Harbor');
    expect(row()).toHaveTextContent('What every reply must follow');
  });
});

describe('The Rules page', () => {
  it('names the project, and says how each rule is checked', async () => {
    const page = await (await open([rules()])).page();
    expect(page).toHaveTextContent('PromptPro');
    expect(page).toHaveTextContent('Added first with this project’s notes.');
    expect(page).toHaveTextContent('Rules are checked on this device, only when you press the button.');
    expect(within(page).getByRole('button', { name: /No more than 60 words/ })).toHaveTextContent('Counts the words in the reply');
    expect(within(page).getByRole('button', { name: /Sound warm/ })).toHaveTextContent('You check this one');
  });

  it('without rules it says how to write one', async () => {
    const { page, user } = await open([]);
    const it = await page();
    expect(it).toHaveTextContent('Write one in your own words, such as “No more than 60 words”.');
    await user.click(within(it).getAllByRole('button', { name: 'New rule' }).at(-1)!);
    expect(dialog('New rule')).toBeInTheDocument();
  });

  it('shows a rule as text, whatever is in it', async () => {
    const page = await (await open([rules(['<img src=x onerror=alert(1)>'])])).page();
    expect(page).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(page.querySelector('img')).toBeNull();
  });
});

describe('A switch for each rule', () => {
  const one = (text: string) => screen.getByRole('switch', { name: `Use “${text}”` });

  it('turns off one: the chat gets the others, and the row says how many are on', async () => {
    const { c, user, page, pane, row } = await open([VOICE, rules(['No emojis', 'Sound warm', 'Use “guests”'])]);
    await page();
    expect(one('No emojis')).toBeChecked();
    await user.click(one('No emojis'));
    expect(c.asked('CONTEXT_SET_RULE')).toEqual([{ id: 'r1', rule: 'No emojis', on: false }]);
    await waitFor(() => expect(one('No emojis')).not.toBeChecked());
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(row()).toHaveTextContent('2 of 3 rules on. Sound warm'));
    await user.click(within(pane).getByRole('button', { name: 'See what gets added' }));
    expect(screen.getByRole('dialog').querySelector('.paper')!.textContent).toMatch(/Rules\n- Sound warm\n- Use “guests”\n\nVoice/);
  });

  it('a changed rule stays off, one that is written again is on', async () => {
    const { user, page, saved } = await open([rules(['a1', 'b2'], { off: ['a1'] })]);
    const it = await page();
    await user.click(within(it).getByRole('button', { name: /^a1/ }));
    await user.clear(screen.getByLabelText('Rule'));
    await user.type(screen.getByLabelText('Rule'), 'a9{Enter}');
    await gone();
    expect(saved().at(-1)).toMatchObject({ content: '- a9\n- b2', off: ['a9'] });
    await waitFor(() => expect(one('a9')).not.toBeChecked());
    await user.click(within(it).getByRole('button', { name: /^a9/ }));
    await drop(user);
    await gone();
    await user.click(within(it).getByRole('button', { name: 'New rule' }));
    await user.type(screen.getByLabelText('Rule'), 'a9{Enter}');
    await gone();
    expect(saved().at(-1)).toMatchObject({ content: '- b2\n- a9', off: [] });
  });

  it('with none on there is nothing to check', async () => {
    const { page } = await open([rules(['a1'], { off: ['a1'] })]);
    expect(within(await page()).getByRole('button', { name: 'Turn on a rule to check' })).toBeDisabled();
  });
});

describe('Writing a rule', () => {
  it('the first one makes the note, Enter saves, and the line below says how it is checked', async () => {
    const { page, user, saved } = await open([]);
    await user.click(within(await page()).getAllByRole('button', { name: 'New rule' })[0]);
    const field = screen.getByLabelText('Rule');
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('maxlength', '200');
    expect(dialog('New rule')).toHaveTextContent('Put exact words in quotes, and we can look for them.');
    await user.type(field, 'No emojis');
    expect(screen.getByRole('dialog')).toHaveTextContent('Looks for emojis');
    await user.type(field, ' in headings');
    expect(screen.getByRole('dialog')).toHaveTextContent('You check this one');
    await user.keyboard('{Enter}');
    await gone();
    expect(saved()).toEqual([{ id: expect.any(String), title: 'Rules', content: '- No emojis in headings', projectId: 'p1', kind: 'rules', active: true, forAccount: 'user_a' }]);
    expect(screen.getByRole('region', { name: 'Rules' })).toHaveTextContent('No emojis in headings');
  });

  it('the next one, and a change, keep all others and the title', async () => {
    const { page, user, saved, lines } = await open([rules(['a1', 'b2'], { title: 'House rules' })]);
    const it = await page();
    await user.click(within(it).getByRole('button', { name: 'New rule' }));
    await user.type(screen.getByLabelText('Rule'), 'c3{Enter}');
    await gone();
    await user.click(within(it).getByRole('button', { name: /^a1/ }));
    expect(screen.getByLabelText('Rule')).toHaveValue('a1');
    await user.clear(screen.getByLabelText('Rule'));
    await user.type(screen.getByLabelText('Rule'), 'a9{Enter}');
    await gone();
    expect(lines()).toEqual(['- a9', '- b2', '- c3']);
    expect(saved()[0]).toEqual({ id: 'r1', title: 'House rules', content: '- a1\n- b2\n- c3', projectId: 'p1', forAccount: 'user_a' });
  });

  it('spaces alone are not a rule', async () => {
    const { page, user, saved } = await open([]);
    await user.click(within(await page()).getAllByRole('button', { name: 'New rule' })[0]);
    await user.type(screen.getByLabelText('Rule'), '   {Enter}');
    expect(saved()).toEqual([]);
    await user.type(screen.getByLabelText('Rule'), '•{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Write the rule in words.');
    expect(saved()).toEqual([]);
  });

  it('more than an upgrade can read is refused, and the words stay', async () => {
    const { page, user, saved } = await open([rules(Array.from({ length: 20 }, () => 'x'.repeat(197)))]);
    await user.click(within(await page()).getByRole('button', { name: 'New rule' }));
    await user.type(screen.getByLabelText('Rule'), 'One more{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent("That's more rules than an upgrade can read. Shorten or delete one.");
    expect(screen.getByLabelText('Rule')).toHaveValue('One more');
    expect(saved()).toEqual([]);
  });

  it('at the limit of the plan the first rule is refused before the form, a next one is not', async () => {
    const free = { entitlementSnapshot: { ...signedIn().entitlementSnapshot, tier: 'free', limits: { contextBlocks: 5 } } };
    const notes = (n: number) => Array.from({ length: n }, (_, i) => ({ ...VOICE, id: `x${i}` }));
    const full = await open(notes(5), free);
    await full.user.click(within(await full.page()).getAllByRole('button', { name: 'New rule' })[0]);
    expect(dialog('All 5 notes are used')).toBeInTheDocument();
    document.body.replaceChildren();
    const has = await open([...notes(4), rules()], free);
    await has.user.click(within(await has.page()).getByRole('button', { name: 'New rule' }));
    expect(dialog('New rule')).toBeInTheDocument();
  });

  it('without a connection the words stay, and Try again uses the same id', async () => {
    let offline = true;
    const worker = noteWorker();
    const { c, page, user, saved, lines } = await open([], { answers: {
      CONTEXT_SAVE_BLOCK: (sent: any) => (offline ? { ok: false, code: 'OFFLINE' } : worker.answers.CONTEXT_SAVE_BLOCK(sent))
    } });
    worker.on(c);
    await user.click(within(await page()).getAllByRole('button', { name: 'New rule' })[0]);
    await user.type(screen.getByLabelText('Rule'), 'No emojis{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Your text is still here.');
    offline = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await gone();
    expect(lines()).toEqual(['- No emojis']);
    expect(saved()[1]).toEqual(saved()[0]);
  });

  it('rules from another device: says so, and the next Save adds this one to them', async () => {
    const message = 'Rules were added on another device. Check them, then save yours again.';
    let first = true;
    const worker = noteWorker();
    const { c, page, user, lines } = await open([VOICE], { answers: {
      CONTEXT_SAVE_BLOCK: (sent: any) => {
        if (!first) return worker.answers.CONTEXT_SAVE_BLOCK(sent);
        first = false;
        void c.api.storage.local.set({ promptDb: { ...c.data.promptDb, contextBlocks: [VOICE, rules(['Theirs'], { id: 'r9' })] } });
        return { ok: false, code: 'RULES_EXIST', message };
      }
    } });
    worker.on(c);
    await user.click(within(await page()).getAllByRole('button', { name: 'New rule' })[0]);
    await user.type(screen.getByLabelText('Rule'), 'Mine{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Rule')).toHaveValue('Mine');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await gone();
    expect(lines()).toEqual(['- Theirs', '- Mine']);
    expect(c.data.promptDb.contextBlocks).toHaveLength(2);
  });
});

describe('Rules that changed on another computer, which this one has not heard of', () => {
  const elsewhere = async (mine: string[], theirs: string[]) => {
    const at = await open([rules(mine)]);
    const get = at.c.answers.GET_CONTEXT as () => object;
    at.c.answers.GET_CONTEXT = async (how: any) => {
      if (how?.refresh === 'now') void at.c.api.storage.local.set({ promptDb: { ...at.c.data.promptDb, contextBlocks: [rules(theirs)] } });
      return get();
    };
    return at;
  };

  it('a new rule comes after theirs', async () => {
    const at = await elsewhere(['one'], ['one', 'from A']);
    await at.user.click(within(await at.page()).getByRole('button', { name: 'New rule' }));
    await at.user.type(screen.getByLabelText('Rule'), 'from B{Enter}');
    await gone();
    expect(at.lines()).toEqual(['- one', '- from A', '- from B']);
  });

  it('deleting the only rule here leaves theirs', async () => {
    const at = await elsewhere(['one'], ['one', 'from A']);
    await at.user.click(within(await at.page()).getByRole('button', { name: /^one/ }));
    await drop(at.user);
    await gone();
    expect(at.lines()).toEqual(['- from A']);
    expect(at.c.asked('CONTEXT_DELETE_BLOCK')).toEqual([]);
  });

  it('without a connection nothing is changed, and the text stays', async () => {
    const at = await open([rules(['one'])], { answers: { GET_CONTEXT: (how: any) => (how?.refresh === 'now' ? { ok: false, code: 'OFFLINE' } : { ok: true, state: {} }) } });
    await at.user.click(within(await at.page()).getByRole('button', { name: 'New rule' }));
    await at.user.type(screen.getByLabelText('Rule'), 'two{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Your text is still here.');
    expect(at.saved()).toEqual([]);
  });
});

describe('Deleting a rule', () => {
  async function remove(at: Awaited<ReturnType<typeof open>>, name: RegExp) {
    const page = screen.queryByRole('region', { name: 'Rules' }) ?? await at.page();
    await at.user.click(within(page).getByRole('button', { name }));
    await drop(at.user);
    await gone();
  }

  it('Undo puts it back at its place, and keeps a rule that was added since', async () => {
    const at = await open([rules(['a1', 'b2', 'c3'])]);
    await remove(at, /^b2/);
    expect(at.lines()).toEqual(['- a1', '- c3']);
    expect(screen.getByRole('status', { name: '' })).toBeInTheDocument();
    await at.c.store({ promptDb: { ...at.c.data.promptDb, contextBlocks: [rules(['a1', 'c3', 'd4'])] } });
    await at.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(at.lines()).toEqual(['- a1', '- b2', '- c3', '- d4']));
  });

  it('the last one takes the note with it, and Undo brings both back, still off', async () => {
    const at = await open([VOICE, rules(['a1'], { active: false })]);
    await remove(at, /^a1/);
    expect(at.c.asked('CONTEXT_DELETE_BLOCK')).toEqual([{ id: 'r1' }]);
    expect(screen.getByText('Rule deleted')).toBeInTheDocument();
    await at.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(at.lines()).toEqual(['- a1']));
    expect(at.c.data.promptDb.contextBlocks.find((b: any) => b.kind === 'rules').active).toBe(false);
  });

  it('that did not work says so, and the rule stays', async () => {
    const at = await open([rules(['a1', 'b2'])], { answers: { CONTEXT_SAVE_BLOCK: { ok: false, code: 'OFFLINE' } } });
    await at.user.click(within(await at.page()).getByRole('button', { name: /^a1/ }));
    await drop(at.user);
    expect(await screen.findByText("Couldn't delete. Check your connection and try again.")).toBeInTheDocument();
    expect(at.lines()).toEqual(['- a1', '- b2']);
  });

  it('a rule that changed on another device meanwhile is not mixed up with the one beside it', async () => {
    const at = await open([rules(['a1', 'b2', 'c3'])]);
    await at.user.click(within(await at.page()).getByRole('button', { name: /^b2/ }));
    await at.c.store({ promptDb: { ...at.c.data.promptDb, contextBlocks: [rules(['new', 'a1', 'b2', 'c3'])] } });
    await drop(at.user);
    await gone();
    expect(at.lines()).toEqual(['- new', '- a1', '- c3']);
  });
});

describe('Another project or account', () => {
  it('closes the page and the drawer, and nothing is saved', async () => {
    const at = await open([rules(['a1'])]);
    await at.user.click(within(await at.page()).getByRole('button', { name: 'New rule' }));
    await at.user.type(screen.getByLabelText('Rule'), 'Half a ru');
    await at.c.store({ currentProjectId: 'p2' });
    await gone();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Rules' })).toBeNull());
    expect(at.saved()).toEqual([]);
    const next = signedIn({}, 'user_b');
    await at.c.store({ currentProjectId: 'p1' });
    await at.page();
    await at.c.store({ authSession: next.authSession, contextMeta: next.contextMeta });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Rules' })).toBeNull());
    expect(at.saved()).toEqual([]);
  });

  it('a save that is on its way when the project changes goes where it was meant', async () => {
    let answer!: () => void;
    const at = await open([rules(['a1']), rules(['z9'], { id: 'r2', projectId: 'p2' })]);
    const get = at.c.answers.GET_CONTEXT as () => object;
    await at.user.click(within(await at.page()).getByRole('button', { name: 'New rule' }));
    at.c.answers.GET_CONTEXT = async () => { await new Promise<void>((r) => { answer = r; }); return get(); };
    await at.user.type(screen.getByLabelText('Rule'), 'b2{Enter}');
    await at.c.store({ currentProjectId: 'p2' });
    answer();
    await waitFor(() => expect(at.saved()).toHaveLength(1));
    expect(at.saved()[0]).toMatchObject({ id: 'r1', projectId: 'p1', content: '- a1\n- b2' });
  });
});
