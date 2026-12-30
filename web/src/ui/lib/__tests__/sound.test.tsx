import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sound } from '../sound';

const made = vi.fn();
/** Every part answers to everything and leads to the next one */
const part = (): any => new Proxy(function part() {}, { get: (_t, key) => (key === 'then' ? undefined : key === 'currentTime' ? 0 : key === 'sampleRate' ? 100 : key === 'getChannelData' ? () => new Float32Array(50) : key === 'state' ? 'running' : part()), apply: () => part(), set: () => true });
beforeEach(() => { made.mockClear(); sound.on = false; vi.stubGlobal('AudioContext', class { constructor() { made(); return part(); } }); });

describe('sound', () => {
  it('makes nothing while it is off', () => {
    for (const name of ['tick', 'on', 'off', 'done'] as const) sound.play(name);
    expect(made).not.toHaveBeenCalled();
  });
  it('plays every sound when it is on, with one player', () => {
    sound.on = true;
    for (const name of ['on', 'off', 'done', 'tick'] as const) sound.play(name);
    expect(made).toHaveBeenCalledOnce();
  });
  it('a computer without sound is no error', () => {
    sound.on = true;
    vi.resetModules();
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no device'); } });
    return import('../sound').then(({ sound: fresh }) => { fresh.on = true; expect(() => fresh.play('on')).not.toThrow(); });
  });
});
