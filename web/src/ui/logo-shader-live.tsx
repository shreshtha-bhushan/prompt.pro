import { useEffect, useMemo, useRef } from 'react';
import type { PaperShaderElement } from '@paper-design/shaders';
import { ShaderMount } from '@paper-design/shaders-react';
import { fragmentShaderSource } from './logo-shader-heat';
import { picture, uniforms, type LogoSettings } from './logo-shader-settings';

/** What draws in this browser. It is the processor when graphics acceleration is turned off in its settings. */
export type Painter = 'card' | 'processor';

/** Slower than this many times its pace, after so many pictures, it halves its points, and stops at the least */
const TOO_SLOW = 1.6, LOOK_AFTER = 20, LEAST = 7e4;
const FILL = { width: '100%', height: '100%' };

let warm: Promise<Painter> | undefined;
/** Has the shader's program built in a worker: the first time it would hold up the whole page for seconds. Fails where it can't be drawn. */
export const prepare = () => (warm ??= new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./logo-shader-warm.ts', import.meta.url), { type: 'module' });
  const end = (by: Painter | null) => { worker.terminate(); if (by) resolve(by); else reject(new Error('The logo cannot be drawn here')); };
  worker.onmessage = (e: MessageEvent<Painter | null>) => end(e.data);
  worker.onerror = () => end(null);
}));

interface Props {
  settings: LogoSettings;
  by: Painter;
  run: boolean;
  /** The graphics card has dropped it */
  onLost: () => void;
}

/** The moving logo: Paper's heatmap. Its own `Heatmap` prepares the picture on the page (300 ms); ours are prepared already, by panel/scripts/make-star.mjs and scripts/make-dashboard-star.mjs. */
export function LiveLogo({ settings, by, run, onLost }: Props) {
  const el = useRef<PaperShaderElement>(null);
  const at = useRef(settings.frame);
  const drawn = useMemo(() => uniforms(settings, picture(settings)), [settings]);
  const card = by === 'card';

  useEffect(() => {
    const box = el.current!;
    box.addEventListener('webglcontextlost', onLost, true);
    return () => box.removeEventListener('webglcontextlost', onLost, true);
  }, [onLost]);
  useEffect(() => {
    if (card || !run) return;
    const pace = 1000 / settings.pictures;
    let points = settings.few, before = performance.now(), since = before, count = 0;
    let next = requestAnimationFrame(function draw(now) {
      next = requestAnimationFrame(draw);
      const gap = now - before;
      if (gap < pace - 4) return;
      before = now;
      const shader = el.current?.paperShaderMount;
      shader?.setFrame(at.current += settings.speed * Math.min(gap, 200));
      if (++count < LOOK_AFTER) return;
      if ((now - since) / count > pace * TOO_SLOW && points > LEAST) shader?.setMaxPixelCount(points = Math.max(LEAST, points / 2));
      count = 0; since = now;
    });
    return () => cancelAnimationFrame(next);
  }, [card, run, settings]);

  return <ShaderMount ref={el} style={FILL} fragmentShader={fragmentShaderSource} mipmaps={MIPMAPS} uniforms={drawn} frame={settings.frame} speed={card && run ? settings.speed : 0}
    minPixelRatio={card ? settings.points : 1} maxPixelCount={card ? settings.most : settings.few} webGlContextAttributes={card ? WITH_CARD : WITHOUT} />;
}
const MIPMAPS = ['u_image'];
const WITH_CARD = { failIfMajorPerformanceCaveat: true };
const WITHOUT = { failIfMajorPerformanceCaveat: false };
