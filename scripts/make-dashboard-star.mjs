/**
 * Makes these pictures once: web/public/star-open.png, the star without its tile, which the shader reads, and our two still stars:
 * star-dashboard.webp behind the greeting on Home (900 x 452, at twice the size),
 * star-grain.webp, the grain around it (a tile of 240 x 240),
 * and star-door.webp beside sign in (1000 x 1000 with the star for 800, so that there is ground around it). They have the settings of web/src/ui/logo-shader-settings.ts.
 *
 *   npm i --no-save playwright-core   (in the repository's root; and npm ci in panel/)
 *   node scripts/make-dashboard-star.mjs [star-open]
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const { createServer } = await import(new URL('../panel/node_modules/vite/dist/node/index.js', import.meta.url).href);
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright-core');

const server = await createServer({
  root: at('panel'), configFile: at('panel/vite.config.ts'), server: { port: 4892 }, logLevel: 'error', optimizeDeps: { include: ['@paper-design/shaders'] },
  plugins: [{
    name: 'star', resolveId: (id) => (id === '/star-of-the-dashboard.js' ? id : null),
    load: (id) => (id !== '/star-of-the-dashboard.js' ? null : `
      import { ShaderMount, toProcessedHeatmap } from '@paper-design/shaders';
      import { fragmentShaderSource } from '@ui/logo-shader-heat';
      import { LOOKS, picture, uniforms } from '@ui/logo-shader-settings';
      // The left end of a wide card, where only the grain is
      const grain = async (size, density, quality) => {
        const image = new Image(); image.src = picture(LOOKS.dashboard); await image.decode();
        const box = document.createElement('div'); box.style.cssText = 'width:2400px;height:452px'; document.body.append(box);
        new ShaderMount(box, fragmentShaderSource, uniforms(LOOKS.dashboard, image), { preserveDrawingBuffer: true }, 0, LOOKS.dashboard.frame, density, 2400 * 452 * density * density, ['u_image']);
        for (let i = 0; i < 30; i++) await new Promise((next) => requestAnimationFrame(next));
        const cut = document.createElement('canvas'); cut.width = cut.height = size * density;
        cut.getContext('2d').drawImage(box.querySelector('canvas'), 0, 0);
        return cut.toDataURL('image/webp', quality);
      };
      // The star of assets/brand/mark-white.svg, without a tile. Paper prepares every picture on white: here on the tile's black, so that there is no edge
      const alone = async () => {
        const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M16 4C16 13 21 16 28 16C21 16 16 19 16 28C16 19 11 16 4 16C11 16 16 13 16 4Z" fill="#FFFFFF"/></svg>';
        const context = CanvasRenderingContext2D.prototype; const { fillRect } = context;
        context.fillRect = function (...at) { this.fillStyle = '#0A0A0A'; fillRect.apply(this, at); };
        try { const { blob } = await toProcessedHeatmap('data:image/svg+xml,' + encodeURIComponent(icon)); return await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); }); } finally { context.fillRect = fillRect; }
      };
      window.makeStar = async (look, width, height, density, quality, star = Math.min(width, height)) => {
        if (look === 'alone') return alone();
        if (look === 'grain') return grain(width, density, quality);
        const settings = { ...LOOKS[look], scale: LOOKS[look].scale * star / Math.min(width, height) };
        const image = new Image(); image.src = picture(LOOKS[look]); await image.decode();
        const box = document.createElement('div'); box.style.cssText = \`width:\${width}px;height:\${height}px\`; document.body.append(box);
        new ShaderMount(box, fragmentShaderSource, uniforms(settings, image), { preserveDrawingBuffer: true }, 0, LOOKS[look].frame, density, width * height * density * density, ['u_image']);
        for (let i = 0; i < 30; i++) await new Promise((next) => requestAnimationFrame(next));
        return box.querySelector('canvas').toDataURL('image/webp', quality);
      };`)
  }]
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('**/star-open.png', (route) => route.fulfill({ path: at('web/public/star-open.png') })); // the panel does not have this one
  await page.goto('http://localhost:4892/scripts/star.html');
  await page.addScriptTag({ type: 'module', url: '/star-of-the-dashboard.js' });
  await page.waitForFunction(() => String(window.makeStar).includes('look, width'));
  for (const [name, ...size] of [['star-open', 'alone'], ['star-dashboard', 'dashboard', 900, 452, 2, 0.5], ['star-grain', 'grain', 240, 240, 2, 0.5], ['star-door', 'door', 1000, 1000, 1.3, 0.3, 800]]) {
    if (process.argv[2] && process.argv[2] !== name) continue;
    const bytes = Buffer.from((await page.evaluate((s) => window.makeStar(...s), size)).split(',')[1], 'base64');
    writeFileSync(at(`web/public/${name}.${name === 'star-open' ? 'png' : 'webp'}`), bytes);
    console.log(name, bytes.length);
  }
} finally {
  await browser.close();
  await server.close();
}
