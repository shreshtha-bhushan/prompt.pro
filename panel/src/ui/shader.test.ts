import { beforeEach, expect, it, vi } from 'vitest';
import { light } from './shader';

beforeEach(() => { HTMLImageElement.prototype.decode = async () => {}; });

it('leaves nothing behind when this computer has no WebGL', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const box = document.createElement('div');
  await expect(light(box, 'home', () => {})).rejects.toThrow();
  expect(box.childElementCount).toBe(0);
});

it('does not ask the processor to draw it where there is no graphics card', async () => {
  const ask = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  await light(document.createElement('div'), 'home', () => {}).catch(() => {});
  expect(ask).toHaveBeenCalledWith('webgl2', expect.objectContaining({ failIfMajorPerformanceCaveat: true }));
});
