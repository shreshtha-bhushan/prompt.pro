import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from '../test/chrome';
import { noteWorker } from '../test/notes';
import * as handover from '../lib/handover';

const RULES = { id: 'r1', title: 'Rules', content: '- No emojis\n- Sound warm', projectId: 'p1', active: true, kind: 'rules' };
const VOICE = { id: 'n1', title: 'Voice', content: 'Warm.', projectId: 'p1', active: true, kind: null };
const DATES = { id: 'n2', title: 'Dates', content: 'March.', projectId: 'p1', active: false, kind: null };
const THEIRS = { id: 'n3', title: 'Harbor', content: 'Secret of another client.', projectId: 'p2', active: true, kind: null };
const REPLY = { ok: true, text: 'We measure every wall.', from: 'reply', url: CHAT_URL };

async function open({ blocks = [RULES, VOICE, DATES, THEIRS] as object[], answer = REPLY as unknown, handed = { ok: true, tabId: 100 } as handover.Handed | Promise<handover.Handed>, page = chatPage({ text: 'Draw the kitchen' }) as any, store = {} }: Record<string, any> = {}) {
  const worker = noteWorker();
  const c = fakeChrome({ store: signedIn({ promptDb: { history: [], library: [], contextBlocks: blocks, historyLimit: 50 }, ...store }), page, answers: { ...worker.answers, PANEL_READ_REPLY: answer } });
  worker.on(c);
  const handOver = vi.spyOn(handover, 'handOver').mockImplementation(async () => handed);
  render(<App />);
  await c.settle();
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Context' }));
  await user.click(screen.getByRole('button', { name: 'Project options' }));
  expect(c.toldPage('PANEL_READ_REPLY')).toEqual([]); // not before the press
  await user.click(screen.getByRole('menuitem', { name: 'Continue in another AI' }));
  const view = screen.getByRole('region', { name: 'Continue in another AI' });
  await c.settle();
  return { c, user, view, handOver, gets: () => within(view).getByRole('region', { name: /^What .* gets$/ }).textContent, flip: (name: string) => user.click(within(view).getByRole('switch', { name: new RegExp(`^${name}`) })) };
}
const NAME = 'Continue in another AI';
const gone = () => waitFor(() => expect(screen.queryByRole('region', { name: NAME })).toBeNull());
afterEach(() => { vi.restoreAllMocks(); });

describe(NAME, () => {
  it('starts with the draft, the rules, the notes that are on and the last reply, of this project only', async () => {
    const { c, gets, view } = await open();
    expect(gets()).toBe('I am continuing work from ChatGPT.\n\nNext step\nDraw the kitchen\n\nRules\n- No emojis\n- Sound warm\n\nVoice\nWarm.\n\nLast reply in ChatGPT\nWe measure every wall.');
    expect(c.toldPage('PANEL_READ_REPLY')).toHaveLength(1);
    expect(within(view).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Claude', 'Gemini', 'Grok']);
    expect(view).toHaveTextContent('Files, the rest of the chat and what ChatGPT remembers stay behind.');
  });

  it('leaves out what is switched off', async () => {
    const { gets, flip } = await open();
    await flip('Rules'); expect(gets()).not.toContain('No emojis');
    await flip('1 note'); expect(gets()).not.toContain('Warm.');
    await flip('Last reply'); expect(gets()).toBe('I am continuing work from ChatGPT.\n\nNext step\nDraw the kitchen');
  });

  it('takes the reply as the user edited it', async () => {
    const { user, gets, view } = await open();
    await user.click(within(view).getByRole('button', { name: 'Edit last reply in ChatGPT' }));
    const box = screen.getByLabelText('Text');
    await user.clear(box); await user.type(box, 'Only this.');
    await user.click(screen.getByRole('button', { name: 'Use this text' }));
    expect(gets()).toMatch(/Last reply in ChatGPT\nOnly this\.$/);
  });

  it('opens the chosen AI with exactly the text on the page, and closes', async () => {
    const { c, user, gets, view, handOver } = await open();
    await user.click(within(view).getByRole('radio', { name: 'Gemini' }));
    await user.clear(screen.getByLabelText('Next step')); await user.type(screen.getByLabelText('Next step'), 'Write the offer');
    const text = gets(); expect(text).toContain('Next step\nWrite the offer');
    await user.click(within(view).getByRole('button', { name: 'Open in Gemini' }));
    expect(handOver).toHaveBeenCalledTimes(1);
    expect(handOver.mock.calls[0][0]).toMatchObject({ to: 'gemini', text });
    expect(await screen.findByText('Ready in Gemini. You send it.')).toBeInTheDocument();
    await gone();
    expect(c.asked('TRACK_EVENT')).toEqual([{ eventName: 'continued', properties: { site: 'chatgpt', to: 'gemini', rules: 2, notes: 1, reply: true } }]);
  });

  it('sends no event when analytics are off', async () => {
    const { c, user } = await open({ store: { pp_analytics_opt_out: true } });
    await user.click(screen.getByRole('button', { name: 'Open in Claude' })); await gone();
    expect(c.asked('TRACK_EVENT')).toEqual([]);
  });

  it('offers the text when a draft is there, and tries the same tab again', async () => {
    const { user, handOver } = await open({ handed: { ok: false, code: 'DRAFT', tabId: 100 } });
    await user.click(screen.getByRole('button', { name: 'Open in Claude' }));
    const sheet = await screen.findByRole('dialog', { name: 'Claude has a draft' });
    expect(within(sheet).getByRole('button', { name: 'Copy the text' })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(handOver).toHaveBeenCalledTimes(2));
    expect(handOver.mock.calls[1][0].tabId).toBe(100);
  });

  it.each([['NO_REPLY', 'No reply found. Select its text in the chat, then read again.'], ['WRITING', "The reply isn't finished. Read it again when it is."], ['NOT_AT_END', 'Scroll to the end of the chat, then read again.'], ['NO_PAGE', "Couldn't reach the chat."]])('%s: says why, goes on without it, and reads again on a press', async (code, why) => {
    const { c, user, view, gets } = await open({ answer: { ok: false, code } });
    expect(view).toHaveTextContent(why); expect(gets()).not.toContain('Last reply');
    c.answers.PANEL_READ_REPLY = REPLY;
    await user.click(within(view).getByRole('button', { name: 'Read again' })); await c.settle();
    expect(gets()).toContain('Last reply in ChatGPT\nWe measure every wall.');
  });

  it('works without an open chat, for all four', async () => {
    const { c, view, gets } = await open({ page: null });
    expect(within(view).getAllByRole('radio')).toHaveLength(4);
    expect(gets()).toBe('I am continuing work from another chat.\n\nRules\n- No emojis\n- Sound warm\n\nVoice\nWarm.');
    expect(c.toldPage('PANEL_READ_REPLY')).toEqual([]);
  });

  it.each([['another project', { currentProjectId: 'p2' }], ['another account', signedIn({}, 'user_b')]])('%s closes it and stops what was under way', async (_name, change) => {
    const { c, user, handOver } = await open({ handed: new Promise(() => {}) });
    await user.click(screen.getByRole('button', { name: 'Open in Claude' }));
    const { stop } = handOver.mock.calls[0][0]; expect(stop.aborted).toBe(false);
    await c.store(change); await gone();
    expect(stop.aborted).toBe(true);
  });

  it('Back stops it as well', async () => {
    const { user, handOver, view } = await open({ handed: new Promise(() => {}) });
    await user.click(screen.getByRole('button', { name: 'Open in Claude' }));
    await user.click(within(view).getByRole('button', { name: 'Back' })); await gone();
    expect(handOver.mock.calls[0][0].stop.aborted).toBe(true);
  });

  it('shows a reply with code as text', async () => {
    const { gets, view } = await open({ answer: { ...REPLY, text: '<img src=x onerror=alert(1)>' } });
    expect(gets()).toContain('<img src=x onerror=alert(1)>'); expect(view.querySelector('img')).toBeNull();
  });
});
