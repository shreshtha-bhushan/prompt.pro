import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Star } from '../Star';

const light = vi.hoisted(() => vi.fn());
vi.mock('../shader', () => ({ light }));

const lamp = () => ({ run: vi.fn(), end: vi.fn() });
let made: ReturnType<typeof lamp>;
let lost: () => void;
let look: (seen: boolean) => void;
beforeEach(() => {
  vi.useFakeTimers();
  made = lamp();
  light.mockReset().mockImplementation(async (_el: Element, _place: string, whenLost: () => void) => { lost = whenLost; return made; });
  vi.stubGlobal('requestIdleCallback', (f: () => void) => setTimeout(f, 50));
  vi.stubGlobal('IntersectionObserver', class { constructor(f: (e: object[]) => void) { look = (seen) => act(() => f([{ isIntersecting: seen }])); } observe() {} disconnect() {} });
});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const runs = () => made.run.mock.lastCall?.[0];

describe('Star', () => {
  it('is a still picture until the panel has been usable for 3 seconds, and asks for the moving one only then', async () => {
    const { container, rerender } = render(<Star place="home" ready={false} />);
    await wait(5000);
    expect(light).not.toHaveBeenCalled();
    rerender(<Star place="home" />);
    await wait(2900);
    expect(light).not.toHaveBeenCalled(); // the first things people press come first
    await wait(200);
    expect(light).toHaveBeenCalledOnce();
    expect(runs()).toBe(true);
    expect(container.querySelector('.heat')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([
    ['there is no WebGL', () => light.mockRejectedValue(new Error('WebGL is not supported'))],
    ['it can not be loaded', () => light.mockImplementation(() => { throw new Error('Failed to fetch'); })]
  ])('stays a still picture, without an error, when %s', async (_name, make) => {
    const bad = vi.spyOn(console, 'error');
    make();
    const { container } = render(<Star place="home" />);
    await wait(3100);
    expect(container.querySelector('.heat > div')).toBeInTheDocument();
    expect(bad).not.toHaveBeenCalled();
  });

  it('is a still picture again when the graphics card drops it', async () => {
    render(<Star place="home" />);
    await wait(3100);
    act(() => lost());
    expect(made.end).toHaveBeenCalledOnce();
    look(true); await wait(100);
    expect(light).toHaveBeenCalledOnce();
  });

  it('stops while it can not be seen', async () => {
    const { rerender, unmount } = render(<Star place="home" />);
    await wait(3100);
    look(false); expect(runs()).toBe(false);
    look(true); expect(runs()).toBe(true);
    rerender(<Star place="home" active={false} />); expect(runs()).toBe(false);
    rerender(<Star place="home" />); expect(runs()).toBe(true);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); }); expect(runs()).toBe(false);
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); }); expect(runs()).toBe(true);
    unmount(); expect(made.end).toHaveBeenCalledOnce();
  });

  it('comes to rest after 20 seconds without activity, but not while an upgrade runs', async () => {
    const { unmount } = render(<Star place="home" />);
    await wait(3100);
    await wait(12000);
    act(() => { document.dispatchEvent(new Event('pointermove')); });
    await wait(15000); expect(runs()).toBe(true);
    await wait(6000); expect(runs()).toBe(false);
    act(() => { document.dispatchEvent(new Event('keydown')); }); expect(runs()).toBe(true);
    unmount();
    made = lamp();
    render(<Star place="upgrade" />);
    await wait(60000); expect(runs()).toBe(true);
  });

  it('does not start in the middle of what someone does', async () => {
    render(<Star place="home" />);
    await wait(2500);
    for (const type of ['pointerdown', 'wheel', 'keydown']) { act(() => { document.dispatchEvent(new Event(type)); }); await wait(900); }
    expect(light).not.toHaveBeenCalled();
    await wait(200);
    expect(light).toHaveBeenCalledOnce();
  });

  it('is never asked for with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    render(<Star place="home" />);
    await wait(60000);
    expect(light).not.toHaveBeenCalled();
  });

  it('is thrown away when it arrives after its screen has gone', async () => {
    let arrive = (_: object) => {};
    light.mockImplementation(() => new Promise((r) => { arrive = r; }));
    const { unmount } = render(<Star place="upgrade" />);
    await wait(100);
    unmount();
    arrive(made); await wait(0);
    expect(made.end).toHaveBeenCalledOnce();
  });
});
