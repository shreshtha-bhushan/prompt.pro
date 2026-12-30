/** The AI sites' message boxes in real Chrome, with the real content scripts and styles. */
const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright-core');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
/** In the order the manifest loads them */
const SCRIPTS = JSON.parse(read('manifest.json')).content_scripts[0].js;

const css = `<style>body{margin:0;font:14px sans-serif}.row{display:flex;gap:8px;align-items:center}
.box{border:1px solid #999;border-radius:20px;padding:10px;width:640px;margin:560px auto 0}
[contenteditable="true"],textarea{min-height:24px;max-height:130px;overflow:auto;min-width:200px;flex:1}button{min-width:32px;height:32px}main{display:flow-root;height:760px}</style>`;
/** Gemini shows Send only while there is text */
const sendAppears = (row, send) => `<script>{const row = document.querySelector('${row}'); const editor = document.querySelector('#c [contenteditable="true"]');
  const show = () => { const old = row.querySelector('[data-send]'); const has = !!editor.textContent.trim(); if (has && !old) row.insertAdjacentHTML('beforeend', '${send}'); if (!has) old?.remove(); };
  new MutationObserver(show).observe(editor, { childList: true, subtree: true, characterData: true }); show(); }</script>`;
// Grok and both Geminis are copied from the real pages of December 2026
const sites = {
  ChatGPT: ['https://chatgpt.com/', `<main><form class="box" id="c"><div class="row">
    <button type="button" aria-label="Add files and more"></button>
    <div contenteditable="true" id="prompt-textarea" class="ProseMirror"><p><br></p></div>
    <button type="button" data-testid="send-button" aria-label="Send message"></button></div></form></main>`],
  Claude: ['https://claude.ai/chat/1', `<main><div class="box" id="c">
    <div contenteditable="true" class="ProseMirror" aria-label="Write your prompt to Claude"><p><br></p></div>
    <div class="row"><button type="button" aria-label="Add content"></button>
    <button type="button" aria-label="Send message"></button></div></div></main>`, 'ownCursor'],
  Gemini: ['https://gemini.google.com/app', `<main><form class="box" id="c"><div style="display:grid;grid-template-columns:auto 1fr auto;align-items:center">
    <div><button type="button" aria-label="Open input menu to select tools and upload types"></button></div>
    <div style="min-width:0"><div contenteditable="true" data-lexical-editor="true" data-test-id="prompt-input" role="textbox" aria-label="Ask Gemini"><p><br></p></div></div>
    <div class="row" id="end" style="flex-shrink:0"><div><button type="button" data-test-id="bard-mode-menu-button" aria-label="Selected model: Helium" style="width:95px"></button></div>
    <div style="display:flex;justify-content:center;width:48px;flex-shrink:0"><button type="button" aria-label="Dictate" style="flex-shrink:0"></button></div></div></div></form></main>
    ${sendAppears('#end', '<button type="submit" data-send data-test-id="send-button" aria-label="Send message"></button>')}`, 'lexical'],
  'Gemini (older page)': ['https://gemini.google.com/app', `<main><div class="box input-area-container" id="c">
    <rich-textarea><div class="ql-editor" contenteditable="true" aria-label="Enter a prompt for Gemini"><p><br></p></div></rich-textarea>
    <div class="row trailing-actions"><button type="button" aria-label="Open mode picker" style="width:80px"></button><div><button type="button" aria-label="Microphone"></button></div></div></div></main>
    ${sendAppears('.trailing-actions', '<div data-send><button type="button" class="send-button" aria-label="Send message"></button></div>')}`],
  Grok: ['https://grok.com/', `<main><form class="box" id="c"><div data-testid="chat-input"><div contenteditable="true" role="textbox" aria-label="Message Grok" class="tiptap ProseMirror"><p><br></p></div></div>
    <div class="row" style="justify-content:space-between"><div class="row"><button type="button" data-testid="attach-button" aria-label="Add files, skills, and connectors"></button></div>
    <div class="row"><button type="submit" data-testid="chat-submit" aria-label="Send"></button></div></div></form></main>
    <textarea tabindex="-1" aria-hidden="true" style="visibility:hidden;position:absolute;height:0"></textarea>`],
};

const launch = (args = []) => chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  args: ['--no-sandbox', ...args],
});

/**
 * Opens a site's message box. `connect(page)` must put a `chrome` object on the page.
 * `change(html)` may alter the page first; `replace` maps a file name to another path.
 */
/** How some editors behave differently from a plain editable field */
const EDITORS = {
  // ChatGPT and Claude may turn '---' into a line
  rule: (e) => e.addEventListener('input', () => e.querySelectorAll('p').forEach((p) => { if (p.textContent === '---') p.replaceWith(document.createElement('hr')); })),
  // Lexical (Gemini) edits its own copy, at a selection it learns of late, then draws that copy.
  // Edits it was not told about are undone. The browser types inside a line, with an input event;
  // everything else Lexical writes itself, with none. Checked against gemini.google.com and
  // playground.lexical.dev.
  lexical: (e) => {
    e.dataset.lexicalEditor = 'true';
    let text = [...e.children].map((c) => c.textContent).join('\n'); let at = [0, 0]; let waiting = 0;
    const draw = () => e.replaceChildren(...text.split('\n').map((line) => { const p = document.createElement('p'); p.append(line || document.createElement('br')); return p; }));
    const offset = (node, n) => { const r = document.createRange(); r.setStart(e, 0); r.setEnd(node, n); const f = document.createElement('div'); f.append(r.cloneContents()); return [...f.children].map((c) => c.textContent).join('\n').length; };
    document.addEventListener('selectionchange', () => { const s = getSelection(); if (!waiting && s.rangeCount && e.contains(s.anchorNode)) { const r = s.getRangeAt(0); at = [offset(r.startContainer, r.startOffset), offset(r.endContainer, r.endOffset)]; } });
    const redraw = () => {
      draw();
      let left = at[0];
      for (const p of e.children) {
        if (left <= p.textContent.length) { getSelection().collapse(p.firstChild.nodeType === 3 ? p.firstChild : p, left); return; }
        left -= p.textContent.length + 1;
      }
    };
    e.addEventListener('input', () => { if ([...e.children].map((c) => c.textContent).join('\n') !== text) redraw(); });
    e.addEventListener('beforeinput', (ev) => {
      if (ev.inputType === 'insertText' && !waiting && at[0] === at[1] && getSelection().anchorNode.nodeType === 3) {
        text = text.slice(0, at[0]) + ev.data + text.slice(at[0]);
        at = [at[0] + ev.data.length, at[0] + ev.data.length];
        return;
      }
      ev.preventDefault();
      const added = ev.dataTransfer?.getData('text/plain') || ev.data || '';
      const from = ev.inputType === 'deleteContentBackward' && at[0] === at[1] ? Math.max(0, at[0] - 1) : at[0];
      text = text.slice(0, from) + added + text.slice(at[1]);
      at = [from + added.length, from + added.length];
      waiting++; setTimeout(() => { waiting--; redraw(); }, window.__drawDelay ?? 20);
    });
  },
  // Claude writes at its own cursor. It takes over the page's selection, but in the first frame
  // after it gets the focus back it puts its old cursor back instead. "Select all" always
  // reaches it. Its page is busy, so that frame can be late. Checked against claude.ai.
  ownCursor: (e) => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => setTimeout(() => frame(run), 70);
    let own = null; let returning = false;
    const read = () => { const s = getSelection(); if (!returning && s.rangeCount && e.contains(s.anchorNode)) own = s.getRangeAt(0).cloneRange(); };
    const putBack = () => { if (own) { getSelection().removeAllRanges(); getSelection().addRange(own.cloneRange()); } };
    document.addEventListener('selectionchange', read);
    e.addEventListener('focus', () => { returning = true; requestAnimationFrame(() => { putBack(); returning = false; }); });
    const native = document.execCommand.bind(document);
    document.execCommand = (command, ...rest) => {
      if (!e.contains(document.activeElement)) return native(command, ...rest);
      if (command === 'selectAll') { const done = native(command, ...rest); own = getSelection().getRangeAt(0).cloneRange(); return done; }
      read();
      putBack();
      return native(command, ...rest);
    };
  },
  // Never gives up its cursor at the end of the text
  keepsCursor: (e) => {
    const toEnd = () => { const s = getSelection(); if (!s.isCollapsed || (e.contains(s.anchorNode) && s.anchorOffset === 0)) { s.selectAllChildren(e); s.collapseToEnd(); } };
    document.addEventListener('selectionchange', toEnd);
  },
  refuses: (e) => {
    const before = e.innerHTML;
    const watch = new MutationObserver(() => { e.innerHTML = before; watch.takeRecords(); });
    watch.observe(e, { childList: true, subtree: true, characterData: true });
  },
};

async function openSite(browser, site, { connect, editor: behaviour = sites[site][2], change = (html) => html, url: at, viewport = { width: 1280, height: 800 }, replace = {} }) {
  const source = (file) => (replace[file] ? fs.readFileSync(replace[file], 'utf8') : read(file));
  const styles = source('styles/injected.css');
  const [usual, body] = sites[site]; const url = at || usual;
  const context = await browser.newContext({ viewport });
  await context.route('**/*', (r) => {
    if (r.request().url().endsWith('/styles/injected.css')) {
      return r.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: styles });
    }
    return r.request().isNavigationRequest()
      ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>${css}<body>${change(body)}</body>` })
      : r.abort();
  });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { timeout: 20000 }); // Chrome may still be starting
  page.setDefaultTimeout(20000); // a busy computer can take seconds to draw the page
  await page.evaluate(() => {
    window.__pageClicks = 0;
    document.addEventListener('click', (e) => { if (e.target.id !== 'promptpro-host') window.__pageClicks++; }, true);
  });
  await connect(page);
  await page.addStyleTag({ content: styles });
  for (const file of SCRIPTS) await page.addScriptTag({ content: source(file) });
  await page.waitForSelector('#promptpro-upgrade-btn');

  const editor = page.locator('#c [contenteditable="true"], #c textarea').first();
  if (behaviour) await editor.evaluate(EDITORS[behaviour]);
  return {
    page, errors, editor,
    close: () => context.close(),
    text: async () => (await editor.evaluate((e) => e.value ?? e.innerText)).trim(),
    isOpen: () => page.locator('#promptpro-popover').isVisible(),
    pageClicks: () => page.evaluate(() => window.__pageClicks),
    type: async (text) => { await editor.click(); await page.keyboard.type(text); },
    async wheel(selector, distance) {
      const el = page.locator(selector).first();
      const b = await el.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.wheel(0, distance);
      // A busy computer can take longer than a moment to scroll
      for (let i = 0; i < 30 && !(await el.evaluate((e) => e.scrollTop)); i++) await page.waitForTimeout(100);
      await page.waitForTimeout(300);
      return el.evaluate((e) => e.scrollTop);
    },
    // A raw mouse click: it goes to whatever is on top at that point, as a user's would
    async click(selector) {
      const el = page.locator(selector).first();
      await el.waitFor({ state: 'visible' });
      await page.waitForTimeout(350); // opening animation
      let b = await el.boundingBox();
      for (let i = 0, was; i < 40 && JSON.stringify(b) !== was; i++) { // on a busy computer it still moves
        was = JSON.stringify(b);
        await page.waitForTimeout(50);
        b = await el.boundingBox();
      }
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(250);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    },
  };
}

/** A `connect` that gives the page a `chrome` object answered by the real service worker code. */
const connectWorker = (worker) => async (page) => {
  await page.exposeFunction('__send', (m) => worker.send(m.type, m.payload));
  await page.exposeFunction('__storage', (op, arg) => worker.local[op](arg));
  await page.evaluate(() => {
    const listeners = []; window.__changed = (c) => listeners.forEach((l) => l(c, 'local'));
    const call = (op) => (arg, cb) => { const p = window.__storage(op, arg); if (cb) p.then(cb); return p; };
    // What the panel does with a tab: __tell(message) answers as chrome.tabs.sendMessage, __connect() as chrome.tabs.connect
    const event = () => { const list = []; return { list, addListener: (l) => list.push(l), removeListener: (l) => list.splice(list.indexOf(l), 1) }; };
    const onMessage = event(); const onConnect = event();
    window.__tell = (m, id = 'ext') => new Promise((resolve) => { if (!onMessage.list.map((l) => l(m, { id }, resolve)).includes(true)) resolve(); });
    window.__connect = (name = 'promptpro-panel', hear = () => {}) => {
      const states = []; const onDisconnect = event();
      onConnect.list.forEach((l) => l({ name, postMessage: (m) => { states.push(m); hear(m); }, onDisconnect, onMessage: event(), disconnect() {} }));
      return { states, close: () => onDisconnect.list.forEach((l) => l()) };
    };
    window.chrome = {
      runtime: { id: 'ext', getManifest: () => ({ version: '1' }), onMessage, onConnect, getURL: (p) => `https://ext.invalid/${p}`,
        sendMessage: (m, cb) => { const p = window.__send(m); if (cb) p.then(cb); return p; } },
      storage: { local: { get: call('get'), set: call('set'), remove: call('remove') }, onChanged: { addListener: (l) => listeners.push(l) } },
    };
  });
  worker.onStorage((changes, area) => { if (area !== 'session') page.evaluate((c) => window.__changed?.(c), JSON.parse(JSON.stringify(changes))).catch(() => {}); });
};

module.exports = { sites, launch, openSite, connectWorker };
