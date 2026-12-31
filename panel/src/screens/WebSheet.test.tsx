import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { fakeChrome, signedIn } from '../test/chrome';
import { noteWorker } from '../test/notes';

const CLIP = { id: 'w1', text: 'It costs 9 dollars.', cut: false, title: 'Prices', source: { site: 'web', url: 'https://www.example.com/pricing' }, windowId: 1, at: Date.now() };
const NOTE = { id: 'n1', title: 'Voice', content: 'Warm.', projectId: 'p1', active: true, kind: null };

async function open(store: object = {}, blocks: object[] = [NOTE]) {
  const worker = noteWorker();
  const c = fakeChrome({ store: signedIn({ promptDb: { history: [], library: [], contextBlocks: blocks, historyLimit: 50 }, ...store }), answers: worker.answers });
  worker.on(c);
  const windowId = (await c.api.windows.getCurrent()).id;
  render(<App />);
  await c.settle();
  const send = async (more: object = {}) => { await act(async () => { await c.api.storage.session.set({ webClip: { ...CLIP, windowId, ...more } }); }); await c.settle(); };
  return { c, user: userEvent.setup(), send, sheet: () => screen.findByRole('dialog', { name: 'Save to project' }) };
}

describe('Text from a page', () => {
  it('is saved only on a press, switched off, with its address', async () => {
    const { c, user, send, sheet } = await open();
    await send(); const box = await sheet();
    expect(c.asked('CONTEXT_SAVE_BLOCK')).toEqual([]);
    expect(within(box).getByRole('switch')).not.toBeChecked();
    expect(box).toHaveTextContent('Added as a quote, not as an instruction');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(c.asked('CONTEXT_SAVE_BLOCK')).toEqual([expect.objectContaining({ id: 'w1', title: 'Prices', content: CLIP.text, projectId: 'p1', active: false, source: CLIP.source })]));
    expect(await screen.findByText(/^Saved to /)).toBeInTheDocument();
  });

  it('of one of the four chats is the usual note, switched on', async () => {
    const { send, sheet } = await open();
    await send({ source: { site: 'claude', url: null } }); const box = await sheet();
    expect(within(box).getByRole('switch')).toBeChecked(); expect(box).toHaveTextContent('From Claude');
  });

  it('keeps the words and says why when the save fails', async () => {
    const { c, user, send, sheet } = await open();
    c.answers.CONTEXT_SAVE_BLOCK = { ok: false, code: 'NETWORK', message: "Couldn't save. Check your connection and try again." };
    await send(); const box = await sheet();
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    expect(await within(box).findByText(/Check your connection/)).toBeInTheDocument();
    expect(within(box).getByRole('textbox', { name: 'Text' })).toHaveValue(CLIP.text);
  });

  it('is not shown in the panel of another window', async () => {
    const { c, send } = await open(); await send({ windowId: 999 });
    expect(screen.queryByRole('dialog')).toBeNull(); expect(c.session.webClip).toBeTruthy();
  });

  it('sends no event when analytics are off', async () => {
    const { c, user, send, sheet } = await open({ pp_analytics_opt_out: true });
    await send(); await user.click(within(await sheet()).getByRole('button', { name: 'Save' }));
    await screen.findByText(/^Saved to /); expect(c.asked('TRACK_EVENT')).toEqual([]);
  });
});

describe('A note from a page', () => {
  it.each([['https://www.example.com/pricing', 'From example.com.', true], [null, 'From a web page.', false], ['javascript:alert(1)', 'From', false]])('%s', async (url, says, opens) => {
    const { user } = await open({}, [{ ...NOTE, source: { site: 'web', url } }]);
    await user.click(screen.getByRole('tab', { name: 'Context' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent(says);
    await user.click(screen.getByRole('button', { name: 'Edit Voice' }));
    expect(!!screen.queryByRole('button', { name: 'Open the page' })).toBe(opens);
  });
});
