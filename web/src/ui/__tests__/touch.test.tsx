import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Collapse } from '../Collapse';
import { Menu, MenuProvider, type MenuItem } from '../Menu';
import { ModeSlider } from '../ModeSlider';
import { PullToSync } from '../PullToSync';
import { Sheet } from '../Sheet';
import { StateButton } from '../StateButton';
import type { State } from '../Status';
import { SwipeRow } from '../SwipeRow';
import { ToastProvider } from '../Toast';
import { finger, size } from '../test/gesture';
import { moves } from '../test/setup';
import type { Mode } from '../lib/types';

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const calm = () => vi.stubGlobal('matchMedia', (media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} }));
afterEach(() => { vi.useRealTimers(); });

describe('ModeSlider', () => {
  function setup(value: Mode = 'quick', last: Mode = 'max') {
    const on = { change: vi.fn(), locked: vi.fn(), hint: vi.fn(), show: vi.fn() };
    function One() {
      const [mode, setMode] = useState(value);
      return <ModeSlider value={mode} last={last} onChange={(m) => { on.change(m); setMode(m); }} onLocked={on.locked} onHint={on.hint} onShow={on.show} />;
    }
    render(<One />);
    const track = screen.getByRole('slider');
    size(track, 344, 44); // stops at 22, 172 and 322
    return { ...on, track, at: () => Number(track.style.getPropertyValue('--x')) };
  }

  it('says the mode and its price', () => {
    expect(setup('advanced').track).toHaveAttribute('aria-valuetext', 'Advanced, 5 credits');
  });

  it('a press moves to that stop', () => {
    const s = setup();
    finger(s.track).down(310).up();
    expect(s.change).toHaveBeenCalledExactlyOnceWith('max');
    expect(s.at()).toBe(1);
  });

  it('a drag follows the finger and lets go to the nearest stop', () => {
    const s = setup();
    const f = finger(s.track).down(22).move(140);
    expect(s.at()).toBeGreaterThan(0.3);
    expect(s.at()).toBeLessThan(0.5);
    f.rest().up();
    expect(s.at()).toBe(0.5);
    expect(s.change).toHaveBeenLastCalledWith('advanced');
  });

  it('a flick goes one stop on', () => {
    const s = setup();
    finger(s.track).down(22).move(75, 0, 60).up();
    expect(s.change).toHaveBeenLastCalledWith('advanced');
  });

  it('takes arrow keys, Home and End', async () => {
    const user = userEvent.setup();
    const s = setup();
    act(() => s.track.focus());
    await user.keyboard('{ArrowRight}');
    expect(s.change).toHaveBeenLastCalledWith('advanced');
    await user.keyboard('{End}');
    expect(s.change).toHaveBeenLastCalledWith('max');
    await user.keyboard('{Home}');
    expect(s.change).toHaveBeenLastCalledWith('quick');
  });

  it('past the last mode of the plan nothing changes, and letting go says so once', () => {
    const s = setup('quick', 'advanced');
    finger(s.track).down(22).move(320).rest().up();
    expect(s.change.mock.calls.flat()).not.toContain('max');
    expect(s.locked).toHaveBeenCalledExactlyOnceWith('max');
    s.locked.mockClear();
    s.change.mockClear();
    finger(s.track).down(318).up();
    expect(s.locked).toHaveBeenCalledOnce();
    expect(s.change).not.toHaveBeenCalled();
  });

  it('a key past the last mode gives a hint and moves nothing', async () => {
    const user = userEvent.setup();
    const s = setup('advanced', 'advanced');
    act(() => s.track.focus());
    await user.keyboard('{ArrowRight}');
    expect(s.hint).toHaveBeenCalledExactlyOnceWith('max');
    expect(s.change).not.toHaveBeenCalled();
    expect(s.track).toHaveAttribute('aria-valuetext', 'Advanced, 5 credits');
  });

  it('a cancelled drag goes back and opens nothing', () => {
    const s = setup('quick', 'advanced');
    finger(s.track).down(22).move(320).cancel();
    expect(s.locked).not.toHaveBeenCalled();
  });
});

describe('Menu', () => {
  const items = (pick = vi.fn()): MenuItem[] => [
    { key: 'a', title: 'PromptPro', checked: false, onPick: () => pick('a') },
    { key: 'b', title: 'Harbor Studio', checked: true, onPick: () => pick('b') },
    { key: 'c', title: 'General', checked: false, onPick: () => pick('c') }
  ];
  function setup(list = items(), wide = false) {
    render(<div className="pp"><MenuProvider><Menu label="Project" items={list} wide={wide} trigger={<button>Choose</button>} /><button>Other</button></MenuProvider></div>);
    const host = document.querySelector('.pp')!;
    size(host, 320, 600);
    size(screen.getByText('Choose'), 100, 40, 200, 300);
    return { user: userEvent.setup(), trigger: screen.getByText('Choose') };
  }

  it('opened with the keyboard, it starts on the choice you have, and arrows go round', async () => {
    const { user, trigger } = setup();
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitemradio', { name: 'Harbor Studio' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'PromptPro' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitemradio', { name: 'General' })).toHaveFocus();
    expect(moves).toEqual([]);
  });

  it('closes when the panel gets another size, for its place was worked out for the old one', async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent(window, new Event('resize'));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it('typing finds a line, Enter takes it and gives the focus back', async () => {
    const pick = vi.fn();
    const { user, trigger } = setup(items(pick));
    trigger.focus();
    await user.keyboard('{Enter}ge{Enter}');
    expect(pick).toHaveBeenCalledExactlyOnceWith('c');
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes with Escape and with a press outside, and gives the focus back', async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    fireEvent.pointerDown(document.querySelector('.net')!);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('stays 8 px inside the panel', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(260);
    const { user, trigger } = setup();
    await user.click(trigger);
    const { left } = screen.getByRole('menu').style;
    expect(parseFloat(left)).toBeGreaterThanOrEqual(8);
    expect(parseFloat(left) + 260).toBeLessThanOrEqual(320 - 8);
    width.mockRestore();
  });

  it('inside a drawer: as wide as its field, and Escape closes only the menu', async () => {
    const close = vi.fn();
    const user = userEvent.setup();
    render(<div className="pp"><MenuProvider><Sheet title="Note" open onClose={close}><Menu label="Project" items={items()} wide trigger={<button>Choose</button>} /></Sheet></MenuProvider></div>);
    size(screen.getByText('Choose'), 288, 52, 16, 300);
    await user.click(screen.getByText('Choose'));
    expect(screen.getByRole('menu').style.width).toBe('288px');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(close).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('SwipeRow', () => {
  function setup() {
    const on = { insert: vi.fn(), delete: vi.fn(), open: vi.fn() };
    render(<section className="pane">
      {['one', 'two'].map((id) => (
        <SwipeRow key={id} id={id} left={{ label: 'Insert', run: () => on.insert(id) }} right={{ label: 'Delete', run: () => on.delete(id) }}>
          <button className="row" onClick={() => on.open(id)}>{id}</button>
        </SwipeRow>
      ))}
    </section>);
    const row = (id: string) => screen.getByText(id).closest('.swipe') as HTMLElement;
    size(row('one'), 344, 56);
    size(row('two'), 344, 56);
    return { ...on, row, at: (id = 'one') => parseFloat(row(id).style.getPropertyValue('--sx') || '0') };
  }
  const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 250); }); });

  it('goes back under 39 px, and opens to 84 px past that', () => {
    const s = setup();
    finger(s.row('one')).down(300).move(300 - 8 - 36).rest().up();
    expect(s.at()).toBe(0);
    finger(s.row('one')).down(300).move(300 - 8 - 44).rest().up();
    expect(s.at()).toBe(-84);
    expect(s.delete).not.toHaveBeenCalled();
  });

  it('a long swipe does the action, unless it goes back before letting go', async () => {
    const s = setup();
    const f = finger(s.row('one')).down(20).move(20 + 8 + 200);
    expect(s.row('one')).toHaveClass('armed');
    f.move(20 + 8 + 100).rest().up();
    expect(s.insert).not.toHaveBeenCalled();
    finger(s.row('two')).down(330).move(330 - 8 - 200).rest().up();
    await settle();
    expect(s.delete).toHaveBeenCalledExactlyOnceWith('two');
  });

  it('has one row open at a time', () => {
    const s = setup();
    finger(s.row('one')).down(300).move(240).rest().up();
    expect(s.at('one')).toBe(-84);
    finger(s.row('two')).down(300).move(240).rest().up();
    expect(s.at('one')).toBe(0);
    expect(s.at('two')).toBe(-84);
  });

  it('a vertical drag scrolls', () => {
    const s = setup();
    finger(s.row('one')).down(300, 10).move(250, 120).up();
    expect(s.at()).toBe(0);
    expect(s.row('one')).not.toHaveClass('out');
  });

  it('a swipe is never a press, and a press on an open row closes it', () => {
    const s = setup();
    const f = finger(s.row('one')).down(300).move(240).rest().up();
    fireEvent.click(screen.getByText('one'));
    expect(s.open).not.toHaveBeenCalled();
    expect(f).toBeTruthy();
    finger(s.row('one')).down(200).up();
    fireEvent.click(screen.getByText('one'));
    expect(s.open).not.toHaveBeenCalled();
    expect(s.at()).toBe(0);
    finger(s.row('one')).down(200).up();
    fireEvent.click(screen.getByText('one'));
    expect(s.open).toHaveBeenCalledOnce();
  });

  it('goes on when the button under the finger loses it to the row', () => {
    const s = setup();
    finger(s.row('one')).down(300).move(280).handover(screen.getByText('one')).move(230).rest().up();
    expect(s.at()).toBe(-84);
  });

  it('keeps its hidden buttons out of the tab order, and offers them when open', async () => {
    const s = setup();
    expect(s.row('one').querySelector('.sides')).toHaveAttribute('inert');
    finger(s.row('one')).down(300).move(240).rest().up();
    expect(s.row('one').querySelector('.sides')).not.toHaveAttribute('inert');
    finger(s.row('one')).down(320).up();
    fireEvent.click(s.row('one').querySelector('.sact.r')!);
    await settle();
    expect(s.delete).toHaveBeenCalledOnce();
  });

  it('comes back when the delete was refused', async () => {
    render(<section className="pane"><SwipeRow id="x" right={{ label: 'Delete', run: async () => false }}><button className="row">x</button></SwipeRow></section>);
    const row = screen.getByText('x').closest('.swipe') as HTMLElement;
    size(row, 344, 56);
    finger(row).down(330).move(100).rest().up();
    await settle();
    expect(row.style.getPropertyValue('--sx')).toBe('0px');
    expect(row).not.toHaveClass('gone');
  });
});

describe('PullToSync', () => {
  function setup(answer = true, enabled = true) {
    const run = vi.fn(async () => answer);
    render(<ToastProvider><section className="pane" data-testid="pane"><PullToSync enabled={enabled} run={run} /><p>List</p></section></ToastProvider>);
    const pane = screen.getByTestId('pane');
    return { run, pane };
  }
  const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });

  it('runs past 64 px, and not before', async () => {
    const { run, pane } = setup();
    finger(pane, { type: 'mouse' }).down(50, 0).move(50, 10 + 70).up();
    await settle();
    expect(run).not.toHaveBeenCalled();
    finger(pane, { type: 'mouse' }).down(50, 0).move(50, 10 + 120).up();
    await settle();
    expect(run).toHaveBeenCalledOnce();
  });

  it('works only from the top of the list, and only when it may', () => {
    const { run, pane } = setup();
    pane.scrollTop = 40;
    finger(pane, { type: 'mouse' }).down(50, 0).move(50, 300).up();
    expect(run).not.toHaveBeenCalled();
  });

  it('a mouse wheel never starts it, a touchpad does', async () => {
    const { run, pane } = setup();
    for (let i = 0; i < 5; i++) fireEvent.wheel(pane, { deltaY: -100 });
    await act(async () => { await new Promise((r) => { setTimeout(r, 150); }); });
    expect(run).not.toHaveBeenCalled();
    await act(async () => { await new Promise((r) => { setTimeout(r, 170); }); });
    for (let i = 0; i < 12; i++) fireEvent.wheel(pane, { deltaY: -20 });
    await act(async () => { await new Promise((r) => { setTimeout(r, 150); }); });
    expect(run).toHaveBeenCalledOnce();
  });

  it("says when it couldn't", async () => {
    const { pane } = setup(false);
    finger(pane, { type: 'mouse' }).down(50, 0).move(50, 200).up();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't sync. Check your connection.");
  });
});

describe('StateButton', () => {
  const words = { busy: 'Saving', ok: 'Saved', bad: 'Try again' };
  function One({ state, press }: { state: State; press?: () => void }) {
    return <StateButton state={state} words={words} once onClick={press}>Save</StateButton>;
  }

  it('shows that it is busy only after 150 ms, and takes no second press', async () => {
    vi.useFakeTimers();
    const press = vi.fn();
    const view = render(<One state="" press={press} />);
    view.rerender(<One state="busy" press={press} />);
    fireEvent.click(screen.getByRole('button'));
    expect(press).not.toHaveBeenCalled();
    await pass(100);
    expect(screen.getByRole('button')).toHaveTextContent('Save');
    await pass(60);
    expect(screen.getByRole('button')).toHaveTextContent('Saving');
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
  });

  it('a quick answer goes straight to its tick, and back after 1.5 seconds', async () => {
    vi.useFakeTimers();
    const view = render(<One state="busy" />);
    await pass(100);
    view.rerender(<One state="ok" />);
    expect(screen.getByRole('button')).toHaveTextContent('Saved');
    await pass(1500);
    expect(screen.getByRole('button')).toHaveTextContent(/^Save$/);
  });
});

describe('Collapse', () => {
  it('keeps folded content out of reach', () => {
    const view = render(<Collapse open={false}><button>Inside</button></Collapse>);
    expect(screen.getByText('Inside').closest('[inert]')).not.toBeNull();
    view.rerender(<Collapse open><button>Inside</button></Collapse>);
    expect(screen.getByText('Inside').closest('[inert]')).toBeNull();
  });
});

describe('reduced motion', () => {
  it('starts no movement in any of them', async () => {
    calm();
    const user = userEvent.setup();
    render(<div className="pp"><MenuProvider>
      <section className="pane"><SwipeRow id="a" right={{ label: 'Delete', run: () => {} }}><button className="row">a</button></SwipeRow></section>
      <Menu label="More" items={[{ key: 'x', title: 'X', onPick() {} }]} trigger={<button>More</button>} />
      <ModeSlider value="quick" last="max" onChange={() => {}} onLocked={() => {}} onHint={() => {}} />
      <StateButton state="ok" words={{ ok: 'Saved' }}>Save</StateButton>
    </MenuProvider></div>);
    const row = screen.getByText('a').closest('.swipe')!;
    size(row, 344, 56);
    finger(row).down(330).move(60).rest().up();
    size(screen.getByRole('slider'), 344, 44);
    finger(screen.getByRole('slider')).down(22).move(320).up();
    await user.click(screen.getByText('More'));
    await user.keyboard('{Escape}');
    expect(moves).toEqual([]);
  });
});
