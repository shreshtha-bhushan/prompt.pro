/** The four AI sites' message boxes in real Chrome, with the real content scripts and styles. */
const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright-core');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
/** In the order the manifest loads them */
const SCRIPTS = JSON.parse(read('manifest.json')).content_scripts[0].js;

const css = `<style>body{margin:0;font:14px sans-serif}.row{display:flex;gap:8px;align-items:center}
.box{border:1px solid #999;border-radius:20px;padding:10px;width:640px;margin:560px auto 0}
[contenteditable="true"],textarea{min-height:24px;max-height:130px;overflow:auto;min-width:200px;flex:1}button{min-width:32px;height:32px}main{display:flow-root;height:760px}</style>`;
const sites = {
  ChatGPT: ['https://chatgpt.com/', `<main><form class="box" id="c"><div class="row">
    <button type="button" aria-label="Add files and more"></button>
    <div contenteditable="true" id="prompt-textarea" class="ProseMirror"><p><br></p></div>
    <button type="button" data-testid="send-button" aria-label="Send message"></button></div></form></main>`],
  Claude: ['https://claude.ai/chat/1', `<main><div class="box" id="c">
    <div contenteditable="true" class="ProseMirror" aria-label="Write your prompt to Claude"><p><br></p></div>
    <div class="row"><button type="button" aria-label="Add content"></button>
    <button type="button" aria-label="Send message"></button></div></div></main>`],
  Gemini: ['https://gemini.google.com/app', `<main><div class="box input-area-container" id="c">
    <rich-textarea><div class="ql-editor" contenteditable="true" aria-label="Enter a prompt for Gemini"><p><br></p></div></rich-textarea>
    <div class="row trailing-actions"><button type="button" aria-label="Microphone"></button>
    <div><button type="button" class="send-button" aria-label="Send message"></button></div></div></div></main>`],
  Perplexity: ['https://www.perplexity.ai/', `<main><div class="box" id="c"><div contenteditable="true" id="ask-input"><p><br></p></div>
    <div class="row flex"><button type="button" aria-label="Attach"></button><button type="button" aria-label="Submit"></button></div></div></main>`],
};

const launch = () => chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  args: ['--no-sandbox'],
});

/**
 * Opens a site's message box. `connect(page)` must put a `chrome` object on the page.
 * `change(html)` may alter the page first; `replace` maps a file name to another path.
 */
async function openSite(browser, site, { connect, change = (html) => html, viewport = { width: 1280, height: 800 }, replace = {} }) {
  const source = (file) => (replace[file] ? fs.readFileSync(replace[file], 'utf8') : read(file));
  const styles = source('styles/injected.css');
  const [url, body] = sites[site];
  const context = await browser.newContext({ viewport });
  await context.route('**/*', (r) => {
    if (r.request().url().endsWith('/styles/injected.css')) {
      return r.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: styles });
    }
    return r.request().isNavigationRequest()
      ? r.fulfill({ contentType: 'text/html', body: `<!doctype html>${css}<body>${change(body)}</body>` })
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
      await page.waitForTimeout(300);
      return el.evaluate((e) => e.scrollTop);
    },
    // A raw mouse click: it goes to whatever is on top at that point, as a user's would
    async click(selector) {
      const el = page.locator(selector).first();
      await el.waitFor({ state: 'visible' });
      await page.waitForTimeout(350); // opening animation
      const b = await el.boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(250);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    },
  };
}

module.exports = { sites, launch, openSite };
