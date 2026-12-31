/** Where the panel uses its star, sounds and changing numbers. It works without them: `npm run test:plain` shows that. */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { sound } from '@ui/lib/sound';
import { CHAT_URL, chatPage, fakeChrome, signedIn } from './test/chrome';
import { finger, size } from '@ui/test/gesture';
import { moves } from './test/setup';
import { ModeSlider } from '@ui/ModeSlider';
import { SwitchRow } from '@ui/Switch';

const PROMPT = { id: 'l1', owner: 'user_a', title: 'Code reviewer', text: 'Review the code below.', tags: [] };
const DONE = {
  id: 'u1', owner: 'user_a', tabId: 1, url: CHAT_URL, siteId: 'chatgpt', projectId: null, projectName: '', blocks: [], text: 'hello', strategy: 'enhance', tone: 'professional',
  mode: 'quick', basic: false, cost: 1, state: 'sent', left: false, startedAt: Date.now()
};
let order: string[];
let played: ReturnType<typeof vi.spyOn>;

/** Movements last as long as they say, and every star has a size. */
beforeEach(() => {
  // Time passes only when a test says so. Testing Library knows only Jest's clock.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  order = [];
  played = vi.spyOn(sound, 'play').mockImplementation((name) => { order.push(name); });
  const rect = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function star(this: Element) { return this.classList.contains('go') ? { left: 90, top: 500, width: 17, height: 17 } as DOMRect : rect.call(this); });
  Element.prototype.animate = function animate(_f, options) {
    const ms = Number((options as KeyframeAnimationOptions).duration);
    moves.push({ el: this, ms });
    if (this.classList.contains('comet')) order.push('star');
    let end = () => {};
    const finished = new Promise<void>((r) => { end = r; setTimeout(r, ms); });
    return { finished, cancel() {}, finish: () => end() } as unknown as Animation;
  };
});

async function open(more: object = {}, text = 'hello') {
  let box = text;
  const c = fakeChrome({
    store: signedIn({ promptDb: { history: [], library: [PROMPT], contextBlocks: [], historyLimit: 50 }, ...more }), page: chatPage({ text: box, score: 40 }),
    answers: {
      PANEL_READ: () => ({ ok: true, text: box, blocks: [], url: CHAT_URL }),
      PANEL_WRITE: ({ text, expected }: any) => {
        if (expected !== box) return { ok: false, code: 'CHANGED', now: box };
        order.push('written');
        const previous = box;
        box = text;
        return { ok: true, previous, written: text };
      },
      START_UPGRADE: async () => { await c.api.storage.local.set({ upgrades: [{ ...DONE }] }); return { ok: true, id: 'u1' }; },
      CLOSE_UPGRADE: { ok: true }
    }
  });
  render(<App />);
  await pass(0);
  return { c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }), get box() { return box; } };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
async function upgraded() {
  const p = await open();
  await p.user.click(screen.getByRole('button', { name: /^Upgrade/ }));
  await pass(0);
  await act(() => p.c.api.storage.local.set({ upgrades: [{ ...DONE, state: 'done', result: { rewritten: 'Hello there.', score: { before: 40, after: 91 }, contextUsed: [] } }] }));
  return p;
}

describe('the star that leaves', () => {
  it('after Replace: the message is written, then the star, then the label, then the page', async () => {
    const p = await upgraded();
    await pass(700); // the score
    order = [];
    const button = screen.getByRole('button', { name: 'Replace message' });
    await p.user.click(button);
    await pass(0);
    expect(p.box).toBe('Hello there.');
    expect(order).toEqual(['written', 'star']);
    expect(button).toHaveAccessibleName('Replace message');
    await pass(320);
    expect(order).toEqual(['written', 'star', 'done']);
    expect(button).toHaveAccessibleName('Replaced');
    expect(document.querySelector('.push.gone')).toBeNull();
    await pass(700);
    expect(screen.getByText('Message replaced')).toBeInTheDocument();
    expect(document.querySelector('.comet')).toBeNull();
  });

  it('after Insert in the Library: the same, and Undo comes last', async () => {
    const p = await open({}, '');
    await p.user.click(screen.getByRole('tab', { name: 'Library' }));
    order = [];
    const button = screen.getByRole('button', { name: 'Insert' });
    await p.user.click(button);
    await pass(0);
    expect(order).toEqual(['written', 'star']);
    await pass(320);
    expect(order).toEqual(['written', 'star', 'done']);
    expect(button).toHaveAccessibleName('Inserted');
    await pass(450);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it.each([['Replace message', 'Replaced', upgraded], ['Insert', 'Inserted', async () => {
    const p = await open({}, '');
    await p.user.click(screen.getByRole('tab', { name: 'Library' }));
    return p;
  }]] as const)('%s, pressed twice, writes and flies once', async (name, says, start) => {
    const p = await start();
    await pass(700);
    order = [];
    const button = screen.getByRole('button', { name });
    await p.user.dblClick(button);
    await pass(320);
    expect(button).toHaveAccessibleName(says);
    await pass(800);
    expect(order).toEqual(['written', 'star', 'done']);
    expect(document.querySelector('.sheet')).toBeNull(); // nobody is asked about their own change
  });

  it('does not fly for the keyboard. The message is written all the same', async () => {
    const p = await open({}, '');
    await p.user.click(screen.getByRole('tab', { name: 'Library' }));
    order = [];
    moves.length = 0;
    screen.getByRole('button', { name: 'Insert' }).focus();
    await p.user.keyboard('{Enter}');
    await pass(0);
    expect(order).toEqual(['written', 'done']);
    expect(moves).toEqual([]);
  });
});

it('the score climbs once, in 400 to 800 ms, and is heard as its end', async () => {
  await upgraded();
  const score = document.querySelector('.jump b')!;
  expect(score.querySelector('.sr')).toHaveTextContent('91');
  const climb = moves.filter((m) => score.contains(m.el));
  expect(climb).toHaveLength(1);
  expect(climb[0].ms).toBeGreaterThanOrEqual(400);
  expect(climb[0].ms).toBeLessThanOrEqual(800);
  await pass(900);
  expect(score.querySelector('[aria-hidden]')).toHaveTextContent('91');
});

it('nothing but the flight and the score takes longer than 320 ms', async () => {
  const p = await upgraded();
  await pass(900);
  await p.user.click(screen.getByRole('button', { name: 'Replace message' }));
  await pass(0);
  await pass(1500);
  for (const tab of ['History', 'Library', 'Context', 'Home']) await p.user.click(screen.getByRole('tab', { name: tab }));
  await p.user.click(screen.getByRole('button', { name: 'Profile and settings' }));
  await p.user.click(screen.getByRole('button', { name: /^Plan/ }));
  for (const plan of ['Free', 'Plus', 'Ultra']) await p.user.click(screen.getByRole('radio', { name: plan }));
  const long = moves.filter((m) => m.ms > 320);
  expect(long.map((m) => (m.el.matches('.comet') ? 'flight' : m.el.closest('.jump') ? 'score' : m.el.outerHTML)).sort()).toEqual(['flight', 'score']);
});

describe('numbers and words', () => {
  it('credits, costs and prices roll', async () => {
    const p = await open();
    expect(document.querySelector('.cta .roll')).toHaveTextContent('1');
    expect(document.querySelector('.credits .roll')).toBeInTheDocument();
    await p.user.click(document.querySelector<HTMLElement>('.credits')!);
    await p.user.click(screen.getByRole('button', { name: 'See plans' }));
    expect(document.querySelector('.price .roll')).toBeInTheDocument();
    expect(document.querySelector('.facts .roll')).toBeInTheDocument();
  });
  it('the greeting rises once, with the name in it from the start', async () => {
    const p = await open();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.querySelectorAll('.rise').length).toBeGreaterThan(2);
    await pass(1000);
    await p.user.click(screen.getByRole('tab', { name: 'Library' }));
    await p.user.click(screen.getByRole('tab', { name: 'Home' }));
    expect(heading.querySelector('.rise')).toBeNull();
  });
});

describe('sounds', () => {
  it('are on only when someone turned them on', async () => {
    const p = await open();
    expect(sound.on).toBe(false);
    await act(() => p.c.api.storage.local.set({ panelSounds: true }));
    expect(sound.on).toBe(true);
    await act(() => p.c.api.storage.local.set({ panelSounds: false }));
    expect(sound.on).toBe(false);
  });
  it('the switch for sounds is heard as it goes on, not as it goes off', async () => {
    const p = await open();
    const heard: boolean[] = [];
    played.mockImplementation(() => { heard.push(sound.on); });
    await p.user.click(screen.getByRole('button', { name: 'Profile and settings' }));
    await p.user.click(screen.getByRole('switch', { name: /^Sounds/ }));
    await pass(0);
    await p.user.click(screen.getByRole('switch', { name: /^Sounds/ }));
    expect(heard).toEqual([true, false]);
  });
  it('a switch', async () => {
    const { rerender } = render(<SwitchRow label="Tips" checked={false} onChange={() => {}} />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('switch'));
    rerender(<SwitchRow label="Tips" checked onChange={() => {}} />);
    await user.click(screen.getByRole('switch'));
    expect(order).toEqual(['on', 'off']);
  });
  it('the slider ticks at each stop, higher towards the end', () => {
    render(<ModeSlider value="quick" last="max" onChange={() => {}} onLocked={() => {}} onHint={() => {}} />);
    const track = screen.getByRole('slider');
    size(track, 340, 40);
    finger(track).down(20).move(320).up();
    expect(played.mock.calls.map((call: unknown[]) => call[0])).toEqual(['tick', 'tick']);
    const [low, high] = played.mock.calls.map((call: unknown[]) => call[1] as number);
    expect(high).toBeGreaterThan(low);
  });
  it('an upgrade that has just finished, and not one that was waiting here', async () => {
    await upgraded();
    expect(order.filter((o) => o === 'done')).toHaveLength(1);
  });
});
