import { ShaderMount, toProcessedHeatmap } from '@paper-design/shaders';
import { fragmentShaderSource } from '@ui/logo-shader-heat';
import { LOOKS, picture, uniforms } from '@ui/logo-shader-settings';

// The same star as assets/brand/mark-white.svg
const ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0A0A0A"/><path d="M16 4C16 13 21 16 28 16C21 16 16 19 16 28C16 19 11 16 4 16C11 16 16 13 16 4Z" fill="#FFFFFF"/></svg>');
const asData = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
const frame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

window.makeStar = async () => {
  const { blob } = await toProcessedHeatmap(ICON);
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  await image.decode();
  const alone = new Image();
  alone.src = picture(LOOKS.home); // made by scripts/make-dashboard-star.mjs
  await alone.decode();
  const still = async (look, width, height, sharp) => {
    const box = document.createElement('div');
    box.style.cssText = `width:${width}px;height:${height}px`;
    document.body.append(box);
    const mount = new ShaderMount(box, fragmentShaderSource, uniforms(LOOKS[look], alone), { preserveDrawingBuffer: true }, 0, LOOKS[look].frame, sharp, width * height * 4, ['u_image']);
    for (let i = 0; i < 30; i++) await frame();
    const url = box.querySelector('canvas').toDataURL('image/webp', 0.6);
    mount.dispose();
    return url;
  };
  return { 'star.png': await asData(blob), 'star-home.webp': await still('home', 400, 204, 2), 'star-tall.webp': await still('welcome', 380, 608, 1) };
};
