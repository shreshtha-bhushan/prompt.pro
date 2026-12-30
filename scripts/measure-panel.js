/**
 * How fast the side panel is: the unpacked extension in Chrome with an empty profile, and Chrome's own side panel.
 * It has an account and data on the device, and no connection. Nothing leaves the computer.
 *
 *   node scripts/measure-panel.js fast            opening, first drawings, scrolling: five times, about two minutes
 *   node scripts/measure-panel.js long            memory over ten minutes, then a minute at rest: five at once
 *   ... no-gpu                                    the same without the graphics card
 *   WINDOW=none                                   without a window
 *   MINUTES=1 RUNS=1                              for a quick try
 */
const fs = require('fs'); const os = require('os'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const { as } = require('./lib/open-panel');
const { uuid } = require('./lib/fake-cloud');
const { pack } = require('./pack-extension');

const ROOT = path.join(__dirname, '..');
const [what, card] = process.argv.slice(2);
const RUNS = Number(process.env.RUNS) || 5; const MINUTES = Number(process.env.MINUTES) || 10;
/** A real window, beside the screen: its toolbar has the graphics card at work before the panel opens, as for a user */
const HIDDEN = process.env.WINDOW === 'none';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const CARD = process.env.NO_STAR ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-3d-apis'] : card === 'no-gpu' ? ['--disable-gpu', '--disable-3d-apis'] : ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];

const CHAT = `<!doctype html><title>Chat</title><main><form class="box"><div class="row"><button type="button" aria-label="Add files and more"></button>
<div contenteditable="true" id="prompt-textarea" class="ProseMirror"><p>write a post about our summer menu</p></div>
<button type="button" data-testid="send-button" aria-label="Send message"></button></div></form></main>`;

const DATA = () => {
  const text = 'Write a newsletter about the new summer menu for our regular guests, with the opening hours and one offer. ';
  const day = (n) => new Date(Date.now() - n * 432e5).toISOString();
  return {
    authSession: as('user_1'), lastUserId: 'user_1', firstUse: { welcomed: true, upgraded: true }, projects: [], contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false },
    entitlementSnapshot: { owner: 'user_1', tier: 'plus', creditsBalance: 100, monthlyCredits: 500, creditsResetAt: new Date(Date.now() + 1e9).toISOString(), allowedModes: ['quick', 'advanced'], limits: { contextBlocks: 50, savedPrompts: 250 } },
    promptDb: {
      historyLimit: 50,
      history: Array.from({ length: 50 }, (_, n) => ({ id: uuid(100 + n), text: `${text.repeat(4)}${n}`, originalText: `Message ${n} ${text}`, score: 90, scoreBefore: 40, site: 'chatgpt', strategy: 'enhance', timestamp: Date.parse(day(n)), createdAt: day(n) })),
      library: Array.from({ length: 20 }, (_, n) => ({ id: uuid(200 + n), title: `Newsletter ${n}`, text, tags: [] })),
      contextBlocks: Array.from({ length: 20 }, (_, n) => ({ id: uuid(300 + n), title: `Note ${n}`, content: text, projectId: null, active: n < 3 }))
    }
  };
};

/** Starts Chrome: with an empty profile, or once more with the one in `dir` */
async function open(dir = null) {
  const isNew = !dir;
  dir ??= fs.mkdtempSync(path.join(os.tmpdir(), 'promptpro-measure-'));
  // A copy of what is shipped: Chrome reads every file of the folder it is given, node_modules too
  const copy = path.join(dir, 'extension');
  if (isNew) {
    pack({ from: ROOT, to: copy });
    // Under 20% battery Chrome would draw every page at 30 frames a second
    fs.mkdirSync(path.join(dir, 'profile')); fs.writeFileSync(path.join(dir, 'profile', 'Local State'), JSON.stringify({ performance_tuning: { battery_saver_mode: { state: 0 } } }));
  }
  const ctx = await chromium.launchPersistentContext(path.join(dir, 'profile'), {
    channel: 'chrome', headless: HIDDEN, viewport: null, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--window-size=1400,900', ...(HIDDEN ? [] : ['--window-position=-4000,0']), '--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND', ...CARD]
  });
  const all = await ctx.browser().newBrowserCDPSession();
  const { id } = await all.send('Extensions.loadUnpacked', { path: copy });
  const chat = ctx.pages()[0];
  await chat.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html', body: CHAT }));
  // A page of the extension that is not the panel: it holds the button that opens it
  const helper = await ctx.newPage(); await helper.goto(`chrome-extension://${id}/manifest.json`);
  const ours = await ctx.newCDPSession(helper);
  const run = async (expression, more = {}) => {
    const { result, exceptionDetails } = await ours.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true, ...more });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await run('(async () => { while (!(await chrome.storage.local.get("firstUse")).firstUse) await new Promise((r) => setTimeout(r, 50)); })()'); // the worker has set itself up
  await run(`chrome.storage.local.set(${JSON.stringify(DATA())})`);
  await chat.goto('https://chatgpt.com/'); await chat.bringToFront(); await wait(1500);
  const windowId = await run('chrome.tabs.query({url:"https://chatgpt.com/*"}).then(([t])=>t.windowId)');

  const targets = async () => (await all.send('Target.getTargets')).targetInfos;
  const stopWorker = async () => {
    await ours.send('ServiceWorker.enable'); await ours.send('ServiceWorker.stopAllWorkers');
    for (let i = 0; i < 50; i++) { if (!(await targets()).some((t) => t.type === 'service_worker')) return; await wait(100); }
    throw new Error('the worker does not stop');
  };

  /** Presses the button, and talks to the panel that opens */
  async function openPanel(first = "0") {
    let target = null;
    const pressed = await run('window.__pressed = Date.now()');
    const opened = run(`chrome.sidePanel.open({ windowId: ${windowId} })`);
    for (const end = Date.now() + 10000; !target && Date.now() < end;) target = (await targets()).find((t) => t.url.includes('panel/dist/index.html'))?.targetId;
    if (!target) throw new Error('the panel did not open');
    const { sessionId } = await all.send('Target.attachToTarget', { targetId: target, flatten: false });
    let last = 0; const waiting = new Map();
    const hear = ({ sessionId: from, message }) => { if (from !== sessionId) return; const m = JSON.parse(message); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result); } };
    all.on('Target.receivedMessageFromTarget', hear);
    const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++last; waiting.set(n, { resolve, reject }); all.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: n, method, params }) }).catch(reject); });
    const inPanel = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    await inPanel(first);
    const ready = await inPanel(`new Promise((done, no) => {
      const can = () => { const b = document.querySelector('.msgc .cta'); return b && !b.disabled && /credit/.test(b.textContent); };
      const there = can(); setTimeout(() => no(new Error('no Upgrade button: ' + document.body.innerText.slice(0, 300))), 10000);
      (function look() { if (can()) done({ at: Date.now(), there, began: performance.timeOrigin }); else requestAnimationFrame(look); }());
    })`);
    await opened;
    const press = async (selector) => {
      const { x, y } = await inPanel(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error('no ' + ${JSON.stringify(selector)}); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    };
    const close = async () => { all.off('Target.receivedMessageFromTarget', hear); await all.send('Target.closeTarget', { targetId: target }); await wait(1500); };
    return { took: ready.at - pressed, loaded: ready.at - ready.began, sure: !ready.there, send, inPanel, press, close };
  }
  const close = async (keep = false) => {
    await Promise.race([ctx.close().catch(() => {}), wait(30000)]);
    if (keep) return dir;
    // Windows holds on to the files of a browser for a moment after it has gone
    for (let i = 0; i < 40; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); return dir; } catch { await wait(500); } }
    console.log(`  could not delete ${dir}`);
    return dir;
  };
  const processes = async () => (await all.send('SystemInfo.getProcessInfo')).processInfo;
  return { all, openPanel, stopWorker, close, processes };
}

/** From the press to the frame that shows the answer, as Chrome itself measures it. Under 16 ms it says nothing. */
const LISTEN = `window.__seen = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'click' || e.name === 'pointerup') window.__seen.push(e.duration); }).observe({ type: 'event', durationThreshold: 16 });`;
async function drawing(p, selector, shows) {
  await p.inPanel('window.__seen = []; 0'); await p.press(selector); await wait(700);
  if (!await p.inPanel(`!!document.querySelector(${JSON.stringify(shows)})`)) throw new Error(`${shows} did not come`);
  return Math.max(16, ...await p.inPanel('window.__seen'));
}

async function fast() {
  const rows = {};
  const add = (name, value) => (rows[name] ??= []).push(value);
  for (let i = 0; i < RUNS; i++) {
    // Once in an empty profile: Chrome has to build everything it draws with. It keeps that for the next time it starts.
    let c = await open(); await c.stopWorker(); add('First opening ever, ms', (await c.openPanel()).took); await wait(6000);
    c = await open(await c.close(true));
    try {
      await c.stopWorker();
      const p = await c.openPanel(); add('Cold start, ms', p.took); add('  of that, the page itself, ms', Math.round(p.loaded));
      if (!p.sure) console.log('  (the button was there before the first look: the true time is shorter)');
      await wait(1500); await p.inPanel(LISTEN);
      add('First drawing of History, ms', await drawing(p, '[role=tab]:nth-of-type(2)', '#p-history:not([inert])'));
      const frames = await p.inPanel(`(() => { const box = [document.querySelector('#p-history'), ...document.querySelectorAll('#p-history *')].find((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY)); window.__box = box; const r = box.getBoundingClientRect(); window.__times = []; (function look(t) { window.__times.push(t); if (window.__times) requestAnimationFrame(look); }(performance.now())); return { x: r.left + r.width / 2, y: r.top + r.height / 2, rows: document.querySelectorAll('#p-history .swipe').length }; })()`);
      if (frames.rows !== 50) throw new Error(`${frames.rows} rows in History, not 50`);
      await p.inPanel('window.__times.length = 0; window.__box.scrollTop');
      for (let n = 0; n < 90; n++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: frames.x, y: frames.y, deltaX: 0, deltaY: n < 45 ? 60 : -40 }); await wait(20); }
      const seen = await p.inPanel('({ gaps: window.__times.slice(2).map((t, i) => t - window.__times[i + 1]), end: window.__box.scrollTop })');
      if (!seen.gaps.length || !seen.end) throw new Error('History did not scroll');
      add('Scrolling: frames within 17 ms, %', Math.round(1000 * seen.gaps.filter((g) => g <= 17.2).length / seen.gaps.length) / 10); add('  longest frame, ms', Math.round(Math.max(...seen.gaps))); add('  frames', seen.gaps.length);
      add('First drawing of Library, ms', await drawing(p, '[role=tab]:nth-of-type(3)', '#p-library:not([inert])'));
      add('First drawing of Context, ms', await drawing(p, '[role=tab]:nth-of-type(4)', '#p-context:not([inert])'));
      add('First drawing of the profile, ms', await drawing(p, 'button[aria-label="Profile and settings"]', '.push, .sheet'));
      await p.close(); const again = await c.openPanel(); add('Warm start, ms', again.took); add('  of that, the page itself (warm), ms', Math.round(again.loaded));
    } finally { await c.close(); }
  }
  return rows;
}

async function long() {
  const rows = {}; const add = (name, value) => (rows[name] ??= []).push(Math.round(value * 100) / 100);
  await Promise.all(Array.from({ length: RUNS }, async (_, i) => {
    await wait(i * 4000);
    const c = await open();
    try {
      const p = await c.openPanel(); const used = async () => { await p.send('HeapProfiler.collectGarbage'); await p.send('HeapProfiler.collectGarbage'); return (await p.send('Runtime.getHeapUsage')).usedSize / 2 ** 20; };
      await wait(5000); const samples = [await used()];
      for (let n = 0; n < 50; n++) {
        await p.press(`[role=tab]:nth-of-type(${(n + 1) % 4 + 1})`); await wait(MINUTES * 60000 / 50);
        if ((n + 1) % 5 === 0) samples.push(await used());
      }
      console.log(`  memory of panel ${i + 1}, MB: ${samples.map((s) => s.toFixed(1)).join(' ')}`);
      add('Memory at the start, MB', samples[0]); add('Memory at the end, MB', samples.at(-1)); add('  growth in the second half, MB', samples.at(-1) - samples[5]);
      // At rest, the star comes to a stop after 20 seconds
      for (const [name, tab] of [['Home, star at rest', 1], ['History, star hidden', 2]]) {
        await p.press(`[role=tab]:nth-of-type(${tab})`); await wait(25000);
        const before = await c.processes(); const from = Date.now(); await wait(Math.min(60000, MINUTES * 60000)); const after = await c.processes(); const s = (Date.now() - from) / 1000;
        const of = (type) => after.filter((a) => a.type === type).reduce((sum, a) => sum + a.cpuTime - (before.find((b) => b.id === a.id)?.cpuTime ?? 0), 0) / s * 100;
        add(`${name}: pages and graphics, % of a core`, of('renderer') + of('GPU')); add('  the rest of Chrome, % of a core', of('browser'));
      }
    } finally { await c.close(); }
  }));
  return rows;
}

module.exports = { open, drawing, LISTEN };
if (require.main === module) (async () => {
  if (!['fast', 'long'].includes(what)) { console.error('usage: node scripts/measure-panel.js fast|long [no-gpu]'); process.exit(2); }
  const rows = await (what === 'fast' ? fast() : long());
  const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  console.log(`\n| ${card === 'no-gpu' ? 'Without' : 'With'} the graphics card | Median | Worst | All |\n|---|---|---|---|`);
  for (const [name, list] of Object.entries(rows)) console.log(`| ${name.trim()} | ${middle(list)} | ${name.includes('%') && name.startsWith('Scroll') || name.trim() === 'frames' ? Math.min(...list) : Math.max(...list)} | ${list.join(', ')} |`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
