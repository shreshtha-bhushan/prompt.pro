import { ShaderMount, heatmapFragmentShader } from '@paper-design/shaders';
import { STARS, uniforms } from './star-settings';

export interface Lamp { run: (on: boolean) => void; end: () => void }

const MOST_PIXELS = 1.5e6;
let picture: Promise<HTMLImageElement> | undefined;
/** What the shader reads. It was prepared before release, by scripts/make-star.mjs. */
const load = () => (picture ??= (async () => {
  const image = new Image();
  image.src = 'star.png';
  await image.decode();
  return image;
})().catch((e) => { picture = undefined; throw e; }));

/** Draws the moving star over the still one. Throws when this computer can't. */
export async function light(el: HTMLElement, place: keyof typeof STARS, lost: () => void): Promise<Lamp> {
  const image = await load();
  const { frame, speed } = STARS[place];
  let mount: ShaderMount;
  try {
    // Not where the processor would have to draw it: it is only decoration
    mount = new ShaderMount(el, heatmapFragmentShader, uniforms(place, image), { failIfMajorPerformanceCaveat: true }, 0, frame, 1, MOST_PIXELS, ['u_image']);
  } catch (e) {
    el.replaceChildren();
    throw e;
  }
  mount.canvasElement.addEventListener('webglcontextlost', lost);
  return {
    run: (on) => mount.setSpeed(on ? speed : 0),
    end: () => { mount.canvasElement.removeEventListener('webglcontextlost', lost); mount.dispose(); }
  };
}
