import { ShaderMount, heatmapFragmentShader } from '@paper-design/shaders';
import { STARS, uniforms } from './star-settings';

export interface Lamp { run: (on: boolean) => void; end: () => void }

/** What draws in this Chrome. It is the processor when graphics acceleration is turned off in Chrome's settings. */
export type Painter = 'card' | 'processor';

const MOST_PIXELS = 1.5e6;
/** At full size and speed the star keeps more than 8 processor cores busy, at this size and speed about half of one. */
const FEW_PIXELS = 7e4;
const PICTURES_A_SECOND = 15;
let picture: Promise<HTMLImageElement> | undefined;
/** What the shader reads. It was prepared before release, by scripts/make-star.mjs. */
const load = () => (picture ??= (async () => {
  const image = new Image();
  image.src = '/star.png';
  await image.decode();
  return image;
})().catch((e) => { picture = undefined; throw e; }));

let warm: Promise<Painter> | undefined;
/** Has the star's program built in a worker: the first time it would hold up the whole panel for seconds. */
const prepare = () => (warm ??= new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./warm.ts', import.meta.url), { type: 'module' });
  const end = (by: Painter | null) => { worker.terminate(); if (by) resolve(by); else reject(new Error('The star cannot be drawn here')); };
  worker.onmessage = (e: MessageEvent<Painter | null>) => end(e.data);
  worker.onerror = () => end(null);
}));

/** Draws the moving star over the still one. Throws when this computer can't. */
export async function light(el: HTMLElement, place: keyof typeof STARS, lost: () => void): Promise<Lamp> {
  const [image, by] = await Promise.all([load(), prepare()]);
  const { frame, speed } = STARS[place];
  let mount: ShaderMount;
  try {
    mount = new ShaderMount(el, heatmapFragmentShader, uniforms(place, image), { failIfMajorPerformanceCaveat: by === 'card' }, 0, frame, 1, by === 'card' ? MOST_PIXELS : FEW_PIXELS, ['u_image']);
  } catch (e) {
    el.replaceChildren();
    throw e;
  }
  mount.canvasElement.addEventListener('webglcontextlost', lost);
  let timer: ReturnType<typeof setInterval> | undefined;
  let at = frame;
  const slowly = (on: boolean) => {
    clearInterval(timer);
    if (on) timer = setInterval(() => mount.setFrame(at += speed * 1000 / PICTURES_A_SECOND), 1000 / PICTURES_A_SECOND);
  };
  return {
    run: (on) => { if (by === 'card') mount.setSpeed(on ? speed : 0); else slowly(on); },
    end: () => { clearInterval(timer); mount.canvasElement.removeEventListener('webglcontextlost', lost); mount.dispose(); }
  };
}
