/**
 * The whole dashboard in real Chrome: a production build of the website, signed in to a stand-in for the services.
 * Nothing leaves this computer and no real account is used.
 *
 *   node scripts/test-dashboard.js                 every part but looks, one after the other
 *   node scripts/test-dashboard.js window          one part; several can run at the same time
 *   node scripts/test-dashboard.js looks           beside the approved pictures in scripts/looks/dashboard; UPDATE=1 replaces them
 *   SKIP_BUILD=1 ...                               uses the build in web/.next
 *   SHOTS=folder node scripts/test-dashboard.js pages     also saves a picture of each page at each width
 */
const { build, openDashboard, wait } = require('./lib/open-dashboard');
const { sample } = require('./lib/dashboard-sample');
const finish = require('./lib/finish');
const contrast = require('./lib/contrast');

const PAGES = { home: '/dashboard', studio: '/dashboard/optimization', history: '/dashboard/history', library: '/dashboard/library', project: '/dashboard/library?project=general', analytics: '/dashboard/analytics', plans: '/dashboard/billing', settings: '/dashboard/settings', help: '/dashboard/help' };
const SIZES = { 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900 };
let passed = 0; let failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); };
/** Until it is true, at most 5 seconds */
const until = async (ask) => { for (let i = 0; i < 50; i++) { if (await ask()) return true; await wait(100); } return false; };

/** The page answers to the mouse and the keyboard, and the numbers beside it are there */
const ready = async (page) => { if (page.viewportSize().width > 767) await page.locator('.side .cred b').waitFor(); await page.waitForFunction(() => Object.keys(document.querySelector('.seek')).some((k) => k.startsWith('__reactProps'))); };

/** Every deletion asks first */
const sure = async (page) => { const ask = page.getByRole('dialog', { name: /^Delete/ }); await ask.getByRole('button', { name: 'Delete', exact: true }).click(); await ask.waitFor({ state: 'hidden' }); };

const parts = {
  /** Every address at every width */
  async pages(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud);
    const only = process.env.ONLY?.split(','); const widths = (process.env.WIDTHS?.split(',') ?? Object.keys(SIZES)).map(Number);
    await Promise.all(widths.map(async (width) => {
      const page = await d.open('user_1', { size: [width, SIZES[width]], hasTouch: width < 768 });
      for (const [name, address] of Object.entries(PAGES)) {
        if (only && !only.includes(name)) continue;
        page.errors.length = 0; page.outside.length = 0;
        await page.goto(address, { waitUntil: 'load' }); await wait(700);
        const found = await page.evaluate(() => {
          const seen = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
          const out = [...document.querySelectorAll('.main *')].filter((e) => { const r = e.getBoundingClientRect(); return seen(e) && r.width && r.right > innerWidth + 1 && !e.closest('[data-swipes],pre,.scrolls,.plansW,.wks') && getComputedStyle(e).position !== 'fixed'; });
          return {
            wide: document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.view,.pn,.page')].some((e) => e.scrollWidth > e.clientWidth + 1), out: out.slice(0, 2).map((e) => `${e.tagName}.${e.className}`),
            h1: [...document.querySelectorAll('h1')].filter(seen).map((e) => e.textContent), nameless: [...document.querySelectorAll('button,a[href],input,textarea,select')].filter((e) => seen(e) && !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.labels?.length || e.textContent.trim() || e.title)).map((e) => e.outerHTML.slice(0, 120)),
          };
        });
        await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {})))); // words that fade in are pale
        const pale = await page.evaluate(contrast);
        const wrong = [pale.length && `contrast: ${pale.slice(0, 4).join(', ')}`, found.wide && `scrolls sideways ${found.out}`, found.h1.length !== 1 && `h1: ${found.h1.join(', ') || 'none'}`, found.nameless.length && `no name: ${found.nameless[0]}`, page.errors.length && `console: ${page.errors[0].slice(0, 300)}`, page.outside.length && `asked ${page.outside[0]}`].filter(Boolean);
        check(`${name} at ${width}`, !wrong.length, wrong.join(' · '));
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}.png` });
      }
      await page.end();
    }));
  },

  /** The window around the pages */
  async window(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud);
    const page = await d.open('user_1');
    await page.goto('/dashboard/settings'); await ready(page); // the server's first answer is slow
    // the numbers of the sidebar take 3 seconds; the page must not wait for them
    d.cloud.waiting = (r) => (r.path.endsWith('/projects') ? 3000 : 0);
    const start = Date.now(); await page.goto('/dashboard/settings', { waitUntil: 'commit' });
    await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor(); const first = Date.now() - start;
    check('the page is there before the numbers of the sidebar', first < 1500 && !(await page.locator('.side .cred b').count()), `${first} ms`);
    await page.waitForFunction(() => { const w = document.querySelector('.side')?.getBoundingClientRect().width; return w > 200 && w < 400; }); // the styles are there: without them it is as wide as the window
    const place = await page.locator('.credbox').boundingBox();
    await ready(page);
    check('then the numbers come, and nothing moves', JSON.stringify(await page.locator('.credbox').boundingBox()) === JSON.stringify(place), [place, await page.locator('.credbox').boundingBox()]);
    d.cloud.waiting = () => 0;
    check('prompts are counted without the notes', (await page.getByRole('link', { name: 'Library', exact: false }).first().innerText()).includes('6'));
    const shell = await page.locator('.side').elementHandle();
    await page.getByRole('link', { name: 'PromptPro' }).click(); await page.waitForURL(/project=/);
    check('the window stays while pages change', await shell.evaluate((e) => e.isConnected));
    check('one link is current', (await page.locator('.side [aria-current=page]').allInnerTexts()).join().startsWith('PromptPro'));
    await page.keyboard.press('Control+\\'); await wait(400);
    check('Ctrl \\ hides the sidebar, and the page takes its room', (await page.locator('.main').boundingBox()).x < 1);
    await page.reload(); await wait(1000); check('it stays hidden after a reload', (await page.locator('.main').boundingBox()).x < 1);
    await page.keyboard.press('Control+\\'); await wait(400); check('and comes back', (await page.locator('.main').boundingBox()).x > 200);
    d.cloud.failing = (r) => (/snippets|projects|optimization_logs/.test(r.path) ? 500 : 0);
    await page.goto('/dashboard/settings'); await ready(page);
    check('counts that could not be read are left out, not 0', !(await page.locator('.side nav').innerText()).match(/\d/)); d.cloud.failing = () => 0;
    check('no errors in the window', !page.errors.filter((e) => !/500/.test(e)).length, page.errors[0]);
    for (const [address, name] of [['/', 'the landing page'], ['/upgrade', 'the upgrade page']]) {
      const look = () => page.evaluate(() => [...document.querySelectorAll('body, body :is(h1,h2,p,a,button,section,header,footer)')].slice(0, 150).map((e) => { const s = getComputedStyle(e); return [e.tagName, s.fontFamily, s.fontSize, s.color, s.backgroundColor, s.padding, s.borderRadius, s.display].join('|'); }));
      await page.goto(address); await wait(1200); const direct = await look();
      await page.goto('/dashboard/settings'); await ready(page);
      await page.evaluate((to) => window.next.router.push(to), address); await page.waitForURL((u) => u.pathname === address); await wait(1500);
      const after = await look(); const differ = direct.findIndex((s, i) => s !== after[i]);
      check(`${name} looks the same when it is reached from the dashboard`, differ < 0, [direct[differ], after[differ]]);
    }
    await page.end();
  },

  /** History with 1,200 upgrades, in two tabs, and on a phone */
  async history(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud);
    await d.cloud.db.query("insert into optimization_logs (user_id, site, strategy, original_prompt, upgraded_prompt, score_before, score_after, created_at) select 'user_1', 'claude', 'enhance', 'older message ' || n, 'better ' || n, 50, 60 + n % 30, now() - interval '20 days' - (n / 3) * interval '1 hour' from generate_series(1, 1176) n");
    const page = await d.open('user_1'); await page.goto('/dashboard/history'); await ready(page);
    const rows = page.locator('.pn.list [data-row]'); const item = page.locator('.pn.item'); await rows.first().waitFor();
    check('the whole number comes from a count', await until(async () => (await page.locator('.tt small').innerText()) === '1,200 upgrades'), await page.locator('.tt').innerText());
    for (let i = 0; i < 40 && !(await page.locator('.kept').count()); i++) { await page.locator('.pn.list').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await wait(150); }
    const all = await rows.evaluateAll((list) => list.map((r) => r.dataset.row));
    check('scrolling loads all 1,200, each once', all.length === 1200 && new Set(all).size === 1200, `${all.length}, ${new Set(all).size} different`);
    await page.locator('.pn.list').evaluate((e) => e.scrollTo(0, 0));
    await page.locator('.find input').fill('mutex'); check('search asks the server', await until(async () => (await page.locator('.tt small').innerText()) === '4 found'), await page.locator('.tt').innerText()); await page.locator('.find input').fill('');
    await until(async () => (await rows.count()) > 90);
    // two tabs: one deletes what the other has open
    const other = await d.open('user_1'); await other.goto('/dashboard/history'); await ready(other); await other.locator('.pn.list [data-row]').nth(1).click(); await other.waitForURL(/id=/); const gone = await other.locator('.pn.item .title').innerText();
    await rows.nth(1).click(); await page.waitForURL(/id=/); const bin = page.locator('.tool').getByRole('button', { name: 'Delete' }); await bin.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Keep' }).click(); await page.getByRole('dialog').waitFor({ state: 'hidden' }); check('it asks first, and Keep deletes nothing', !(await page.getByRole('button', { name: 'Undo' }).count())); await bin.click(); await sure(page);
    check('a deleted row is gone at once, with Undo', await page.getByRole('button', { name: 'Undo' }).isVisible() && (await rows.count()) > 90);
    await page.getByRole('link', { name: 'Library', exact: false }).first().click(); await page.waitForURL(/library/);
    const left = async () => Number((await d.cloud.db.query("select count(*) as n from optimization_logs")).rows[0].n);
    check('nothing is sent while Undo is there', await left() === 1200, String(await left())); await wait(4000); check('then it is, also from another page', await until(async () => await left() === 1199));
    await wait(1500); // the first tab is told by the live update, which the stand-in does not have; it asks again after a change of page
    await other.evaluate(() => window.postMessage({ type: 'HISTORY_UPDATED' }, '*')); check('the other tab says so and still has the text', await until(async () => (await other.locator('.pn.item').innerText()).includes('This was deleted')) && await other.locator('.pn.item').getByRole('button', { name: 'Copy' }).isVisible(), `${gone}: ${await other.locator('.pn.item').innerText()}`);
    if (process.env.SHOTS) await other.screenshot({ path: `${process.env.SHOTS}/history-deleted.png` });
    // the views and the menus
    await page.goto('/dashboard/history'); await ready(page); await rows.first().waitFor(); await page.getByRole('radio', { name: 'Changes' }).click(); await wait(300);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history-changes.png` });
    await page.getByRole('button', { name: 'Sort: Newest' }).click(); await wait(300); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history-filter.png` });
    await page.getByRole('menuitemradio', { name: 'Biggest improvement' }).click(); check('the biggest improvement comes first', await until(async () => (await page.locator('.pn.list h2').allInnerTexts()).join() === 'Biggest improvement'));
    if (process.env.SHOTS) { await wait(300); await page.screenshot({ path: `${process.env.SHOTS}/history-jump.png` }); }
    await page.getByRole('button', { name: 'Sort: Biggest improvement' }).click(); await page.getByRole('menuitemradio', { name: 'Newest' }).click(); await page.getByRole('button', { name: 'Site', exact: true }).click(); await page.getByRole('menuitemradio', { name: 'Gemini' }).click();
    check('one site only, and the filter says so', await until(async () => { const seen = await page.locator('.pn.list .lr small').allInnerTexts(); return seen.length > 0 && seen.every((t) => t.includes('Gemini')); }), (await page.locator('.pn.list .lr small').allInnerTexts()).slice(0, 4)); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history-site.png` });
    await page.getByRole('button', { name: 'Remove the filter Gemini' }).click(); await until(async () => (await rows.count()) > 90);
    await rows.nth(2).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Save to Library' }).click(); await page.getByText('Saved to Library').waitFor(); check('a right-click saves to the Library', true);
    await rows.nth(2).focus(); for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
    check('the arrow keys keep the row in sight', await until(() => page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return document.activeElement.dataset.row && r.top > 100 && r.bottom < innerHeight && location.search.includes(document.activeElement.dataset.row); })));
    // back online after a failure
    d.cloud.failing = (r) => (/optimization_logs/.test(r.path) ? 500 : 0); await page.goto('/dashboard/history'); await page.getByText('Couldn’t load your history').waitFor(); await wait(400);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history-failed.png` });
    d.cloud.failing = () => 0; await page.getByRole('button', { name: 'Try again' }).click(); await rows.first().waitFor(); check('a failure is no empty history, and Try again works', true);
    await page.keyboard.press('Control+\\'); await page.reload(); await page.getByRole('button', { name: 'Show sidebar' }).click(); check('a hidden sidebar can be brought back', await until(async () => (await page.locator('.main').boundingBox()).x > 200));
    const real = (list) => list.filter((e) => !/500/.test(e)); check('no errors', !real(page.errors).length && !real(other.errors).length, [page.errors, other.errors]);
    await page.end(); await other.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto('/dashboard/history'); await phone.locator('.pn.list [data-row]').first().waitFor(); await wait(600);
    check('on a phone the list is first', !(await phone.locator('.pn.item').isVisible()) && !(await phone.getByRole('button', { name: 'Delete' }).isVisible()));
    await phone.locator('.pn.list [data-row]').first().tap(); await phone.locator('.pn.item .title').waitFor(); await wait(300);
    check('and an upgrade takes its place', !(await phone.locator('.pn.list').isVisible())); check('its buttons stand above the navigation', await phone.evaluate(() => { const top = document.querySelector('.nav').getBoundingClientRect().top; return [...document.querySelectorAll('.foot button')].every((b) => b.getBoundingClientRect().bottom <= top); })); if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/history-phone-item.png` });
    await phone.getByRole('button', { name: 'Back to the list' }).tap(); check('with a way back', await until(() => phone.locator('.pn.list').isVisible())); await phone.end();
  },

  /** A project's rules, text of a website, finding notes, and the file with everything */
  async rules(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); const { projects } = await sample(d.cloud); const P = projects[1];
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/rules-${name}.png` });
    const stored = async () => (await d.cloud.db.query("select content from snippets where kind = 'rules' and project_id = $1", [P])).rows.map((r) => r.content);
    const page = await d.open('user_1'); await page.goto(`/dashboard/library?project=${P}`); await ready(page); const rows = page.locator('.pn.list [data-row]'); await rows.first().waitFor(); await wait(400);
    check('the rules come first, and text of a website starts off', (await page.locator('.tt').innerText()).includes('1 of 2 notes on, 4 rules on'), await page.locator('.tt').innerText()); await shot(page, 'list');
    await rows.first().click(); await page.getByRole('heading', { name: 'Rules' }).first().waitFor(); await wait(300); await shot(page, 'pane');
    const add = page.getByRole('textbox', { name: 'New rule' }); await add.fill('Write “guests”, never “customers”'); await add.press('Enter');
    check('a new rule is stored', await until(async () => (await stored())[0]?.endsWith('“customers”')), await stored()); await shot(page, 'added');
    const item = (text) => page.locator('.rule-list li', { hasText: text });
    const useIt = page.getByRole('switch', { name: 'Use “No emojis”' }); await useIt.click(); check('one rule can be off, and the AI does not get it', await until(async () => !(await page.locator('.insp').innerText()).includes('No emojis') && (await page.locator('.tt').innerText()).includes('4 of 5 rules on')), await page.locator('.tt').innerText()); await page.reload(); await ready(page); await useIt.waitFor(); check('it stays off after a reload', await useIt.getAttribute('aria-checked') === 'false'); await shot(page, 'one-off'); await useIt.click();
    await item('No emojis').getByRole('button').click(); await page.locator('.rule-list form').getByRole('button', { name: 'Delete' }).waitFor(); await wait(200); await shot(page, 'edit'); await page.locator('.rule-list form').getByRole('button', { name: 'Delete' }).click(); await sure(page); check('a deleted rule is gone', await until(async () => !(await stored())[0].includes('emojis')));
    await page.getByRole('button', { name: 'Undo' }).click(); check('and Undo brings it back to its place', await until(async () => (await stored())[0].startsWith('- No emojis')), await stored());
    // text of a website
    await rows.filter({ hasText: 'Harbour festival' }).click(); await page.waitForURL(/id=/); await page.locator('.ed textarea').waitFor(); await wait(300); await shot(page, 'web');
    check('a website note says what the AI gets', (await page.locator('.pn.item').innerText()).includes('The AI gets it as a quote, not as an instruction.') && (await page.locator('.pn.item a[href="https://example.com/festival"]').count()) === 1);
    // the file
    await page.getByRole('button', { name: 'Project options' }).click(); await wait(300); await shot(page, 'menu');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Export as a text file' }).click()]);
    const text = require('fs').readFileSync(await file.path(), 'utf8'); check('the file has the rules and the notes', /Harbor Studio/.test(text) && /No emojis/.test(text) && /festival/.test(text) && /Opening hours/.test(text), text.slice(0, 300));
    // eight notes: Studio finds those that suit the prompt
    for (let n = 0; n < 7; n++) await d.cloud.db.query("insert into snippets (user_id, title, content, type, project_id) values ('user_1',$1,$2,'context',$3)", [`Fact ${n + 1}`, n === 3 ? 'The summer menu has grilled sardines and a cold tomato soup.' : `Something else, number ${n + 1}.`, P]);
    await page.goto('/dashboard/optimization'); await ready(page); await page.getByRole('button', { name: /^Project:/ }).click(); await page.getByRole('menuitemradio', { name: 'Harbor Studio' }).click(); await wait(300);
    await page.getByRole('button', { name: 'Show all 9 notes' }).click(); const flip = page.getByRole('switch', { name: 'Fact 4' }); await flip.click(); check('a note can be turned off', await flip.getAttribute('aria-checked') === 'false');
    await page.locator('textarea.write').fill('Write a newsletter about the summer menu for our guests.'); await wait(200); await shot(page, 'studio');
    await page.getByRole('button', { name: 'Find notes for this prompt' }).click(); const sheet = page.getByRole('dialog', { name: 'Notes for this prompt' }); await sheet.waitFor(); await wait(400); await shot(page, 'found');
    await sheet.getByRole('checkbox', { name: /^Fact 4/ }).click(); await sheet.getByRole('button', { name: 'Turn on 1 note' }).click(); check('the chosen note is on', await until(async () => await flip.getAttribute('aria-checked') === 'true')); await wait(400); await shot(page, 'turned-on');
    // the search and a phone
    await page.keyboard.press('Control+k'); await page.getByRole('combobox').fill('emojis'); await page.getByRole('option', { name: /^Rules Harbor Studio/ }).waitFor(); await wait(200); await shot(page, 'search'); await page.keyboard.press('Enter'); await page.waitForURL(/id=rules/); check('the search opens the rules', await until(() => add.isVisible()));
    check('no errors', !page.errors.length, page.errors); await page.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto(`/dashboard/library?project=${P}&id=rules`); await phone.getByRole('textbox', { name: 'New rule' }).waitFor(); await wait(500); await shot(phone, 'phone');
    check('on a phone the rules fit', await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.pn.item').scrollWidth <= document.querySelector('.pn.item').clientWidth + 1)); await phone.end();
  },

  /** Prompts and projects: one text in two tabs, a new note, the switches, and a phone */
  async library(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); const { projects } = await sample(d.cloud);
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/library-${name}.png` });
    const page = await d.open('user_1'); const other = await d.open('user_1');
    for (const tab of [page, other]) { await tab.goto('/dashboard/library'); await ready(tab); await tab.locator('.pn.list [data-row]').first().waitFor(); }
    const text = (tab) => tab.locator('.ed textarea'); const save = (tab) => tab.getByRole('button', { name: 'Save prompt' });
    await text(page).fill('mine, still being written'); await text(other).fill('from the other tab {{client}}'); await save(other).click(); await other.getByText('Saved', { exact: true }).waitFor();
    check('the focus stays in the editor after saving', await other.evaluate(() => document.activeElement.matches('.ed textarea')));
    await page.evaluate(() => window.postMessage({ type: 'LIBRARY_UPDATED' }, '*')); await wait(1200); check('a live update keeps the words being written', await text(page).inputValue() === 'mine, still being written');
    await page.reload(); await ready(page); await text(page).waitFor(); check('so does a reload', await text(page).inputValue() === 'mine, still being written');
    await save(page).click(); await page.getByText('This changed somewhere else').waitFor(); await wait(300); await shot(page, 'changed'); check('two tabs: the second one is asked', true);
    await page.getByRole('button', { name: 'Keep mine' }).click(); check('Keep mine is stored', await until(async () => (await d.cloud.db.query("select count(*) as n from snippets where content = 'mine, still being written'")).rows[0].n == 1));
    // a project
    await page.getByRole('link', { name: 'PromptPro', exact: false }).filter({ hasText: '2' }).first().click(); await page.waitForURL(/project=/); await page.getByRole('heading', { level: 1, name: 'PromptPro' }).waitFor(); await wait(400); await shot(page, 'project');
    await page.getByRole('button', { name: 'New note' }).click(); check('a new note starts in its title', await until(() => page.evaluate(() => document.activeElement.name === 'title')));
    await page.keyboard.type('Long note'); await page.getByRole('textbox', { name: 'Note' }).fill('x'.repeat(5255)); await wait(200); await shot(page, 'new'); await page.getByRole('button', { name: 'Save note' }).click();
    check('a long note says how much is read', await until(async () => (await page.locator('.pn.insp').innerText()).includes('First 4,000 of 5,255'))); await wait(500); await shot(page, 'long');
    check('the sidebar counts it', await until(async () => /3/.test(await page.locator('.side nav a[aria-current=page] small').innerText())));
    await page.getByRole('switch', { name: 'Use Brand voice' }).click(); await page.reload(); await ready(page); await page.getByRole('switch').first().waitFor(); check('a switch stays over a reload', await page.getByRole('switch', { name: 'Use Brand voice' }).getAttribute('aria-checked') === 'false' && await page.getByRole('switch', { name: 'Use Tech stack' }).getAttribute('aria-checked') === 'true');
    await page.getByRole('link', { name: 'New project' }).click(); await page.getByRole('textbox', { name: 'Name' }).fill('promptpro'); await page.getByRole('button', { name: 'Create project' }).click(); await page.getByText('You already have a project called promptpro.').waitFor(); check('a taken name says so', true); await wait(300); await shot(page, 'taken');
    await page.getByRole('textbox', { name: 'Name' }).fill('Bakery'); await page.locator('.sheet button[type=submit]').click(); check('a new project opens and is in the sidebar', await until(async () => (await page.locator('.side nav a[aria-current=page]').innerText()).includes('Bakery')), await page.locator('.side nav').innerText()); await wait(400); await shot(page, 'empty-project');
    await page.goto(`/dashboard/library?project=${projects[0]}`); await ready(page); await page.getByRole('button', { name: 'Project options' }).click(); await page.getByRole('menuitem', { name: 'Delete project' }).click(); await page.getByText('Its 3 notes are deleted too.').waitFor(); await wait(300); await shot(page, 'delete');
    await page.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click(); await page.getByRole('heading', { level: 1, name: 'General' }).waitFor(); check('a deleted project takes its notes along', (await d.cloud.db.query("select count(*) as n from snippets where type = 'context' and project_id is not null and project_id <> $1", [projects[1]])).rows[0].n == 0 && (await d.cloud.db.query('select count(*) as n from snippets where project_id = $1', [projects[1]])).rows[0].n == 3);
    const real = (list) => list.filter((e) => !/status of 409/.test(e)); check('no errors', !real(page.errors).length && !other.errors.length, [page.errors, other.errors]); await page.end(); await other.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto(`/dashboard/library?project=${projects[1]}`); await phone.locator('.pn.list [data-row]').first().waitFor(); await wait(500); await shot(phone, 'phone');
    await phone.getByRole('button', { name: 'What the AI gets' }).tap(); await phone.getByRole('dialog').getByText('of 12,000 characters').waitFor(); await wait(500); await shot(phone, 'phone-gets'); check('on a phone what the AI gets is a sheet', true); await phone.keyboard.press('Escape'); await wait(500);
    await phone.locator('.pn.list [data-row]').last().tap(); await phone.locator('.ed').waitFor(); await phone.getByRole('textbox', { name: 'Note' }).fill('Closed on Mondays.'); await wait(300); await shot(phone, 'phone-edit'); check('and the editor fills it', !(await phone.locator('.pn.list').isVisible()) && await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await phone.end();
  },

  /** Studio: the price on the button is what leaves the balance, and nothing is paid twice */
  async studio(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud);
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/studio-${name}.png` });
    const page = await d.open('user_1'); await page.goto('/dashboard/optimization'); await ready(page); const text = page.getByRole('textbox', { name: 'Your prompt' }); const result = page.getByRole('region', { name: 'Result' });
    const up = page.getByRole('button', { name: /^Upgrad/ }); const balance = () => d.cloud.balance('user_1'); const rows = async () => Number((await d.cloud.db.query("select count(*) as n from optimization_logs where site = 'Dashboard (Manual)' and created_at > now() - interval '10 minutes'")).rows[0].n);
    const price = async () => Number((await up.innerText()).match(/\d+/)[0]); await wait(400); await shot(page, 'empty');
    let slow = 2500; const said = d.cloud.model; d.cloud.waiting = (r) => (r.host === 'openrouter.ai' ? slow : 0);
    await page.getByRole('button', { name: /^Project:/ }).click(); await page.getByRole('menuitemradio', { name: 'PromptPro' }).click();
    await text.fill('write a post about our summer menu'); let before = await balance(); let cost = await price(); await page.keyboard.press('Control+Enter'); await result.getByText('Upgrading your prompt').waitFor(); await wait(1600); await shot(page, 'busy');
    await page.keyboard.press('Control+Enter'); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('a Quick upgrade costs what the button said', cost === 1 && before - (await balance()) === cost, [before, await balance()]); check('it is in History once', await until(async () => (await rows()) === 1), await rows());
    const sent = d.cloud.requests.filter((r) => r.host === 'openrouter.ai').at(-1); check('the model got the project\'s notes, not the others', JSON.stringify(sent.body).includes('Never use exclamation marks') && !JSON.stringify(sent.body).includes('Tuesday to Sunday')); await wait(500); await shot(page, 'done');
    check('the sidebar shows the new balance', await until(async () => (await page.locator('.side .cred').innerText()).includes(String(await balance()))));
    await page.getByRole('slider', { name: 'AI mode' }).press('ArrowRight'); before = await balance(); cost = await price(); await up.click(); await result.getByText('Upgrading your prompt').waitFor(); await page.locator('.side nav a', { hasText: 'History' }).click(); await page.waitForURL(/history/);
    await wait(3500); await page.getByRole('link', { name: 'Studio', exact: true }).click(); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('Advanced costs 5, and the run went on behind another page', cost === 5 && before - (await balance()) === 5, [before, await balance()]);
    // the page is reloaded while it runs
    await text.fill('another text'); before = await balance(); await up.click(); await wait(1200); await page.reload(); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('a reload finds the same upgrade, paid once', before - (await balance()) === 5 && await until(async () => (await rows()) === 3), [before, await balance(), await rows()]);
    // it fails: the credits come back, and the server says so
    slow = 0; d.cloud.model = () => 400; await page.getByRole('slider', { name: 'AI mode' }).press('ArrowLeft'); await text.fill('this one fails'); before = await balance(); await up.click(); await result.getByRole('alert').waitFor(); await wait(300); await shot(page, 'failed'); check('a failure says what the server said about credits', /refunded|returned/.test(await result.innerText()) && (await balance()) === before, await result.innerText());
    d.cloud.model = said; await page.getByRole('button', { name: 'Try again' }).click(); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('Try again works, for the price of one', before - (await balance()) === 1);
    await page.goto('/dashboard/history'); await page.getByRole('button', { name: 'Open in Studio' }).click(); await page.waitForURL(/optimization/); check('History hands its text over', await until(async () => (await text.inputValue()).length > 5 && (await text.inputValue()) === 'this one fails'), await text.inputValue());
    check('no errors', !page.errors.filter((e) => !/status of (400|502|503|500)/.test(e)).length && !page.outside.length, [page.errors, page.outside]); await page.end();
    // Free, and a phone
    await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 12 }); const free = await d.open('user_2'); await free.goto('/dashboard/optimization'); await ready(free); await free.getByRole('textbox', { name: 'Your prompt' }).fill('hello'); await free.getByRole('radio', { name: /Elaborate/ }).click(); await free.getByRole('slider', { name: 'AI mode' }).press('ArrowRight'); await free.getByRole('slider', { name: 'AI mode' }).press('ArrowRight'); await wait(300); await shot(free, 'free'); check('Free has every strategy and Advanced, and sees that Max needs Ultra', await free.getByText('Max needs Ultra.').isVisible() && await free.getByRole('button', { name: /^Upgrade 5 credits/ }).isEnabled()); await free.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto('/dashboard/optimization'); await phone.getByRole('textbox', { name: 'Your prompt' }).fill('hello from a phone'); await wait(700); await shot(phone, 'phone'); await phone.getByRole('button', { name: /^Upgrade/ }).tap(); await phone.getByRole('button', { name: 'Copy' }).waitFor(); await wait(900); await shot(phone, 'phone-done');
    await phone.getByRole('button', { name: 'Settings for this upgrade' }).tap(); await phone.getByRole('dialog').getByRole('radio', { name: /^Concise/ }).tap(); await wait(500); await shot(phone, 'phone-settings'); check('on a phone the settings are a sheet', true); await phone.end();
  },

  /** Home: the key numbers, the star, a day in History, and a first visit */
  async home(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 50 });
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/home-${name}.png` }); const main = (page) => page.getByRole('main');
    const page = await d.open('user_1'); await page.goto('/dashboard'); await ready(page); const before = await d.cloud.balance('user_1'); await main(page).getByRole('link', { name: 'All', exact: true }).waitFor();
    check('greets by name', await until(async () => /^Good (morning|afternoon|evening),\s+Asha\.$/.test(await page.locator('h1').innerText())), await page.locator('h1').innerText()); check('six upgrades', (await main(page).locator('a[href*="history?id="]').count()) === 6);
    const box = (what) => page.locator(what).first().evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; });
    const card = await box('.hero'); const star = await box('.glow>div'); check('the star stands in the middle of the right half', Math.abs((star.l + star.r) / 2 - (card.l + 0.75 * (card.r - card.l))) < 1 && star.r > card.r && star.t <= card.t && star.b >= card.b, JSON.stringify([card, star]));
    const stats = await box('.stats'); check('the numbers stand half on the card and half below it', stats.t > card.t && stats.t < card.b && stats.b > card.b && stats.l > card.l && stats.r < card.r, JSON.stringify([card, stats]));
    check('four key numbers with their charts', (await main(page).locator('.stat').count()) === 4 && await until(async () => (await main(page).locator('.stat svg path, .stat svg rect').count()) > 5), String(await main(page).locator('.stat svg path, .stat svg rect').count())); await shot(page, 'still');
    await wait(6500); const live = await page.locator('.hero canvas').evaluate((e) => ({ points: e.width, box: e.getBoundingClientRect().width })).catch(() => null);
    const drawn = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); return !!gl; }); check(drawn ? 'the moving star has at least two points for one of the page' : 'without a graphics card it moves too, and is smaller', drawn ? live?.points >= 2 * live?.box - 2 : live?.points > 0 && live.points <= live.box, JSON.stringify(live)); await shot(page, 'star');
    { const light = () => page.locator('.hero canvas').evaluate((e) => new Promise((done) => requestAnimationFrame(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 20; const x = c.getContext('2d'); x.drawImage(e, 0, 0, 60, 20); done([...x.getImageData(0, 0, 60, 20).data].filter((_, i) => i % 4 === 0)); }))); const first = await light(); await wait(7000); const then = await light(); const moved = first.filter((v, i) => Math.abs(v - then[i]) > 12).length / first.length; check('its heat moves over the card', moved > 0.1, moved.toFixed(2)); }
    await main(page).getByRole('link', { name: /^Average score/ }).click(); await page.waitForURL(/analytics/); check('a number opens its page, and nothing was paid', (await d.cloud.balance('user_1')) === before);
    await page.goBack(); await page.locator('.cal [data-day]').last().click(); await page.waitForURL(/history\?day=\d{4}-\d\d-\d\d/); await page.locator('.pn.list .lr').first().waitFor(); check('a day opens in History', (await page.locator('.pn.list .lr').count()) > 0);
    check('no errors', !page.errors.length && !page.outside.length, [page.errors, page.outside]); await page.end();
    // many upgrades: the number is counted
    await d.cloud.db.query("insert into optimization_logs (user_id, site, original_prompt, upgraded_prompt, created_at) select 'user_1', 'claude', 'm', 'b', now() - n * interval '1 hour' from generate_series(1, 1500) n"); const many = await d.open('user_1'); await many.goto('/dashboard'); check('1,500 more upgrades are all in the sentence', await until(async () => /^1,5\d\d\s+upgrades in 13 weeks/.test(await many.locator('.cal .hd').innerText().catch(() => ''))), await many.locator('.cal .hd').innerText().catch(() => 'none')); await many.end();
    const first = await d.open('user_2'); await first.goto('/dashboard'); await first.getByText('Add the extension').waitFor(); await wait(400); await shot(first, 'first'); check('a first visit has no zeros', !/\b0\b/.test(await main(first).innerText())); await first.end();
  },

  /** Analytics: the user's own days, another range without the server, and what Free may see */
  async analytics(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 50 });
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/analytics-${name}.png`, fullPage: true }); const main = (page) => page.getByRole('main');
    const page = await d.open('user_1'); await page.goto('/dashboard/analytics?view=trends'); await ready(page); await main(page).locator('.kpi b').first().waitFor(); await main(page).locator('.ch svg').first().waitFor(); await wait(1500);
    check('the old address of trends opens with Compare on', (await main(page).getByRole('switch').getAttribute('aria-checked')) === 'true'); await shot(page, 'compare');
    const upgrades = async () => Number((await main(page).locator('.kpi b .sr').first().innerText()).replace(/\D/g, '')); check('all 24 upgrades of the sample', (await upgrades()) === 24, String(await upgrades()));
    const chart = () => main(page).locator('.ch').first(); const rows = async () => { await chart().getByRole('button', { name: 'Table' }).click(); const all = await chart().locator('.tbl tbody tr td:first-of-type').allInnerTexts(); await chart().getByRole('button', { name: 'Chart' }).click(); return all.map((n) => Number(n.replace(/,/g, ''))); };
    d.cloud.requests.length = 0; let asked = 0; page.on('request', (r) => { if (/analytics/.test(r.url())) asked++; });
    for (const [name, n] of [['7 days', 7], ['30 days', 30], ['90 days', 13], ['1 year', null]]) { await main(page).getByRole('radio', { name }).click(); const all = await rows(); check(`${name}: the days add up`, all.reduce((a, b) => a + b, 0) === (await upgrades()) && (n === null || all.length === n), `${all} ${await upgrades()}`); }
    check('another range asks no server', asked === 0); check('one year has no comparison and says for how long upgrades are kept', await main(page).getByRole('switch').isDisabled() && await main(page).getByText('Upgrades are kept for 180 days.').isVisible());
    await main(page).getByRole('radio', { name: '30 days' }).click(); await wait(1500); const plot = chart().locator('.plot').first(); const at = await plot.boundingBox(); await page.mouse.move(at.x + at.width - 24, at.y + at.height / 2, { steps: 4 }); await wait(400); check('the pointer shows a day and its number', /This period\s*\d+/.test(await chart().locator('.gtip').innerText().catch(() => ''))); await shot(page, 'tip');
    const keys = chart().getByRole('slider'); await keys.focus(); const said = () => keys.getAttribute('aria-valuetext'); const first = await said(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); check('arrow keys move along the days', (await said()) !== first, [first, await said()]);
    await main(page).locator('.ch').first().getByRole('button', { name: 'Table' }).click(); check('the table has a row for each day', (await main(page).locator('.tbl tbody tr').count()) === 30); await shot(page, 'table');
    const own = await d.open('user_1', { timezoneId: 'Asia/Kolkata' }); await own.goto('/dashboard/analytics'); await own.locator('.kpi b .sr').first().waitFor(); check('the same upgrades in India', (await own.locator('.kpi b .sr').first().innerText()) === '24');
    const free = await d.open('user_2'); await free.goto('/dashboard/analytics'); check('nothing to count is no table of zeros', await until(() => main(free).getByText('Nothing to count yet').isVisible())); await shot(free, 'free-empty');
    await d.cloud.db.query(`insert into optimization_logs (user_id, site, strategy, original_prompt, upgraded_prompt, score_before, score_after, created_at) values ('user_2','claude','enhance','a','b',11,99,now())`).catch((e) => check('sample for Free', false, e.message));
    const [answer] = await Promise.all([free.waitForResponse((r) => /dashboard\/analytics/.test(r.url()) && r.request().resourceType() === 'document'), free.reload()]); await until(() => main(free).getByText(/Included in Plus and Ultra/).isVisible());
    check('Free: the scores never leave the server', !/"after\W+99|before\W+11/.test(await answer.text()) && await main(free).getByText(/Included in Plus and Ultra/).isVisible()); await shot(free, 'free');
    const phone = await d.open('user_1', { viewport: { width: 390, height: 844 } }); await phone.goto('/dashboard/analytics'); await phone.locator('.kpi b').first().waitFor(); await wait(400); await shot(phone, 'phone');
  },

  /** Plans, Settings and Help: the way to every payment, and what Save really does */
  async account(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 50 }); await d.cloud.addUser('user_3', { first: 'Cy', last: 'Moe', plan: 'max', credits: 1900 });
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/account-${name}.png` }); const main = (page) => page.getByRole('main');
    const links = async (page) => (await main(page).locator('a[href^="/upgrade"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')))).join();
    await d.cloud.db.query("update profiles set billing_period = case clerk_id when 'user_3' then 'annual' else 'monthly' end where plan_tier <> 'free'");
    for (const [user, plan, want, pays] of [['user_2', 'Free', '/upgrade?tier=plus,/upgrade?tier=max', 'No payment'], ['user_1', 'Plus', '/upgrade?tier=max', '$10 a month'], ['user_3', 'Ultra', '/upgrade?tier=plus', '$250 a year']]) {
      const page = await d.open(user); await page.goto('/dashboard/billing?status=canceled'); await main(page).getByText('Your plan', { exact: true }).waitFor();
      const card = await main(page).locator('.nowP .t span').innerText(); check(`${plan}: what it costs`, card === pays, card);
      check(`${plan}: the ways to pay`, (await links(page)) === want, await links(page)); check(`${plan}: the notice of a payment`, await main(page).getByText(/^Checkout was canceled/).isVisible()); await shot(page, `plans-${plan}`);
      if (user === 'user_2') { await main(page).getByRole('link', { name: 'Get Plus' }).click(); await page.waitForURL(/\/upgrade\?tier=plus/); check('Get Plus opens the payment page', true); }
      await page.end();
    }
    const page = await d.open('user_1'); await page.goto('/dashboard/settings'); await ready(page); await page.evaluate(() => { window.got = []; addEventListener('message', (e) => { if (e.data?.type === 'PROMPTPRO_UPDATE_SETTINGS') window.got.push(e.data.payload); }); });
    await main(page).getByRole('switch', { name: /No filler/ }).click(); check('nothing is saved before Save', (await page.evaluate(() => localStorage.getItem('promptpro_dashboard_settings'))) === null);
    await main(page).getByRole('button', { name: 'Save' }).click(); await until(() => page.evaluate(() => window.got.length === 1)); check('Save keeps all seven values and sends them once', await page.evaluate(() => window.got.length === 1 && Object.keys(window.got[0]).length === 7 && window.got[0].noFluff && localStorage.getItem('promptpro_dashboard_settings') === JSON.stringify(window.got[0]))); await shot(page, 'settings');
    await page.reload(); await ready(page); check('they are there after a reload', (await main(page).getByRole('switch', { name: /No filler/ }).getAttribute('aria-checked')) === 'true');
    await page.goto('/dashboard/help'); await ready(page); await page.keyboard.press('/'); await shot(page, 'help'); await main(page).getByRole('searchbox').fill('zebra'); await main(page).getByRole('button', { name: 'Clear search' }).click(); check('Help: Clear brings everything back', await main(page).getByText('Search everything').isVisible());
    check('no errors', !page.errors.length, page.errors[0]);
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); for (const name of ['billing', 'settings', 'help']) { await phone.goto(`/dashboard/${name}`); await wait(500); check(`${name} fits a phone`, await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(phone, `phone-${name}`); }
  },

  /** One prompt through the whole dashboard */
  async journey(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud);
    const page = await d.open('user_1'); const main = page.getByRole('main'); const rows = page.locator('.pn.list [data-row]'); const count = async (sql) => Number((await d.cloud.db.query(sql)).rows[0].n);
    await page.goto('/dashboard'); await ready(page); await page.locator('.side nav a[href="/dashboard/optimization"]').click(); await page.waitForURL(/optimization/); await page.getByRole('textbox', { name: 'Your prompt' }).fill('write a post about our summer menu');
    await page.getByRole('button', { name: /^Upgrade/ }).click(); await page.getByRole('region', { name: 'Result' }).getByRole('button', { name: 'Copy' }).waitFor(); check('from Home to Studio, and upgraded', true);
    await page.locator('.side nav a', { hasText: 'History' }).click(); await page.waitForURL(/history/); check('it is the newest in History', await until(async () => (await rows.first().innerText()).includes('summer menu')), await rows.first().innerText().catch(() => 'no rows'));
    await rows.first().click(); await main.getByRole('button', { name: 'Save to Library' }).click(); await page.getByText('Saved to Library').waitFor(); check('saved once', await until(async () => (await count("select count(*) as n from snippets where type = 'snippet'")) === 7));
    await page.locator('.side nav a', { hasText: 'Library' }).click(); await page.waitForURL(/library/); await rows.first().click(); await page.locator('.ed textarea').fill('Changed in the Library'); await page.getByRole('button', { name: 'Save prompt' }).click();
    check('changed in the Library', await until(async () => (await count("select count(*) as n from snippets where content = 'Changed in the Library'")) === 1));
    await page.locator('.side nav a', { hasText: 'PromptPro' }).click(); await page.waitForURL(/project=/); await page.getByRole('switch', { name: 'Use Brand voice' }).click(); check('a note is off', await until(async () => (await page.getByRole('switch', { name: 'Use Brand voice' }).getAttribute('aria-checked')) === 'false'));
    await page.locator('.side nav a', { hasText: 'Library' }).click(); await page.waitForURL((u) => !u.search.includes('project')); await until(async () => (await rows.count()) === 7); await rows.nth(1).click(); await page.locator('.tool').getByRole('button', { name: 'Delete' }).click(); await sure(page); await until(async () => (await rows.count()) === 6); await page.getByRole('button', { name: 'Undo' }).click();
    check('Undo brings a deleted prompt back', await until(async () => (await rows.count()) === 7)); await wait(6500); check('and it was never deleted', (await count("select count(*) as n from snippets where type = 'snippet'")) === 7);
    await page.keyboard.press('Control+k'); await page.keyboard.type('settings'); await page.keyboard.press('Enter'); await page.waitForURL(/settings/); check('found with the keyboard only', true);
    check('no errors', !page.errors.length && !page.outside.length, [page.errors, page.outside]); await page.end();
  },

  /** What a page shows when something is missing: the sign-in, the credits, the connection, the data; and with less movement */
  async states(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 0 }); await d.cloud.addUser('user_3', { first: 'Cy', last: 'Moe', plan: 'free', credits: 50 });
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/states-${name}.png` });
    const out = await d.open(null); for (const [name, address] of Object.entries(PAGES)) { const r = await out.request.get(address, { maxRedirects: 0 }); check(`signed out, ${name} goes to the sign-in`, [302, 303, 307].includes(r.status()) && !/Asha|summer menu/.test(await r.text()), `${r.status()} ${r.headers().location}`); } await out.end();
    const still = await d.open('user_1', { reducedMotion: 'reduce' });
    // one short fade is no movement; anything that changes its place or repeats is
    for (const [name, address] of Object.entries(PAGES)) { await still.goto(address); await wait(name === 'home' || name === 'studio' ? 7000 : 900); const moving = await still.evaluate(() => [...document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 20 && !(a.effect.getComputedTiming().iterations === 1 && a.effect.getKeyframes().every((k) => Object.keys(k).every((p) => ['offset', 'computedOffset', 'easing', 'composite', 'opacity'].includes(p))))).map((a) => a.animationName || a.transitionProperty || 'script'), ...[...document.querySelectorAll('canvas')].map(() => 'canvas')]); check(`${name} stands still with less movement`, !moving.length, moving); }
    await still.end();
    const none = await d.open('user_2'); await none.goto('/dashboard/optimization'); await ready(none); await none.getByRole('textbox', { name: 'Your prompt' }).fill('hello'); await wait(300); d.cloud.requests.length = 0;
    check('without credits the button is off and says why', await none.getByRole('button', { name: /^Upgrade/ }).isDisabled() && /No credits/.test(await none.getByRole('main').innerText()), await none.getByRole('main').innerText()); await shot(none, 'no-credits'); await none.keyboard.press('Control+Enter'); await wait(500); check('nor does the shortcut ask the AI', !d.cloud.requests.some((r) => r.host === 'openrouter.ai')); await none.end();
    const free = await d.open('user_3'); for (const [name, address] of Object.entries(PAGES)) { await free.goto(address); await wait(500); const text = await free.getByRole('main').innerText(); check(`Free, with nothing yet: ${name}`, text.length > 20 && !/undefined|NaN|null|Something went wrong/.test(text), text.slice(0, 200)); await shot(free, `free-${name}`); }
    check('Free: no errors', !free.errors.length, free.errors); await free.end();
    const page = await d.open('user_1'); await page.goto('/dashboard/history'); await ready(page); d.cloud.waiting = (r) => (/optimization_logs/.test(r.path) ? 2500 : 0); await page.goto('/dashboard/history', { waitUntil: 'commit' }); await page.locator('.bone').first().waitFor(); check('History shows its shape while it loads', await page.getByRole('heading', { level: 1 }).isVisible()); d.cloud.waiting = () => 0; await page.locator('.pn.list [data-row]').first().waitFor();
    // no connection
    await page.goto('/dashboard/optimization'); await ready(page); const text = page.getByRole('textbox', { name: 'Your prompt' }); await text.fill('written on a train'); await page.context().setOffline(true); await wait(300);
    check('offline: Studio says so and keeps the text', await page.getByText('You’re offline. Your prompt stays here.').isVisible() && (await text.inputValue()) === 'written on a train'); await shot(page, 'offline-studio');
    await page.context().setOffline(false); await wait(300); check('and goes on when the connection is back', await page.getByRole('button', { name: /^Upgrade/ }).isEnabled());
    await page.goto('/dashboard/library'); await ready(page); await page.locator('.ed textarea').fill('changed on a train'); await page.context().setOffline(true); await page.context().route((u) => u.host === 'stand-in.supabase.co' || u.pathname.startsWith('/api/'), (r) => r.abort()); await page.getByRole('button', { name: 'Save prompt' }).click();
    check('offline: the Library says it is not saved and keeps the text', await until(async () => /connection|Couldn.t save/i.test(await page.locator('body').innerText())) && (await page.locator('.ed textarea').inputValue()) === 'changed on a train', (await page.getByRole('main').innerText()).slice(-300)); await shot(page, 'offline-library'); await page.end();
  },

  /** The list before a release: another account on the same browser, old addresses, 200% zoom, what a screen reader is told */
  async release(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 50 });
    const page = await d.open('user_1'); await page.goto('/dashboard/optimization'); await ready(page); await page.getByRole('textbox', { name: 'Your prompt' }).fill('Asha’s secret prompt'); await page.goto('/dashboard/library'); await ready(page); await page.locator('.ed textarea').fill('Asha’s secret change'); await wait(300);
    await page.getByRole('button', { name: /Asha Rao/ }).click(); await page.getByRole('menuitem', { name: 'Sign out' }).click(); await page.waitForURL((u) => !u.pathname.startsWith('/dashboard')); await page.context().clearCookies(); await wait(1000);
    await d.become(page, 'user_2'); for (const [name, address] of Object.entries(PAGES)) { await page.goto(address); await wait(600); const seen = await page.evaluate(() => `${document.body.innerText} ${[...document.querySelectorAll('input,textarea')].map((e) => e.value).join(' ')}`); check(`the next account sees nothing of the first: ${name}`, /Ben/.test(seen) && !/Asha|secret|Harbor|Newsletter|summer menu/.test(seen), /.{0,30}(Asha|secret|Harbor|Newsletter|summer menu).{0,30}/.exec(seen)?.[0]); } await page.end();
    const old = await d.open('user_1'); for (const [from, to] of [['/dashboard/history?id=00000000-0000-4000-8000-000000001003', '/dashboard/history'], ['/dashboard/library?tab=context', '/dashboard/library'], ['/dashboard/analytics?view=trends', '/dashboard/analytics'], ['/dashboard/billing?status=succeeded', '/dashboard/billing']]) { const r = await old.goto(from); await wait(500); const at = new URL(old.url()); check(`old address ${from}`, r.status() === 200 && at.pathname === to && (await old.locator('h1:visible').count()) === 1, `${r.status()} ${at.pathname}`); } await old.end();
    const big = await d.open('user_1', { size: [640, 400], deviceScaleFactor: 2 }); for (const [name, address] of Object.entries(PAGES)) { await big.goto(address); await wait(600); check(`${name} at 200% zoom`, await big.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.view,.pn,.page')].every((e) => e.scrollWidth <= e.clientWidth + 1))); if (process.env.SHOTS) await big.screenshot({ path: `${process.env.SHOTS}/zoom-${name}.png` }); } await big.end();
    for (const size of [[390, 844], [640, 400], [700, 800], [744, 1133], [767, 600]]) {
      const small = await d.open('user_1', { size, hasTouch: true }); const free = async (what, button) => { await button.scrollIntoViewIfNeeded(); await button.evaluate((e) => e.scrollIntoView({ block: 'center' })); check(`${what} is not under the bar at ${size.join(' x ')}`, await button.evaluate((e) => { const r = e.getBoundingClientRect(); return [0.2, 0.5, 0.8].every((x) => e.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2))); })); };
      await small.goto('/dashboard/optimization'); await wait(700); await small.getByRole('textbox', { name: 'Your prompt' }).fill('hello'); await wait(300); await free('Upgrade', small.getByRole('button', { name: /^Upgrade/ })); if (process.env.SHOTS) await small.screenshot({ path: `${process.env.SHOTS}/small-studio-${size[0]}.png` });
      await small.goto('/dashboard/library?id=00000000-0000-4000-8000-000000002001'); await small.locator('.ed textarea').fill('changed'); await wait(300); await free('Save prompt', small.getByRole('button', { name: 'Save prompt' }));
      await small.goto('/dashboard/history?id=00000000-0000-4000-8000-000000001003'); await wait(500); await free('Copy', small.getByRole('main').getByRole('button', { name: 'Copy' }).first()); await small.end();
    }
    const told = await d.open('user_1'); for (const name of ['studio', 'history']) { await told.goto(PAGES[name]); await ready(told); await wait(500); const tree = await told.locator('body').ariaSnapshot(); check(`${name}: landmarks, a heading and no unnamed control`, /- main/.test(tree) && /- navigation/.test(tree) && /heading .*\[level=1\]/.test(tree) && !/- (button|link|textbox|switch|radio)(:|$| \[)/m.test(tree), tree.match(/.*- (button|link|textbox|switch|radio)(:|$| \[).*/m)?.[0]); if (process.env.SHOTS) require('fs').writeFileSync(`${process.env.SHOTS}/tree-${name}.txt`, tree); } await told.end();
  },

  /** The pages beside their approved pictures, on a fixed day. UPDATE=1 replaces the pictures, after someone has looked. */
  async looks(d) {
    const fs = require('fs'); const path = require('path'); const sharp = require('../web/node_modules/sharp'); const folder = path.join(__dirname, 'looks/dashboard'); fs.mkdirSync(folder, { recursive: true });
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 50 });
    const look = async (page, name) => {
      const shot = await page.screenshot({ animations: 'disabled', caret: 'hide' }); const file = path.join(folder, `${name}.webp`);
      if (process.env.UPDATE) { await sharp(shot).webp({ lossless: true, effort: 6 }).toFile(file); return check(`${name} is the approved picture now`, true); }
      if (!fs.existsSync(file)) return check(name, false, 'has no approved picture');
      const [a, b] = await Promise.all([shot, file].map((f) => sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
      if (a.info.width !== b.info.width || a.info.height !== b.info.height) return check(name, false, 'has another size');
      let differ = 0; for (let i = 0; i < a.data.length; i += 3) if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > 12) differ++;
      const share = (differ * 300) / a.data.length; const now = path.join(folder, `${name}.now.png`); if (share > 0.1) fs.writeFileSync(now, shot); else fs.rmSync(now, { force: true });
      check(name, share <= 0.1, `${share.toFixed(2)}% of the pixels differ, see ${path.relative(process.cwd(), now)}`);
    };
    const open = async (user, width) => { const page = await d.open(user, { size: [width, SIZES[width]], hasTouch: width < 768, reducedMotion: 'reduce', timezoneId: 'Europe/Berlin', locale: 'en-GB' }); await page.clock.setFixedTime(new Date(process.env.FIXED_DAY)); return page; };
    const settled = async (page) => { await page.evaluate(() => document.fonts.ready); await wait(900); await page.waitForFunction(() => [...document.querySelectorAll('.mini')].every((m) => m.querySelector('svg, i'))); await wait(100); };
    for (const width of Object.keys(SIZES).map(Number)) {
      const page = await open('user_1', width); for (const [name, address] of Object.entries(PAGES)) { await page.goto(address); await settled(page); if (name === 'settings') await page.getByRole('button', { name: 'Save' }).waitFor(); await look(page, `${name}-${width}`); }
      d.cloud.failing = (r) => (/optimization_logs/.test(r.path) ? 500 : 0); await page.goto(PAGES.history); await page.getByText('Couldn’t load your history').waitFor(); await settled(page); await look(page, `history-offline-${width}`); d.cloud.failing = () => 0;
      d.cloud.waiting = (r) => (/optimization_logs/.test(r.path) ? 6000 : 0); await page.goto(PAGES.history, { waitUntil: 'commit' }); await page.locator('.bone').first().waitFor(); await settled(page); await look(page, `history-loading-${width}`); d.cloud.waiting = () => 0; await page.end();
      const none = await open('user_2', width); await none.goto(PAGES.history); await settled(none); await look(none, `history-empty-${width}`); await none.end();
    }
  },

  /** Search, with the keyboard only */
  async search(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud);
    const page = await d.open('user_1'); await page.goto('/dashboard/settings'); await ready(page);
    const focused = () => page.evaluate(() => document.activeElement.getAttribute('role') || document.activeElement.tagName);
    await page.keyboard.press('Control+k'); await page.locator('.spot input').waitFor();
    check('Ctrl K opens it with the focus in the field', await focused() === 'combobox');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); check('Tab never reaches the page beneath', !['A', 'BUTTON'].includes(await focused())); await page.locator('.spot input').focus();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/search-empty.png` });
    await page.keyboard.type('menu'); check('saved things are found', await until(() => page.locator('.spot [role=option]').count().then((n) => n >= 3)), await page.locator('.spot [role=option]').allInnerTexts());
    if (process.env.SHOTS) { await wait(400); await page.screenshot({ path: `${process.env.SHOTS}/search-menu.png` }); }
    await page.keyboard.press('Control+a'); await page.keyboard.type('plans'); await page.keyboard.press('Enter'); await page.waitForURL(/billing/);
    check('Enter opens the page', !(await page.locator('.spot input').count()));
    await page.keyboard.press('Control+k'); await page.keyboard.type('brand voice'); await until(async () => (await page.locator('.spot [role=option]').first().innerText().catch(() => '')).startsWith('Brand voice'));
    await page.keyboard.press('Enter'); await page.waitForURL(/library\?project=.+&id=/); check('a note opens in its project', true);
    await page.keyboard.press('Control+k'); await page.locator('.spot input').waitFor(); await page.keyboard.press('Escape'); await wait(300); check('Escape closes it', !(await page.locator('.spot input').count()));
    d.cloud.failing = (r) => (/ilike/.test(r.search) ? 500 : 0);
    await page.keyboard.press('Control+k'); await page.keyboard.type('help'); await page.getByText('Saved items can’t be searched right now').waitFor(); check('without an answer the pages are still found', (await page.locator('.spot [role=option]').first().innerText()).includes('Help'), await page.locator('.spot').innerText()); d.cloud.failing = () => 0;
    await page.mouse.click(20, 400); await wait(300); check('a click beside it closes it', !(await page.locator('.spot input').count()));
    check('no errors', !page.errors.filter((e) => !/500/.test(e)).length, page.errors[0]);
    await page.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto('/dashboard/history'); await wait(500);
    await phone.end();
  },
};

(async () => {
  const asked = process.argv.slice(2); const names = asked.length ? asked : Object.keys(parts);
  for (const name of names) if (!parts[name]) throw new Error(`No part "${name}". There are: ${Object.keys(parts).join(', ')}`);
  if (names.includes('looks')) { if (names.length > 1 && asked.length) throw new Error('looks needs a run of its own'); names.splice(0, names.length, ...names.filter((n) => asked.length || n !== 'looks')); }
  if (names[0] === 'looks') { process.env.FIXED_DAY = '2026-12-30T15:00:00Z'; require('./lib/fixed-day'); }
  build();
  let last;
  for (const name of names) {
    last = await openDashboard(last ? { browser: last.browser } : {});
    try { await parts[name](last); } catch (e) { check(`${name} ran to its end`, false, e.message.slice(0, 700)); }
    await last.close();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  await finish(last.browser, failed);
})().catch((e) => { console.error(e); process.exit(1); });
