/**
 * Makes web/public/star-dashboard.webp once: the still star behind the greeting on the dashboard's Home, 760 x 330.
 * The panel's own pictures are made by panel/scripts/make-star.mjs. Both read web/src/ui/star-settings.ts.
 *
 *   npm i --no-save playwright-core   (in the repository's root; and npm ci in panel/)
 *   node scripts/make-dashboard-star.mjs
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
      import { ShaderMount, heatmapFragmentShader } from '@paper-design/shaders';
      import { STARS, uniforms } from '@ui/star-settings';
      window.makeStar = async () => {
        const image = new Image(); image.src = '/star.png'; await image.decode();
        const box = document.createElement('div'); box.style.cssText = 'width:760px;height:330px'; document.body.append(box);
        new ShaderMount(box, heatmapFragmentShader, uniforms('dashboard', image), { preserveDrawingBuffer: true }, 0, STARS.dashboard.frame, 1, 760 * 330 * 4, ['u_image']);
        for (let i = 0; i < 30; i++) await new Promise((next) => requestAnimationFrame(next));
        return box.querySelector('canvas').toDataURL('image/webp', 0.6);
      };`)
  }]
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4892/scripts/star.html');
  await page.addScriptTag({ type: 'module', url: '/star-of-the-dashboard.js' });
  await page.waitForFunction(() => String(window.makeStar).includes("'dashboard'") || String(window.makeStar).includes('"dashboard"'));
  const bytes = Buffer.from((await page.evaluate(() => window.makeStar())).split(',')[1], 'base64');
  writeFileSync(at('web/public/star-dashboard.webp'), bytes);
  console.log('star-dashboard.webp', bytes.length);
} finally {
  await browser.close();
  await server.close();
}
