import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LogoShader } from '../logo-shader';
import { LOOKS } from '../logo-shader-settings';

const prepare = vi.hoisted(() => vi.fn());
const logo = vi.hoisted(() => vi.fn());
vi.mock('../logo-shader-live', () => ({ prepare, LiveLogo: (props: object) => { logo(props); return <canvas />; } }));

let look: (seen: boolean) => void;
beforeEach(() => {
  vi.useFakeTimers();
  logo.mockReset();
  prepare.mockReset().mockResolvedValue('card');
  vi.stubGlobal('requestIdleCallback', (f: () => void) => setTimeout(f, 50));
  vi.stubGlobal('IntersectionObserver', class { constructor(f: (e: object[]) => void) { look = (seen) => act(() => f([{ isIntersecting: seen }])); } observe() {} disconnect() {} });
});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const last = () => logo.mock.lastCall![0];
const runs = () => last().run;
const moving = () => document.querySelectorAll('.logo-shader canvas').length;

describe('LogoShader', () => {
  it('is a still picture until the panel has been usable for 3 seconds, and asks for the moving one only then', async () => {
    const { container, rerender } = render(<LogoShader look="home" ready={false} />);
    await wait(5000);
    expect(prepare).not.toHaveBeenCalled();
    rerender(<LogoShader look="home" />);
    await wait(2900);
    expect(prepare).not.toHaveBeenCalled(); // the first things people press come first
    await wait(200);
    expect(prepare).toHaveBeenCalledOnce();
    expect(moving()).toBe(1);
    expect(runs()).toBe(true);
    expect(container.querySelector('.logo-shader')).toHaveAttribute('aria-hidden', 'true');
  });

  it('has its own settings in each place, and any of them can be changed there', async () => {
    const { rerender } = render(<LogoShader look="door" />);
    await wait(500);
    expect(last().settings).toMatchObject({ noise: 1, scale: 1.4, back: '#111111', angle: 270 });
    const before = last().settings;
    rerender(<LogoShader look="door" />);
    expect(last().settings).toBe(before); // the same object, or the shader would be set again with every change of the page
    rerender(<LogoShader look="door" noise={0.4} scale={3} />);
    expect(last().settings).toMatchObject({ noise: 0.4, scale: 3, back: '#111111' });
    expect(moving()).toBe(1);
    expect(prepare).toHaveBeenCalledOnce();
  });

  it('is the heatmap of the first dashboard, with what the owner tuned', () => {
    const trademark = { noise: 1, contour: 1, angle: 90, innerGlow: 0.75, outerGlow: 0.25, points: 2 };
    for (const look of [LOOKS.home, LOOKS.welcome, LOOKS.upgrade]) expect(look).toMatchObject(trademark);
    expect(LOOKS.door).toMatchObject({ ...trademark, contour: 2, innerGlow: 0.85, outerGlow: 0.15, angle: 270 });
    expect(LOOKS.dashboard).toMatchObject({ ...trademark, contour: 2, back: '#000000', scale: 1.45, x: 0, y: -0.08, speed: 0.1 });
  });

  it.each(['dashboard', 'door', 'home', 'upgrade'] as const)('moves without a graphics card too: %s', async (place) => {
    prepare.mockResolvedValue('processor');
    render(<LogoShader look={place} />);
    await wait(4000);
    expect(moving()).toBe(1);
    expect(last().by).toBe('processor');
  });

  it.each([
    ['there is no WebGL', () => prepare.mockRejectedValue(new Error('WebGL is not supported'))],
    ['it can not be loaded', () => prepare.mockImplementation(() => { throw new Error('Failed to fetch'); })]
  ])('stays a still picture, without an error, when %s', async (_name, make) => {
    const bad = vi.spyOn(console, 'error');
    make();
    const { container } = render(<LogoShader look="home" />);
    await wait(3100);
    expect(container.querySelector('.logo-shader > div')).toBeInTheDocument();
    expect(moving()).toBe(0);
    expect(bad).not.toHaveBeenCalled();
  });

  it('is a still picture again when the graphics card drops it', async () => {
    render(<LogoShader look="home" />);
    await wait(3100);
    act(() => last().onLost());
    expect(moving()).toBe(0);
    look(true); await wait(100);
    expect(prepare).toHaveBeenCalledOnce();
    expect(moving()).toBe(0);
  });

  it('stops while it can not be seen', async () => {
    const { rerender } = render(<LogoShader look="home" />);
    await wait(3100);
    look(false); expect(runs()).toBe(false);
    look(true); expect(runs()).toBe(true);
    rerender(<LogoShader look="home" active={false} />); expect(runs()).toBe(false);
    rerender(<LogoShader look="home" />); expect(runs()).toBe(true);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); }); expect(runs()).toBe(false);
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); }); expect(runs()).toBe(true);
  });

  it('comes to rest after 20 seconds without activity, but not while an upgrade runs', async () => {
    const { unmount } = render(<LogoShader look="home" />);
    await wait(3100);
    await wait(12000);
    act(() => { document.dispatchEvent(new Event('pointermove')); });
    await wait(15000); expect(runs()).toBe(true);
    await wait(6000); expect(runs()).toBe(false);
    act(() => { document.dispatchEvent(new Event('keydown')); }); expect(runs()).toBe(true);
    unmount();
    render(<LogoShader look="upgrade" />);
    await wait(60000); expect(runs()).toBe(true);
  });

  it('does not start in the middle of what someone does', async () => {
    render(<LogoShader look="home" />);
    await wait(2500);
    for (const type of ['pointerdown', 'wheel', 'keydown']) { act(() => { document.dispatchEvent(new Event(type)); }); await wait(900); }
    expect(prepare).not.toHaveBeenCalled();
    await wait(200);
    expect(prepare).toHaveBeenCalledOnce();
  });

  it('starts also where the browser has no requestIdleCallback', async () => {
    vi.unstubAllGlobals();
    delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
    render(<LogoShader look="dashboard" />);
    await wait(500);
    expect(moving()).toBe(1);
  });

  it('is never asked for with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    render(<LogoShader look="home" />);
    await wait(60000);
    expect(prepare).not.toHaveBeenCalled();
  });

  it('is not drawn when it is ready after its screen has gone', async () => {
    let arrive = (_: string) => {};
    prepare.mockImplementation(() => new Promise((r) => { arrive = r; }));
    const { unmount } = render(<LogoShader look="upgrade" />);
    await wait(100);
    unmount();
    arrive('card'); await wait(0);
    expect(logo).not.toHaveBeenCalled();
  });
});
