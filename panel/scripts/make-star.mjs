/**
 * Makes the star's pictures once, so that the panel does not have to:
 *   public/star.png        what the shader reads (its own preparation takes about 300 ms)
 *   public/star-home.webp  the still star of Home, 400 x 204, twice as sharp
 *   public/star-tall.webp  the still star behind Welcome and the waiting page, 380 x 608
 *
 *   npm i --no-save playwright-core   (in the repository's root)
 *   node scripts/make-star.mjs
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), server: { port: 4891 }, logLevel: 'error', optimizeDeps: { include: ['@paper-design/shaders'] } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4891/scripts/star.html');
  const pictures = await page.evaluate(() => window.makeStar());
  for (const [name, data] of Object.entries(pictures)) {
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    writeFileSync(out(name), bytes);
    console.log(name, bytes.length);
  }
} finally {
  await browser.close();
  await server.close();
}
