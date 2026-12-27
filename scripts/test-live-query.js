/**
 * liveQuery() in content/main.js keeps a list of elements up to date from the browser's change
 * records. It must always equal a full document.querySelectorAll(), whatever the page does.
 * Real Chrome, random page changes. Repeat a failure with: SEED=<number> node scripts/test-live-query.js
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const source = fs.readFileSync(path.join(__dirname, '..', 'content/main.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`not found in main.js: ${from}`);
  return source.slice(start, end);
};
const code = `${cut('  const EDITOR_SELECTOR =', '\n')}\n${cut('  function liveQuery(', '  function isVisible(')}
  return { lists: [[findEditors, EDITOR_SELECTOR], [findClaudeFallbacks, CLAUDE_FALLBACK_SELECTOR]] };`;
const seed = Number(process.env.SEED || Date.now() % 1e6);

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setContent('<main><p>start</p></main><aside></aside>');
  const failure = await page.evaluate(async ({ code, seed }) => {
    const { lists } = new Function(code)();
    let s = seed + 1;
    const rnd = (n) => (s = (s * 48271) % 2147483647) % n;
    const main = document.querySelector('main');
    const aside = document.querySelector('aside');
    const boxes = () => document.querySelectorAll('.b');
    const pick = () => { const all = boxes(); return all[rnd(all.length || 1)]; };
    const host = () => [...boxes()].find((e) => e.shadowRoot);
    const inner = ['<textarea></textarea>', '<div contenteditable="true"><p>x</p></div>', '<p><span class="ProseMirror">y</span></p>', '<i>z</i>'];
    const add = () => { const d = document.createElement('div'); d.className = 'b'; d.innerHTML = inner[rnd(4)] + inner[rnd(4)]; (rnd(3) ? main : aside).append(d); return d; };
    const flip = (e, name, values) => { if (!e) return; const v = values[rnd(values.length)]; if (v === null) e.removeAttribute(name); else e.setAttribute(name, v); };
    const apart = (a, b) => a && b && a !== b && !a.contains(b) && !b.contains(a);
    const ops = {
      add, remove: () => pick()?.remove(), clear: () => { if (!rnd(4)) main.replaceChildren(); },
      editable: () => flip(pick(), 'contenteditable', ['true', 'false', '', 'plaintext-only', null]), role: () => flip(pick(), 'role', ['textbox', 'button', null]),
      id: () => flip(pick(), 'id', ['prompt-textarea', 'other', null]), label: () => flip(pick(), 'aria-label', ['Write here', 'Other', null]),
      hint: () => flip(pick(), 'data-placeholder', ['write', '', null]), css: () => pick()?.classList.toggle('ProseMirror'),
      nest: () => { const a = pick(), b = pick(); if (apart(a, b)) a.append(b); },
      swap: () => { const a = pick(), b = pick(); if (apart(a, b)) { const m = document.createComment(''); a.replaceWith(m); b.replaceWith(a); m.replaceWith(b); } },
      changedWhileAway: () => { const e = pick(); if (!e) return; e.remove(); flip(e.firstElementChild, 'contenteditable', ['true', 'false', null]); e.append(document.createElement('textarea')); main.prepend(e); },
      shadow: () => { const e = pick(); if (e && !e.shadowRoot) e.attachShadow({ mode: 'open' }).innerHTML = '<textarea></textarea>'; },
      intoShadow: () => { const h = host(), e = pick(); if (apart(h, e)) h.shadowRoot.append(e); },
      outOfShadow: () => { const e = host()?.shadowRoot.querySelector('.b'); if (e) main.append(e); },
      flood: () => { if (rnd(5)) return; const d = add(); for (let i = 0; i < 700; i++) d.append(document.createElement(i % 100 ? 'i' : 'textarea')); },
    };
    const names = Object.keys(ops);
    const trail = [];
    for (let i = 0; i < 4000; i++) {
      const name = names[rnd(names.length)];
      ops[name]();
      trail.push(name);
      if (rnd(4) === 0) await null; // sometimes the observer runs first, sometimes the lookup does
      if (rnd(3) === 0) continue; // and sometimes several changes add up
      for (const [list, selector] of lists) {
        const got = list();
        const want = [...document.querySelectorAll(selector)];
        if (got.length !== want.length || got.some((e, j) => e !== want[j])) return `step ${i}: ${got.length} elements, the page has ${want.length}, after ${trail.slice(-6).join(', ')}`;
      }
    }
    return null;
  }, { code, seed });
  await browser.close();
  console.log(failure ? `FAIL  live lists equal a full scan (SEED=${seed}) -> ${failure}` : 'PASS  live lists equal a full scan after 4000 random page changes');
  process.exit(failure ? 1 : 0);
})();
