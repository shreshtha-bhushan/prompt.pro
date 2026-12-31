/**
 * How heavy the dashboard is: each page five times, from a production build, with an empty cache. About a minute.
 *
 *   node scripts/measure-dashboard.js            builds first; SKIP_BUILD=1 uses the build that is there
 *   RUNS=1 node scripts/measure-dashboard.js     for a quick try
 *   SLOW=4 node scripts/measure-dashboard.js     with the processor 4 times slower
 */
const crypto = require('crypto');
const { build, openDashboard, wait } = require('./lib/open-dashboard');
const finish = require('./lib/finish');

const RUNS = Number(process.env.RUNS) || 5;
const PAGES = { Home: '/dashboard', Studio: '/dashboard/optimization', History: '/dashboard/history', Library: '/dashboard/library', Analytics: '/dashboard/analytics', Plans: '/dashboard/billing', Settings: '/dashboard/settings', Help: '/dashboard/help' };
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

(async () => {
  build();
  const d = await openDashboard({ gpu: true });
  await d.cloud.addUser('user_1');
  const text = 'Write a newsletter about the new summer menu for our regular guests, with the opening hours and one offer. ';
  for (let n = 0; n < 300; n++) await d.cloud.db.query(`insert into optimization_logs (user_id, site, strategy, tone, original_prompt, upgraded_prompt, score_before, score_after, created_at) values ('user_1',$1,'enhance','Professional',$2,$3,40,85, now() - $4::int * interval '5 hours')`, [['chatgpt', 'claude', 'gemini'][n % 3], `Message ${n} ${text}`, `${text.repeat(4)}${n}`, n]);
  for (let n = 0; n < 40; n++) await d.cloud.db.query(`insert into snippets (id, user_id, title, content, type) values ($1,'user_1',$2,$3,$4)`, [crypto.randomUUID(), `Newsletter ${n}`, text, n % 4 ? 'snippet' : 'context']);
  const rows = {};
  for (let run = 0; run <= RUNS; run++) {
    for (const [name, url] of Object.entries(PAGES)) {
      const page = await d.open('user_1');
      await page.addInitScript(() => {
        window.__m = { longest: 0, text: 0, lcp: 0, shift: 0, press: 0 };
        new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__m.shift += e.value; })).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.interactionId) window.__m.press = Math.max(window.__m.press, e.duration); })).observe({ type: 'event', durationThreshold: 16, buffered: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.longest = Math.max(window.__m.longest, e.duration); })).observe({ type: 'longtask', buffered: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.lcp = e.startTime; })).observe({ type: 'largest-contentful-paint', buffered: true });
        const look = () => { if ((document.querySelector('main')?.innerText.trim().length || 0) >= 40) window.__m.text = performance.now(); else requestAnimationFrame(look); };
        requestAnimationFrame(look);
      });
      const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable'); if (process.env.SLOW) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
      const scripts = new Map(); let js = 0;
      cdp.on('Network.responseReceived', (e) => { if (e.type === 'Script' && e.response.url.startsWith(d.base)) scripts.set(e.requestId, 1); });
      cdp.on('Network.loadingFinished', (e) => { if (scripts.has(e.requestId)) js += e.encodedDataLength; });
      await page.goto(url, { waitUntil: 'load' }); await wait(process.env.SLOW ? 2500 : 900); const { longest } = await page.evaluate(() => window.__m);
      if (new URL(page.url()).pathname !== url) throw new Error(`${name} went to ${page.url()}`);
      await page.keyboard.press('Control+k'); await wait(process.env.SLOW ? 1200 : 500); await page.keyboard.press('Escape'); await wait(500); // the answer to a press: Search opens and closes
      const m = { ...await page.evaluate(() => window.__m), longest };
      if (page.errors.length && run === 0) console.log(name, 'errors:', [...new Set(page.errors)].slice(0, 3).join(' | ').slice(0, 400));
      if (run) (rows[name] ??= []).push({ js: js / 1024, text: m.text, lcp: m.lcp, longest: m.longest, shift: m.shift, press: m.press }); // the first round warms the server up
      else if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
      await page.end();
    }
  }
  console.log('| Page | JavaScript sent | Main text shows | Largest part shows | Longest task | Layout shift | Answer to a press |\n|---|---|---|---|---|---|---|');
  for (const [name, list] of Object.entries(rows)) console.log(`| ${name} | ${median(list.map((r) => r.js)).toFixed(0)} KB | ${median(list.map((r) => r.text)).toFixed(0)} ms | ${median(list.map((r) => r.lcp)).toFixed(0)} ms | ${median(list.map((r) => r.longest)).toFixed(0)} ms | ${median(list.map((r) => r.shift)).toFixed(3)} | ${median(list.map((r) => r.press)).toFixed(0)} ms |`);
  await d.close(); await finish(d.browser, 0);
})().catch((e) => { console.error(e); process.exit(1); });
