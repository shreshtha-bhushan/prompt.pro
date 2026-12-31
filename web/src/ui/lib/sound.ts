// Starts from beUI sound-kit (beui.dev, MIT), taken 28 December 2026
/** Made on this computer at the moment they are needed. Off until someone turns them on in Profile. */
type Body = 'metal' | 'plastic' | 'wood' | 'mallet';
interface Voice {
  click: (freq: number, q: number, at: number, decay: number, gain: number) => void;
  strike: (freq: number, body: Body, at: number, decay: number, gain: number) => void;
}

/** The overtones of what is struck, and how much sooner the high ones fade */
const BODIES: Record<Body, { rings: [number, number][]; damp: number }> = {
  metal: { rings: [[1, 1], [2.76, 0.5], [5.4, 0.26]], damp: 0.4 },
  plastic: { rings: [[1, 1], [2.43, 0.4], [4.86, 0.14]], damp: 0.9 },
  wood: { rings: [[1, 1], [2.76, 0.3]], damp: 1.3 },
  mallet: { rings: [[1, 1], [3.99, 0.2], [9.14, 0.05]], damp: 0.8 }
};
const SOUNDS = {
  tick: (v: Voice) => { v.click(5000, 3, 0, 0.0025, 0.4); v.strike(3400, 'metal', 0, 0.01, 0.32); },
  on: (v: Voice) => { v.click(2000, 1.5, 0, 0.004, 0.22); v.click(3800, 2, 0.024, 0.005, 0.5); v.strike(980, 'plastic', 0.024, 0.045, 0.5); v.strike(190, 'wood', 0.024, 0.03, 0.35); },
  off: (v: Voice) => { v.click(3800, 2, 0, 0.004, 0.22); v.click(2000, 1.5, 0.024, 0.005, 0.5); v.strike(640, 'plastic', 0.024, 0.045, 0.5); v.strike(160, 'wood', 0.024, 0.03, 0.35); },
  done: (v: Voice) => { v.click(2500, 1, 0, 0.004, 0.18); v.strike(1047, 'mallet', 0, 0.28, 0.5); v.click(2500, 1, 0.085, 0.004, 0.18); v.strike(1568, 'mallet', 0.085, 0.38, 0.5); }
};
const VOLUME = 0.16;
const TICK_GAP_MS = 35;

let ctx: AudioContext | undefined;
let hiss: AudioBuffer | undefined;
let last = 0;

function make(name: keyof typeof SOUNDS, pitch: number) {
  const audio = (ctx ??= new AudioContext());
  if (audio.state === 'suspended') void audio.resume();
  if (!hiss) {
    hiss = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const out = audio.createGain();
  const start = audio.currentTime + 0.005;
  out.gain.value = VOLUME;
  out.connect(audio.destination);
  const fade = (at: number, attack: number, decay: number, gain: number) => {
    const g = audio.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(out);
    return g;
  };
  SOUNDS[name]({
    click(freq, q, at, decay, gain) {
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      source.buffer = hiss!;
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.value = freq * pitch;
      source.connect(filter).connect(fade(start + at, 0.0005, decay, gain));
      source.start(start + at, Math.random() * 0.3);
      source.stop(start + at + decay + 0.02);
    },
    strike(freq, body, at, decay, gain) {
      const { rings, damp } = BODIES[body];
      for (const [ratio, level] of rings) {
        const tone = audio.createOscillator();
        const length = decay / ratio ** damp;
        tone.frequency.value = freq * ratio * pitch;
        tone.connect(fade(start + at, 0.001, length, gain * level));
        tone.start(start + at);
        tone.stop(start + at + length + 0.02);
      }
    }
  });
}

export const sound = {
  on: false,
  play(name: keyof typeof SOUNDS, pitch = 1) {
    if (!sound.on) return;
    const now = performance.now();
    if (name === 'tick' && now - last < TICK_GAP_MS) return;
    last = now;
    try { make(name, pitch); } catch { /* a computer that can't play sound */ }
  }
};
