/** Every state of the side panel at every size: nothing cut off, nothing sideways, every button within reach, readable. */
const assert = require('assert');
const { uuid } = require('./fake-cloud');
const { expired } = require('./boot-worker');
const { as } = require('./open-panel');
const { withChat, unanswered } = require('./open-chat');

const WIDTHS = [320, 380, 480]; const HEIGHTS = [480, 560, 720, 900];

/** Runs in the page, and returns what is wrong. `colours` also checks the contrast of every text. */
async function inspect(colours) {
  const bad = new Set(); const EDGE = 1.5;
  const label = (el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').join('.')} "${(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 40)}"`;
  const shown = (el) => !el.closest('[inert],[aria-hidden=true],.sr,.gone') && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const menu = document.querySelector('.menu [role=menuitemradio],.menu [role=menuitem]')?.closest('.menu');
  const open = menu && shown(menu) ? menu : document.body; // what lies under a menu cannot be pressed
  const all = [...open.querySelectorAll('*')].filter(shown);
  if (document.documentElement.scrollWidth > innerWidth) bad.add('the page scrolls sideways');
  const shortened = (s) => s.textOverflow === 'ellipsis' || (s.webkitLineClamp && s.webkitLineClamp !== 'none');

  for (const el of all) {
    const style = getComputedStyle(el);
    if (/auto|scroll/.test(style.overflowY) && el.scrollWidth > el.clientWidth + 1) bad.add(`scrolls sideways: ${label(el)}`);
    const text = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim());
    if (!text.length || el.closest('svg')) continue;
    const range = document.createRange(); range.setStartBefore(text[0]); range.setEndAfter(text.at(-1));
    const rects = [...range.getClientRects()].filter((r) => r.width && r.height);
    const right = Math.max(...rects.map((r) => r.right)); const left = Math.min(...rects.map((r) => r.left)); const top = Math.min(...rects.map((r) => r.top)); const bottom = Math.max(...rects.map((r) => r.bottom));
    let cut = false;
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up); const r = up.getBoundingClientRect();
      if (shortened(s)) { cut = right > r.right + EDGE || up.scrollWidth > up.clientWidth + 1; if (cut && up.closest('.cta,.ghost,.nav,h1.title,.hero')) bad.add(`shortened: ${label(up)}`); cut = true; break; }
      if (/auto|scroll/.test(s.overflowY)) { if (right > r.right + EDGE || left < r.left - EDGE) bad.add(`cut off: ${label(el)}`); break; }
      if (s.overflowX !== 'visible' && (right > r.right + EDGE || left < r.left - EDGE)) bad.add(`cut off at the side by ${label(up).slice(0, 40)}: ${label(el)}`);
      if (s.overflowY !== 'visible' && (bottom > r.bottom + 4 || top < r.top - 4)) bad.add(`cut off above or below by ${label(up).slice(0, 40)}: ${label(el)}`);
      if (s.position === 'fixed') break;
    }
    if (!cut && (right > innerWidth + EDGE || left < -EDGE)) bad.add(`beside the panel: ${label(el)}`);
    if (colours && !el.closest(':disabled,[aria-disabled=true]')) {
      const dot = (c) => { const m = c.match(/[\d.]+/g).map(Number); return c.startsWith('color(srgb') ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; };
      const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
      const light = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const chain = []; let image = false;
      for (let up = el; up; up = up.parentElement) { const s = getComputedStyle(up); chain.unshift(s); if (s.backgroundImage !== 'none' && dot(s.backgroundColor)[3] < 1) image = true; if (dot(s.backgroundColor)[3] === 1) break; }
      if (!image && style.webkitTextFillColor === style.color && style.backgroundClip !== 'text') {
        const pill = el.closest('.seg [aria-checked=true]') && getComputedStyle(el.closest('.seg'), '::before'); // a piece of its own, behind the chosen one
        const back = [...chain, ...(pill ? [pill] : [])].reduce((b, s) => over(dot(s.backgroundColor), b), [0, 0, 0, 1]);
        const fore = dot(style.color); for (let up = el; up; up = up.parentElement) fore[3] *= Number(getComputedStyle(up).opacity);
        const [a, b] = [light(over(fore, back)), light(back)].sort((x, y) => y - x); const ratio = (a + 0.05) / (b + 0.05);
        const big = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
        if (ratio < (big ? 3 : 4.5)) bad.add(`contrast ${ratio.toFixed(1)}: ${label(el)}`);
      }
    }
  }

  // In a row the small text is under the title
  for (const small of all.filter((el) => el.matches('.tx > b + small'))) if (small.getBoundingClientRect().top < small.previousElementSibling.getBoundingClientRect().bottom - EDGE) bad.add(`beside its title: ${label(small)}`);

  // Every button can be brought into view, and what a finger there would press is that button
  const pane = all.filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)); const at = pane.map((el) => el.scrollTop);
  for (const el of all.filter((b) => b.matches('button,[role=slider],[role=textbox],input,textarea'))) {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(el.contains(hit) || hit.contains(el) || hit.closest('label')?.contains(el) || hit.closest('.modes'))) bad.add(`out of reach: ${label(el)}, under ${hit ? label(hit) : 'nothing'}`);
    if (!el.matches('button') || el.matches('.link,.modeT')) continue;
    const need = el.closest('.row,.caps,.acts,.chips,.card,.tell,.sheetbar,.big,.seg,.head,.sheet,.nav,.toast,.stat,article') ? 32 : 44;
    // As high as a finger finds it: some have more room than they show. A day in the calendar is small by its nature
    const x = r.left + r.width / 2; const y = r.top + r.height / 2; const finds = (at) => el.contains(document.elementFromPoint(x, at));
    let up = 0; let down = 0; while (up < 30 && finds(y - up - 1)) up++; while (down < 30 && finds(y + down + 1)) down++;
    if (up + down + 1 < need - 1 && r.height < need - 0.5 && !el.closest('.cal')) bad.add(`${up + down + 1} px high: ${label(el)}`);
  }
  pane.forEach((el, i) => { el.scrollTop = at[i]; });
  return [...bad];
}

/** Text as long as people write it, so that short sample words cannot hide a fault */
const LONG = 'Write a newsletter about the new summer menu for our regular guests, with the opening hours and one offer';
const ACME = { id: uuid(100), name: 'Acme Hospitality and Catering Services Ltd' };
const account = () => ({
  projects: [ACME, { id: uuid(101), name: 'Beta' }],
  blocks: Array.from({ length: 8 }, (_, n) => ({ id: uuid(n + 1), title: n ? `Note number ${n} about how we talk to guests` : 'Brand voice', content: 'Warm, short sentences. Never say synergy. '.repeat(n === 1 ? 120 : 3), projectId: ACME.id })),
  library: Array.from({ length: 6 }, (_, n) => ({ id: uuid(20 + n), title: n ? `Monthly newsletter ${n}` : 'A saved prompt with quite a long title that goes on', text: `Write a newsletter for {{client}} about {{topic}}. ${LONG}` })),
  history: Array.from({ length: 12 }, (_, n) => ({ id: uuid(40 + n), text: `${LONG} ${n}. `.repeat(4), originalText: `${LONG} ${n}`, score: 91, scoreBefore: 42, site: 'chatgpt', strategy: 'enhance', createdAt: new Date(Date.now() - n * 864e5).toISOString() })),
  activity: Array.from({ length: 30 }, (_, n) => Date.now() - n * 2 * 864e5)
});
const RULES = ['No more than 10 words', 'Never say “version” or “visit”', 'Always mention “free visit” and “the opening hours of our summer terrace”', 'No emojis', 'Sound warm, as if you talk to a regular guest who comes in every week, and never like an advertisement', `Pneumono${'ultramicroscopic'.repeat(6)}`];
const NEW = { firstUse: { welcomed: false, upgraded: false } };

function inEveryState({ until, pressUpgrade, gate }) {
  const home = { account: account(), store: { projects: account().projects, currentProjectId: ACME.id } };
  const chat = (w) => w.openChat('ChatGPT', { text: LONG });
  const ruled = { ...home, account: { ...account(), blocks: [...account().blocks, { id: uuid(60), title: 'Rules', content: RULES.map((x) => `- ${x}`).join('\n'), projectId: ACME.id, kind: 'rules' }] }, chat: (w) => w.openChat('ChatGPT', { change: withChat('ChatGPT') }) };
  const more = (n, title, content) => ({ id: uuid(70 + n), title, content, projectId: ACME.id });
  const eight = Array.from({ length: 8 }, (_, i) => more(i, i ? `Menu ${i} for the summer, with all the dishes that our regular guests ask for` : `Summer${'menu'.repeat(12)}`, 'The new summer menu starts in June. Opening hours stay the same for all guests.'));
  const found = { ...home, chat, account: { ...account(), blocks: eight } };
  const switchOff = async (w) => { for (const b of eight.slice(2)) await w.worker.send('CONTEXT_SET_ACTIVE', { id: b.id, active: false }); };
  const parts = { ...home, chat, account: { ...account(), blocks: [more(20, 'A very long note about the summer menu and the garden', `${'Terrace '.repeat(300)}\n\n${'Garden '.repeat(300)}\n\nsummer menu ${'dish '.repeat(300)}`)] } };
  const toRules = async (p) => { await p.tab('Context'); await p.page.locator('#p-context').getByRole('button', { name: /^Rules/ }).click(); await p.page.getByRole('region', { name: 'Rules' }).waitFor(); };
  const known = (w) => until(() => { assert(w.store.entitlementSnapshot); assert.strictEqual(w.store.syncStatus?.state, 'synced'); });
  const visible = '.pane:not([inert])';
  /** name: [options, brings the panel there] */
  const states = {
    'Home, with a message and notes in use': [home, async (w, p) => { await p.button('Add 8 notes to your message').waitFor(); }],
    'Home, no message yet, a new user': [{ store: { firstUse: { welcomed: true, upgraded: false } }, chat: (w) => w.openChat('Claude') }, (w, p) => p.sees('Use an example')],
    'Home, no chat': [{ chat: null }, (w, p) => p.sees('Open a chat to start')],
    'Home, a chat to reload': [{ chat: (w) => w.addTab({ url: 'https://claude.ai/new' }) }, (w, p) => p.sees('Reload this page')],
    'Home, no credits': [{ balance: { user_1: 0 } }, (w, p) => p.sees('No credits left.')],
    'Home, signed out': [{ who: null }, (w, p) => p.sees('Needs a free account')],
    'Home, session ended': [{ store: { authExpired: true }, before: (worker) => worker.local.set({ authSession: { ...as('user_1'), token: expired({ sub: 'user_1' }) } }), ended: true }, (w, p) => p.sees('Your session ended.')],
    'Mode list': [{ tier: 'free', again: true }, async (w, p) => { await p.page.locator('.modeT').click(); await p.page.getByRole('menu').waitFor(); }],
    'A locked mode': [{ tier: 'free' }, async (w, p) => { await p.page.locator('.modeT').click(); await p.page.getByRole('menuitemradio', { name: /Max/ }).click(); await p.sees('Max needs Ultra'); }],
    Projects: [home, async (w, p) => { await p.page.locator(visible).getByRole('button', { name: /Change project/ }).click(); await p.button('New project').waitFor(); }],
    'New project': [home, async (w, p) => { await p.page.locator(visible).getByRole('button', { name: /Change project/ }).click(); await p.press('New project'); await p.button('Create project').waitFor(); }],
    Tone: [{}, async (w, p) => { await p.page.locator(visible).getByRole('button', { name: /^Tone/ }).click(); await p.page.getByRole('radio', { name: /Professional/ }).waitFor(); }],
    Credits: [{}, async (w, p) => { await p.page.locator('#p-home .credits').click(); await p.sees('What an upgrade costs'); }],
    Plans: [{}, async (w, p) => { await p.page.locator('#p-home .credits').click(); await p.press('See plans'); await p.page.getByRole('dialog', { name: 'Plans' }).waitFor(); }],
    'An upgrade on its way': [{ hold: true }, async (w, p) => { await pressUpgrade(p, LONG); await p.sees('Upgrading your message'); }],
    'A result': [home, async (w, p) => { await pressUpgrade(p, LONG); await p.button('Replace message').waitFor(); }],
    'What changed': [home, async (w, p) => { await pressUpgrade(p, LONG); await p.button('Replace message').waitFor(); await p.page.getByRole('radio', { name: 'Changes' }).click(); }],
    'A change of the message meanwhile': [{}, async (w, p) => { await pressUpgrade(p, LONG); await p.button('Replace message').waitFor(); await w.tabs[0].more(' more'); await p.press('Replace message'); await p.sees('Your message changed'); }],
    'An upgrade that failed': [{ refuse: { status: 413, body: { code: 'TOO_LONG', message: 'This prompt is too long for this mode on your plan.' } } }, async (w, p) => { await pressUpgrade(p, LONG); await p.sees("The upgrade didn't work"); }],
    History: [home, async (w, p) => { await p.tab('History'); await p.page.locator('#p-history .swipe').first().waitFor(); }],
    'History, filtered': [home, async (w, p) => { await p.tab('History'); await p.press('Sort and filter'); for (const choice of ['Last 30 days', 'Biggest improvement']) await p.page.getByRole('radio', { name: choice }).click(); await p.press('Done'); await p.button('Remove the filter Last 30 days').waitFor(); await p.page.getByRole('dialog').waitFor({ state: 'detached' }); }],
    'How History is sorted': [home, async (w, p) => { await p.tab('History'); await p.press('Sort and filter'); await p.page.getByRole('radio', { name: 'Last 7 days' }).click(); }],
    'How Library is sorted': [home, async (w, p) => { await p.tab('Library'); await p.press('Sort'); await p.button('Done').waitFor(); }],
    'How notes are filtered': [home, async (w, p) => { await p.tab('Context'); await p.press('Sort and filter'); await p.button('Done').waitFor(); }],
    'Delete an upgrade': [home, async (w, p) => { await p.tab('History'); await p.page.locator('#p-history .swipe button.row').first().press('Delete'); await p.button('Keep').waitFor(); }],
    'Delete a note, from its editor': [home, async (w, p) => { await p.tab('Context'); await p.press('Edit Brand voice'); await p.press('Delete note'); await p.button('Keep').waitFor(); }],
    'History, empty': [{}, async (w, p) => { await p.tab('History'); await p.sees('No upgrades yet'); }],
    'Clear history': [home, async (w, p) => { await p.tab('History'); await p.menu('History options', 'Clear history'); await p.button('Keep history').waitFor(); }],
    'An old upgrade': [home, async (w, p) => { await p.tab('History'); await p.page.locator('#p-history .swipe button.row').first().click(); await p.button('Insert in ChatGPT').waitFor(); }],
    Library: [home, async (w, p) => { await p.tab('Library'); await p.page.locator('#p-library .card').first().waitFor(); }],
    'New prompt': [home, async (w, p) => { await p.tab('Library'); await p.press('New prompt'); await p.button('Save prompt').waitFor(); }],
    'A prompt': [home, async (w, p) => { await p.tab('Library'); await p.page.locator('#p-library .card h3 button').first().click(); await p.button('Insert in ChatGPT').waitFor(); }],
    'Blanks to fill in': [home, async (w, p) => { await p.tab('Library'); await p.page.locator('#p-library .card').first().getByRole('button', { name: 'Insert' }).click(); await p.sees('Fill in the blanks'); }],
    Context: [home, async (w, p) => { await p.tab('Context'); await p.sees('too long for an upgrade'); }],
    'Context, empty, the account out of reach': [{ offline: true }, async (w, p) => { await p.tab('Context'); await p.sees("Couldn't reach your account."); }],
    'What the chat gets': [home, async (w, p) => { await p.tab('Context'); await p.press('See what gets added'); await p.button('Add to my message').waitFor(); }],
    'A note': [home, async (w, p) => { await p.tab('Context'); await p.press('Edit Brand voice'); await p.button('Delete note').waitFor(); }],
    'Copy a note': [{ ...home, again: true }, async (w, p) => { if (!await p.button('Copy to project').isVisible()) { await p.tab('Context'); await p.press('Edit Brand voice'); } await p.press('Copy to project'); await p.page.getByRole('menu').waitFor(); }],
    'Context, with rules': [ruled, async (w, p) => { await p.tab('Context'); await p.sees('6 rules. No more than 10 words'); }],
    'Rules, empty': [home, async (w, p) => { await toRules(p); await p.sees('No rules yet'); }],
    Rules: [ruled, async (w, p) => { await toRules(p); await p.button('Check the last reply').waitFor(); }],
    'A rule': [ruled, async (w, p) => { await toRules(p); await p.button(/^No emojis/).click(); await p.button('Delete rule').waitFor(); }],
    'A checked reply': [ruled, async (w, p) => { await toRules(p); await p.press('Check the last reply'); await p.sees('4 of 6 rules broken'); }],
    'No reply to check': [ruled, async (w, p) => { await w.tabs[0].ui.page.evaluate(unanswered); await toRules(p); await p.press('Check the last reply'); await p.sees('No reply found'); }],
    'Continue in another AI': [ruled, async (w, p) => { await p.tab('Context'); await p.menu('Project options', 'Continue in another AI'); await p.page.getByRole('switch', { name: 'Last reply in ChatGPT' }).waitFor(); }],
    'Continue without a chat': [{ ...home, chat: null }, async (w, p) => { await p.tab('Context'); await p.menu('Project options', 'Continue in another AI'); await p.sees('Open the chat first'); }],
    'Continue, the reply': [ruled, async (w, p) => { await p.tab('Context'); await p.menu('Project options', 'Continue in another AI'); await p.press('Edit last reply in ChatGPT'); await p.button('Use this text').waitFor(); }],
    'Save from a website': [home, async (w, p) => { w.worker.rightClick({ menuItemId: 'promptpro-save', selectionText: LONG, pageUrl: `https://www.example.com/${'a-very-long-address/'.repeat(12)}` }, { windowId: 1, title: 'Prices for the terrace and the garden, with everything that is included | Example' }); await p.page.getByRole('dialog', { name: 'Save to project' }).waitFor(); }],
    'Save from a website, too long': [home, async (w, p) => { w.worker.rightClick({ menuItemId: 'promptpro-save', selectionText: 'word '.repeat(5000), pageUrl: 'file:///C:/a.html' }, { windowId: 1, title: '' }); await p.sees('Only the first 20,000 characters'); }],
    'Find notes': [found, async (w, p) => { await switchOff(w); await p.tab('Context'); await p.press('Find notes for this message'); await p.page.getByRole('dialog', { name: 'Notes for this message' }).waitFor(); await p.page.getByRole('checkbox', { checked: false }).first().click(); }],
    'Find notes, none': [{ ...found, chat: (w) => w.openChat('ChatGPT', { text: 'Xylophone' }) }, async (w, p) => { await p.tab('Context'); await p.press('Find notes for this message'); await p.sees('shares a word with your message'); }],
    'What gets added, paragraphs': [parts, async (w, p) => { await p.tab('Context'); await p.press('See what gets added'); await p.sees('of 3 paragraphs'); }],
    'Delete a project': [home, async (w, p) => { await p.tab('Context'); await p.menu('Project options', 'Delete project'); await p.button('Keep project').waitFor(); }],
    'All notes used': [{ tier: 'free', account: { blocks: Array.from({ length: 15 }, (_, i) => ({ ...account().blocks[i % 5], id: uuid(700 + i), projectId: null })) } }, async (w, p) => { await p.tab('Context'); await until(async () => assert.strictEqual((await p.list('context')).length, 15)); await p.press('New note'); await p.sees('All 15 notes are used'); }],
    Profile: [home, async (w, p) => { await p.press('Profile and settings'); await p.button('Sign out').waitFor(); }],
    'Not everything is saved': [{ offline: true, store: { promptDb: { historyLimit: 50, history: [], contextBlocks: [], library: [{ id: 'lib_1', title: 'Mine', text: 'x' }] } } }, async (w, p) => { await p.press('Profile and settings'); await p.press('Sign out'); await p.sees('Not everything is saved'); }],
    Welcome: [{ who: null, store: NEW }, (w, p) => p.sees('Better prompts, in the chat you already use')],
    'Welcome, step 1': [{ store: NEW }, (w, p) => p.sees('Upgrade a rough prompt')],
    'Welcome, step 2': [{ store: NEW }, async (w, p) => { await p.press('Next'); await p.sees('What leaves your device'); }],
    'Waiting for the sign-in': [{ who: null, store: NEW }, async (w, p) => { await p.press('Sign in'); await p.sees('Finish signing in'); }],
    'The sign-in took too long': [{ who: null, store: NEW }, async (w, p) => { await p.press('Sign in'); await p.sees('Finish signing in'); await w.wait(601000); await p.sees('Sign-in took too long'); }]
  };
  return Object.fromEntries(Object.entries(states).map(([name, [{ chat: open = chat, hold, refuse, offline, ended, again, ...options }, go]]) => [`every size: ${name}`, [options, async (w) => {
    if (open) await open(w);
    if (hold) w.server.running = gate().wait;
    if (refuse) w.server.answer = () => refuse;
    if (offline) w.accounts.hook = () => { throw new Error('offline'); };
    const p = await w.openPanel();
    if (options.who !== null && !offline && !ended) await known(w);
    await go(w, p);
    const found = {};
    for (const width of WIDTHS) for (const height of HEIGHTS) {
      await p.page.setViewportSize({ width, height });
      if (again) { await p.page.waitForTimeout(100); await go(w, p); } // a menu closes when the size changes
      await p.page.evaluate(() => new Promise((r) => { const end = Date.now() + 900; (function look() { if (Date.now() > end || !document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity)) requestAnimationFrame(r); else setTimeout(look, 30); }()); }));
      for (const fault of await p.page.evaluate(inspect, width === 380 && height === 720)) (found[fault] ??= []).push(`${width}x${height}`);
      if (width === 320 && height === 480 || width === 480 && height === 900) await p.shot(`${name.replace(/\W+/g, '-')}-${width}`);
    }
    assert.deepStrictEqual(found, {});
  }]]));
}

module.exports = { inEveryState };
