import { beforeEach, describe, expect, it, vi } from 'vitest';

const mounted = vi.hoisted(() => vi.fn());
const mount = vi.hoisted(() => ({ setSpeed: vi.fn(), setFrame: vi.fn() }));
vi.mock('@paper-design/shaders', async (original) => ({
  ...await original<object>(),
  ShaderMount: class { canvasElement = document.createElement('canvas'); constructor(...args: unknown[]) { mounted(...args); } setSpeed = mount.setSpeed; setFrame = mount.setFrame; dispose() {} }
}));

let workers: { url: string; onmessage?: (e: { data: 'card' | 'processor' | null }) => void; onerror?: () => void; terminate: () => void }[];
let light: typeof import('../shader').light;
const soon = () => new Promise((r) => { setTimeout(r, 0); });

beforeEach(async () => {
  workers = [];
  for (const f of [mounted, mount.setSpeed, mount.setFrame]) f.mockClear();
  vi.stubGlobal('Worker', class { url; terminate = vi.fn(); constructor(url: URL | string) { this.url = String(url); workers.push(this as never); } });
  vi.stubGlobal('Image', class { src = ''; decode = async () => {}; });
  vi.resetModules();
  ({ light } = await import('../shader'));
});

describe('light', () => {
  it('has the star made ready away from the panel, and only then puts it on the screen', async () => {
    const lamp = light(document.createElement('div'), 'home', () => {});
    await soon();
    expect(workers).toHaveLength(1);
    expect(mounted).not.toHaveBeenCalled();
    workers[0].onmessage!({ data: 'card' });
    await lamp;
    expect(mounted).toHaveBeenCalledOnce();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('does so once for every star', async () => {
    const lamps = [light(document.createElement('div'), 'home', () => {}), light(document.createElement('div'), 'upgrade', () => {})];
    await soon();
    workers[0].onmessage!({ data: 'card' });
    await Promise.all(lamps);
    expect(workers).toHaveLength(1);
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['this computer can not draw it', () => workers[0].onmessage!({ data: null })],
    ['the worker can not start', () => workers[0].onerror!()]
  ])('puts nothing on the screen when %s', async (_name, fails) => {
    const lamp = light(document.createElement('div'), 'home', () => {});
    const refused = expect(lamp).rejects.toThrow();
    await soon();
    fails();
    await refused;
    expect(mounted).not.toHaveBeenCalled();
  });

  const lit = async (by: 'card' | 'processor') => {
    const lamp = light(document.createElement('div'), 'upgrade', () => {});
    await soon();
    workers[0].onmessage!({ data: by });
    return lamp;
  };

  it('runs at full speed with a graphics card', async () => {
    const lamp = await lit('card');
    lamp.run(true);
    expect(mount.setSpeed).toHaveBeenLastCalledWith(1.5);
    expect(mounted.mock.lastCall![3]).toEqual({ failIfMajorPerformanceCaveat: true });
  });

  it('is small where the processor draws it, with 15 pictures a second, and none while it rests', async () => {
    const lamp = await lit('processor');
    expect(mounted.mock.lastCall![3]).toEqual({ failIfMajorPerformanceCaveat: false });
    expect(mounted.mock.lastCall![7]).toBeLessThanOrEqual(70000);
    vi.useFakeTimers();
    try {
      lamp.run(true); lamp.run(true); vi.advanceTimersByTime(1010);
      expect(mount.setSpeed).not.toHaveBeenCalled();
      expect(mount.setFrame).toHaveBeenCalledTimes(15);
      expect(mount.setFrame.mock.lastCall![0]).toBeCloseTo(3500, -1);
      lamp.run(false); vi.advanceTimersByTime(1000);
      expect(mount.setFrame).toHaveBeenCalledTimes(15);
      lamp.run(true); lamp.end(); vi.advanceTimersByTime(1000);
      expect(mount.setFrame).toHaveBeenCalledTimes(15);
    } finally { vi.useRealTimers(); }
  });
});
