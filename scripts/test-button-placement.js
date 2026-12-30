/**
 * Runs the real content/main.js in real Chrome against page layouts that broke the
 * inline button: hidden Send buttons, hidden editor twins, Project instruction
 * fields, dialogs, client-side navigation and streaming replies.
 *
 *   npm i --no-save playwright-core
 *   node scripts/test-button-placement.js [path/to/main.js]
 *
 * Set CHROME_PATH if Chrome is not in a standard location.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright-core');

const MAIN = process.argv[2] || path.join(__dirname, '..', 'content', 'main.js');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const before = JSON.parse(read('manifest.json')).content_scripts[0].js.filter((file) => file !== 'content/main.js');
const source = [...before.map(read), fs.readFileSync(MAIN, 'utf8')].join('\n');
const styles = read('styles/injected.css');

const css = `<style>body{margin:0;font:14px sans-serif}.row{display:flex;gap:8px;align-items:center}
.box{border:1px solid #999;border-radius:20px;padding:10px;width:640px;margin:20px auto}
[contenteditable]{min-height:24px;min-width:300px;flex:1}button{width:32px;height:32px}.hide{display:none}main{display:block;min-height:700px}</style>`;
const chatgptComposer = (id = 'c') => `<form class="box" id="${id}"><div class="row">
  <button type="button" aria-label="Add files and more"></button>
  <div contenteditable="true" id="prompt-textarea" class="ProseMirror"><p data-placeholder="Ask anything"></p></div>
  <button type="button" aria-label="Start dictation"></button>
  <span class="hide"><button type="button" aria-label="Send message"></button></span></div></form>`;
const claudeComposer = (id = 'c') => `<div class="box" id="${id}">
  <div contenteditable="true" class="ProseMirror" aria-label="Write your prompt to Claude"><p></p></div>
  <div class="row"><button type="button" aria-label="Add content"></button><button type="button">Model</button>
  <button type="button" aria-label="Use voice mode"></button></div></div>`;

const geminiComposer = `<div class="box input-area-container" id="c"><rich-textarea><div class="ql-editor" contenteditable="true" aria-label="Enter a prompt for Gemini"><p></p></div></rich-textarea>
  <div class="row trailing-actions"><button type="button" aria-label="Microphone"></button><div><button type="button" class="send-button" aria-label="Send message"></button></div></div></div>`;
const grokComposer = `<form class="box" id="c"><div contenteditable="true" role="textbox" aria-label="Message Grok" class="tiptap ProseMirror"><p></p></div>
  <div class="row"><button type="button" data-testid="attach-button" aria-label="Add files, skills, and connectors"></button><div class="row"><button type="submit" data-testid="chat-submit" aria-label="Send"></button></div></div></form>`;

const cases = [
  ['ChatGPT chat with a hidden Send button', 'https://chatgpt.com/', `<main>${chatgptComposer()}</main>`],
  ['ChatGPT Project: hidden Send button comes first in the page', 'https://chatgpt.com/g/g-p-1/project',
    `<main><div class="hide"><form><textarea></textarea><button data-testid="send-button" aria-label="Send prompt"></button></form></div>
     <h1>My project</h1>${chatgptComposer()}<section><button>Chats</button><button>Sources</button></section></main>`],
  ['ChatGPT Project: visible instructions field below the composer', 'https://chatgpt.com/g/g-p-1/project',
    `<main>${chatgptComposer()}<section class="box"><textarea aria-label="Project instructions" style="width:400px;height:60px"></textarea><button>Save</button></section></main>`],
  ['Claude Project: hidden textarea is the last editor', 'https://claude.ai/project/1',
    `<main><h1>Project</h1>${claudeComposer()}<section><button>Set project instructions</button></section>
     <div class="hide"><textarea></textarea><button>Save</button></div></main>`],
  ['Claude Project: visible instructions editor in a side panel', 'https://claude.ai/project/1',
    `<main><div class="row" style="align-items:flex-start"><div>${claudeComposer()}</div>
     <div class="box" style="width:300px"><textarea aria-label="Project instructions" style="width:200px"></textarea><button>Edit</button></div></div></main>`],
  ['Claude chat', 'https://claude.ai/chat/1', `<main><p>hi</p>${claudeComposer()}</main>`],
];

const state = () => {
  const b = document.getElementById('promptpro-btn') || document.querySelector('.promptpro-container button');
  const all = document.querySelectorAll('.promptpro-container').length;
  if (!b) return { ok: false, why: 'no button', all };
  const r = b.getBoundingClientRect();
  const inComposer = !!b.closest('#c');
  const hit = r.width ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
  const clickable = !!hit && (hit === b || b.contains(hit));
  return { ok: r.width > 1 && inComposer && clickable && all === 1, why: `width=${r.width} inComposer=${inComposer} clickable=${clickable}`, all };
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    args: ['--no-sandbox'],
  });
  let failed = 0;
  const report = (name, ok, why = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + why}`); };

  async function open(url, body) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.route('**/*', (r) => r.request().isNavigationRequest()
      ? r.fulfill({ contentType: 'text/html', body: `<!doctype html>${css}<body>${body}</body>` })
      : r.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    // Content scripts live in an isolated world, so the page's history calls are not hooked
    await page.evaluate(() => { window.__push = history.pushState.bind(history); });
    await page.evaluate(() => {
      const area = { get: (k, cb) => { cb?.({}); return Promise.resolve({}); }, set: (v, cb) => { cb?.(); return Promise.resolve(); }, remove: (k, cb) => cb?.() };
      const ev = { addListener() {}, removeListener() {} };
      window.chrome = { runtime: { id: 'x', getURL: (p) => 'https://ext.invalid/' + p, onMessage: ev, onConnect: ev, sendMessage: (m, cb) => { cb?.({}); return Promise.resolve({}); }, getManifest: () => ({}) }, storage: { local: area, sync: area, onChanged: ev } };
    });
    await page.addStyleTag({ content: styles });
    await page.addScriptTag({ content: source });
    return { page, context, errors };
  }

  for (const [name, url, body] of cases) {
    const { page, context, errors } = await open(url, body);
    await page.waitForTimeout(1200);
    const s = await page.evaluate(state);
    report(name, s.ok && errors.length === 0, s.why + ' ' + errors.join('; '));
    await context.close();
  }

  { // chat -> Project without a page load
    const { page, context } = await open('https://claude.ai/chat/1', `<main>${claudeComposer()}</main>`);
    await page.waitForTimeout(600);
    await page.evaluate((html) => { window.__push({}, '', '/project/9'); document.querySelector('main').innerHTML = html; },
      `<h1>Project</h1>${claudeComposer()}<div class="hide"><textarea></textarea><button>Save</button></div>`);
    await page.waitForTimeout(1500);
    const s = await page.evaluate(state);
    report('Moving from a chat to a Project without a reload', s.ok, s.why);
    await context.close();
  }

  { // composer replaced while a reply keeps streaming
    const { page, context } = await open('https://chatgpt.com/g/g-p-1/c/1', `<main><div id="log"></div><div id="slot">${chatgptComposer()}</div></main>`);
    await page.waitForTimeout(600);
    await page.evaluate((html) => {
      setInterval(() => { const s = document.createElement('span'); s.textContent = 'x '; document.getElementById('log').append(s); }, 20);
      document.getElementById('slot').innerHTML = html;
    }, chatgptComposer());
    await page.waitForTimeout(900);
    const s = await page.evaluate(state);
    report('Button returns within a second during a streaming reply', s.ok, s.why);
    await context.close();
  }

  // The shadow DOM search used to find our own hidden preview and take it for the message box
  await Promise.all([
    ['Gemini', 'https://gemini.google.com/app', geminiComposer], ['Grok', 'https://grok.com/', grokComposer],
  ].map(async ([site, url, composer]) => {
    const { page, context } = await open(url, '<main><div id="log"></div><div id="slot"></div></main>');
    await page.evaluate(() => { setInterval(() => { const s = document.createElement('span'); s.textContent = 'x '; document.getElementById('log').append(s); }, 20); });
    await page.waitForTimeout(4000);
    const r = await page.evaluate((html) => new Promise((res) => {
      const slot = document.getElementById('slot');
      let inserted = 0;
      let firstMs = null;
      const start = performance.now();
      new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
        if (n.classList?.contains('promptpro-container')) { inserted++; firstMs ??= Math.round(performance.now() - start); }
      }))).observe(slot, { childList: true, subtree: true });
      slot.innerHTML = html;
      setTimeout(() => res({ inserted, firstMs }), 2500);
    }), composer);
    report(`${site}: a message box that arrives late gets one button within a second`, r.inserted === 1 && r.firstMs < 1000, JSON.stringify(r));
    await context.close();
  }));

  { // nothing to attach to: must stay quiet, not loop
    const { page, context } = await open('https://claude.ai/settings', '<main><h1>Settings</h1><textarea class="hide"></textarea></main>');
    const n = await page.evaluate(() => new Promise((res) => { let c = 0; new MutationObserver((m) => { c += m.length; }).observe(document.body, { childList: true, subtree: true }); setTimeout(() => res(c), 3000); }));
    report('No injection loop on a page without a message box', n < 20, `${n} mutations in 3s`);
    await context.close();
  }

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nAll placement tests passed');
  process.exit(failed ? 1 : 0);
})();
