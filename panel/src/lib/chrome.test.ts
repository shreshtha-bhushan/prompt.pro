import { describe, expect, it } from 'vitest';
import { ask } from './chrome';
import { fakeChrome } from '../test/chrome';

describe('ask', () => {
  it('sends the type with its payload and gives the answer', async () => {
    const c = fakeChrome({ answers: { SAVE_PROMPT: { ok: true, id: 'x' } } });
    expect(await ask('SAVE_PROMPT', { title: 'A' })).toEqual({ ok: true, id: 'x' });
    expect(c.sent).toEqual([{ type: 'SAVE_PROMPT', payload: { title: 'A' } }]);
  });

  it('answers OFFLINE when the worker is gone or says nothing', async () => {
    fakeChrome({ answers: { A: () => { throw new Error('The message port closed'); }, B: undefined } });
    expect(await ask('A')).toMatchObject({ ok: false, code: 'OFFLINE' });
    expect(await ask('B')).toMatchObject({ ok: false, code: 'OFFLINE' });
  });
});
