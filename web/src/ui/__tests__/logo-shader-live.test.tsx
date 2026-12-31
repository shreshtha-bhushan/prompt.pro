import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOKS } from '../logo-shader-settings';

const mounted = vi.hoisted(() => vi.fn());
const setFrame = vi.hoisted(() => vi.fn());
const setMaxPixelCount = vi.hoisted(() => vi.fn());
vi.mock('@paper-design/shaders-react', () => ({
  ShaderMount: ({ ref, ...props }: { ref: React.RefObject<HTMLDivElement | null> }) => {
    mounted(props);
    return <div ref={(el) => { if (el) Object.assign(el, { paperShaderMount: { setFrame, setMaxPixelCount } }); ref.current = el; }}><canvas /></div>;
  }
}));

let workers: { url: string; onmessage?: (e: { data: 'card' | 'processor' | null }) => void; onerror?: () => void; terminate: () => void }[];
let live: typeof import('../logo-shader-live');
beforeEach(async () => {
  workers = [];
  mounted.mockClear(); setFrame.mockClear(); setMaxPixelCount.mockClear();
  vi.stubGlobal('Worker', class { url; terminate = vi.fn(); constructor(url: URL | string) { this.url = String(url); workers.push(this as never); } });
  vi.resetModules();
  live = await import('../logo-shader-live');
});

describe('prepare', () => {
  it('has the program made away from the page, once for every logo', async () => {
    const both = [live.prepare(), live.prepare()];
    expect(workers).toHaveLength(1);
    workers[0].onmessage!({ data: 'card' });
    expect(await Promise.all(both)).toEqual(['card', 'card']);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it.each([
    ['this computer can not draw it', () => workers[0].onmessage!({ data: null })],
    ['the worker can not start', () => workers[0].onerror!()]
  ])('fails when %s', async (_name, fails) => {
    const refused = expect(live.prepare()).rejects.toThrow();
    fails();
    await refused;
  });
});

describe('LiveLogo', () => {
  const props = () => mounted.mock.lastCall![0];
  const show = (by: 'card' | 'processor', run: boolean, look: keyof typeof LOOKS = 'upgrade', onLost = () => {}) => <live.LiveLogo settings={LOOKS[look]} by={by} run={run} onLost={onLost} />;

  it('gives the shader our picture and the settings of its place', () => {
    render(show('card', true, 'door'));
    expect(props().uniforms).toMatchObject({ u_image: '/star.png', u_noise: 1, u_scale: 1.4, u_contour: 2, u_angle: 270 });
    render(show('card', true, 'dashboard'));
    expect(props().uniforms).toMatchObject({ u_image: '/star-open.png', u_noise: 1, u_scale: 1.45, u_offsetY: -0.08 });
    expect(props().minPixelRatio).toBe(2);
  });

  it('runs at full speed with a graphics card, and stands still while it rests', () => {
    const { rerender } = render(show('card', true));
    expect(props()).toMatchObject({ speed: 1.5, frame: 2000, webGlContextAttributes: { failIfMajorPerformanceCaveat: true } });
    const { uniforms } = props();
    rerender(show('card', false));
    expect(props().speed).toBe(0);
    expect(props().uniforms).toBe(uniforms);
  });

  it('is small where the processor draws it, with 15 pictures a second, and none while it rests', () => {
    vi.useFakeTimers();
    const { rerender, unmount } = render(show('processor', true));
    expect(props()).toMatchObject({ speed: 0, webGlContextAttributes: { failIfMajorPerformanceCaveat: false } });
    expect(props().maxPixelCount).toBeLessThanOrEqual(70000);
    vi.advanceTimersByTime(1010);
    expect(setFrame).toHaveBeenCalledTimes(15);
    expect(setFrame.mock.lastCall![0]).toBeGreaterThan(3400);
    expect(setFrame.mock.lastCall![0]).toBeLessThan(3520);
    expect(setMaxPixelCount).not.toHaveBeenCalled();
    rerender(show('processor', false)); vi.advanceTimersByTime(1000);
    expect(setFrame).toHaveBeenCalledTimes(15);
    rerender(show('processor', true)); unmount(); vi.advanceTimersByTime(1000);
    expect(setFrame).toHaveBeenCalledTimes(15);
  });

  it('gets smaller on a processor that can not keep up, down to a least size', () => {
    vi.useFakeTimers();
    let paint: FrameRequestCallback = () => {}; vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { paint = f; return 1; });
    render(show('processor', true, 'dashboard'));
    const start = performance.now(); for (let i = 1; i <= 200; i++) paint(start + i * 150);
    expect(setMaxPixelCount.mock.calls.map(([n]) => n)).toEqual([250000, 125000, 7e4]);
  });

  it('says so when the graphics card drops it', () => {
    const lost = vi.fn();
    const { container } = render(show('card', true, 'home', lost));
    container.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost'));
    expect(lost).toHaveBeenCalledOnce();
  });
});
