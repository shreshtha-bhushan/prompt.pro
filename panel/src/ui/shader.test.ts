import { beforeEach, describe, expect, it, vi } from 'vitest';

const mounted = vi.hoisted(() => vi.fn());
vi.mock('@paper-design/shaders', async (original) => ({
  ...await original<object>(),
  ShaderMount: class { canvasElement = document.createElement('canvas'); constructor(...args: unknown[]) { mounted(...args); } setSpeed() {} dispose() {} }
}));

let workers: { url: string; onmessage?: (e: { data: boolean }) => void; onerror?: () => void; terminate: () => void }[];
let light: typeof import('./shader').light;
const soon = () => new Promise((r) => { setTimeout(r, 0); });

beforeEach(async () => {
  workers = [];
  mounted.mockClear();
  vi.stubGlobal('Worker', class { url; terminate = vi.fn(); constructor(url: URL | string) { this.url = String(url); workers.push(this as never); } });
  vi.stubGlobal('Image', class { src = ''; decode = async () => {}; });
  vi.resetModules();
  ({ light } = await import('./shader'));
});

describe('light', () => {
  it('has the star made ready away from the panel, and only then puts it on the screen', async () => {
    const lamp = light(document.createElement('div'), 'home', () => {});
    await soon();
    expect(workers).toHaveLength(1);
    expect(mounted).not.toHaveBeenCalled();
    workers[0].onmessage!({ data: true });
    await lamp;
    expect(mounted).toHaveBeenCalledOnce();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('does so once for every star', async () => {
    const lamps = [light(document.createElement('div'), 'home', () => {}), light(document.createElement('div'), 'upgrade', () => {})];
    await soon();
    workers[0].onmessage!({ data: true });
    await Promise.all(lamps);
    expect(workers).toHaveLength(1);
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['this computer can not draw it', () => workers[0].onmessage!({ data: false })],
    ['the worker can not start', () => workers[0].onerror!()]
  ])('puts nothing on the screen when %s', async (_name, fails) => {
    const lamp = light(document.createElement('div'), 'home', () => {});
    const refused = expect(lamp).rejects.toThrow();
    await soon();
    fails();
    await refused;
    expect(mounted).not.toHaveBeenCalled();
  });
});
