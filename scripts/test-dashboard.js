/**
 * The whole dashboard in real Chrome: a production build of the website, signed in to a stand-in for the services.
 * Nothing leaves this computer and no real account is used.
 *
 *   node scripts/test-dashboard.js                 every part, one after the other
 *   node scripts/test-dashboard.js window          one part; several can run at the same time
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
const ready = async (page) => { await page.locator('.side .cred b').waitFor(); await page.waitForFunction(() => Object.keys(document.querySelector('.seek')).some((k) => k.startsWith('__reactProps'))); };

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
          const out = [...document.querySelectorAll('.main *')].filter((e) => { const r = e.getBoundingClientRect(); return seen(e) && r.width && r.right > innerWidth + 1 && !e.closest('[data-swipes],pre,.scrolls,.plansW') && getComputedStyle(e).position !== 'fixed'; });
          return {
            wide: document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.view,.pn,.page')].some((e) => e.scrollWidth > e.clientWidth + 1), out: out.slice(0, 2).map((e) => `${e.tagName}.${e.className}`),
            h1: [...document.querySelectorAll('h1')].filter(seen).map((e) => e.textContent), nameless: [...document.querySelectorAll('button,a[href],input,textarea,select')].filter((e) => seen(e) && !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.labels?.length || e.textContent.trim() || e.title)).map((e) => e.outerHTML.slice(0, 120)),
          };
        });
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
    await page.waitForFunction(() => document.querySelector('.side')?.getBoundingClientRect().width === 240); // the styles are there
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
    await rows.nth(1).click(); await page.waitForURL(/id=/); await page.getByRole('button', { name: 'Delete' }).click();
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
    await page.getByRole('button', { name: 'Filter and sort' }).click(); await wait(300); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history-filter.png` });
    await page.getByRole('menuitemradio', { name: 'Biggest improvement' }).click(); check('the biggest improvement comes first', await until(async () => (await page.locator('.pn.list h2').allInnerTexts()).join() === 'Biggest improvement'));
    if (process.env.SHOTS) { await wait(300); await page.screenshot({ path: `${process.env.SHOTS}/history-jump.png` }); }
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
    await page.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click(); await page.getByRole('heading', { level: 1, name: 'General' }).waitFor(); check('a deleted project takes its notes along', (await d.cloud.db.query("select count(*) as n from snippets where type = 'context'")).rows[0].n == 2);
    const real = (list) => list.filter((e) => !/status of 409/.test(e)); check('no errors', !real(page.errors).length && !other.errors.length, [page.errors, other.errors]); await page.end(); await other.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto(`/dashboard/library?project=${projects[1]}`); await phone.locator('.pn.list [data-row]').first().waitFor(); await wait(500); await shot(phone, 'phone');
    await phone.getByRole('button', { name: 'What the AI gets' }).tap(); await phone.getByRole('dialog').getByText('of 12,000 characters').waitFor(); await wait(500); await shot(phone, 'phone-gets'); check('on a phone what the AI gets is a sheet', true); await phone.keyboard.press('Escape'); await wait(500);
    await phone.locator('.pn.list [data-row]').first().tap(); await phone.locator('.ed').waitFor(); await phone.getByRole('textbox', { name: 'Note' }).fill('Closed on Mondays.'); await wait(300); await shot(phone, 'phone-edit'); check('and the editor fills it', !(await phone.locator('.pn.list').isVisible()) && await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await phone.end();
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
    await page.getByRole('radio', { name: /^Expert/ }).click(); before = await balance(); cost = await price(); await up.click(); await result.getByText('Upgrading your prompt').waitFor(); await page.locator('.side nav a', { hasText: 'History' }).click(); await page.waitForURL(/history/);
    await wait(3500); await page.getByRole('link', { name: 'Studio', exact: true }).click(); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('Expert costs 5, and the run went on behind another page', cost === 5 && before - (await balance()) === 5, [before, await balance()]);
    // the page is reloaded while it runs
    await text.fill('another text'); before = await balance(); await up.click(); await wait(1200); await page.reload(); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('a reload finds the same upgrade, paid once', before - (await balance()) === 5 && await until(async () => (await rows()) === 3), [before, await balance(), await rows()]);
    // it fails: the credits come back, and the server says so
    slow = 0; d.cloud.model = () => 400; await page.getByRole('radio', { name: /^Enhance/ }).click(); await text.fill('this one fails'); before = await balance(); await up.click(); await result.getByRole('alert').waitFor(); await wait(300); await shot(page, 'failed'); check('a failure says what the server said about credits', /refunded|returned/.test(await result.innerText()) && (await balance()) === before, await result.innerText());
    d.cloud.model = said; await page.getByRole('button', { name: 'Try again' }).click(); await result.getByRole('button', { name: 'Copy' }).waitFor(); check('Try again works, for the price of one', before - (await balance()) === 1);
    await page.goto('/dashboard/history'); await page.getByRole('button', { name: 'Open in Studio' }).click(); await page.waitForURL(/optimization/); check('History hands its text over', await until(async () => (await text.inputValue()).length > 5 && (await text.inputValue()) === 'this one fails'), await text.inputValue());
    check('no errors', !page.errors.filter((e) => !/status of (400|502|503|500)/.test(e)).length && !page.outside.length, [page.errors, page.outside]); await page.end();
    // Free, and a phone
    await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 12 }); const free = await d.open('user_2'); await free.goto('/dashboard/optimization'); await ready(free); await free.getByRole('textbox', { name: 'Your prompt' }).fill('hello'); await free.getByRole('radio', { name: /^Expert/ }).click(); await wait(300); await shot(free, 'free'); check('Free sees that Expert needs Plus', await free.getByText('Expert needs Plus.').isVisible() && await free.getByRole('button', { name: /^Upgrade/ }).isDisabled()); await free.end();
    const phone = await d.open('user_1', { size: [390, 844], hasTouch: true, isMobile: true }); await phone.goto('/dashboard/optimization'); await phone.getByRole('textbox', { name: 'Your prompt' }).fill('hello from a phone'); await wait(700); await shot(phone, 'phone'); await phone.getByRole('button', { name: /^Upgrade/ }).tap(); await phone.getByRole('button', { name: 'Copy' }).waitFor(); await wait(900); await shot(phone, 'phone-done');
    await phone.getByRole('button', { name: 'Settings for this upgrade' }).tap(); await phone.getByRole('dialog').getByRole('radio', { name: /^Concise/ }).tap(); await wait(500); await shot(phone, 'phone-settings'); check('on a phone the settings are a sheet', true); await phone.end();
  },

  /** Home: a text goes to Studio and nothing is paid for it */
  async home(d) {
    await d.cloud.addUser('user_1', { first: 'Asha', last: 'Rao' }); await sample(d.cloud); await d.cloud.addUser('user_2', { first: 'Ben', last: 'Lee', plan: 'free', credits: 50 });
    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/home-${name}.png` }); const main = (page) => page.getByRole('main');
    const page = await d.open('user_1'); await page.goto('/dashboard'); await ready(page); const before = await d.cloud.balance('user_1'); await main(page).getByRole('link', { name: 'All', exact: true }).waitFor();
    check('greets by name', /^Good (morning|afternoon|evening), Asha\.$/.test(await page.locator('h1').innerText()), await page.locator('h1').innerText()); check('six upgrades', (await main(page).locator('a[href*="history?id="]').count()) === 6);
    const sky = () => page.locator('.sky .heat>div').evaluateAll((all) => all.map((e) => { const b = e.getBoundingClientRect(), m = document.querySelector('.sky').getBoundingClientRect(); return [b.width, b.height, b.top - m.top, m.right - b.right].join(); }).join(' '));
    check('the whole star stands at the top right, still and moving at the same place', (await sky()) === '760,330,0,0 760,330,0,0', await sky());
    await wait(6500); check('the star moves once the page is quiet', (await page.locator('.sky canvas').count()) === 1); await shot(page, 'star');
    await main(page).getByRole('textbox').fill('write a post about our summer menu'); await main(page).getByRole('button', { name: /^Project:/ }).click(); await page.getByRole('menuitemradio', { name: 'PromptPro' }).click(); await shot(page, 'text'); d.cloud.requests.length = 0;
    await main(page).getByRole('button', { name: 'Open in Studio' }).click(); await page.waitForURL(/optimization/); const text = page.getByRole('textbox', { name: 'Your prompt' }); check('Studio has the text and the project', await until(async () => (await text.inputValue()) === 'write a post about our summer menu') && await until(() => page.getByRole('button', { name: 'Project: PromptPro. Change project' }).isVisible()));
    await wait(500); check('nothing was upgraded or paid', !d.cloud.requests.some((r) => r.host === 'openrouter.ai') && (await d.cloud.balance('user_1')) === before);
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
    const page = await d.open('user_1'); await page.goto('/dashboard/analytics?view=trends'); await ready(page); await main(page).locator('.kpi b').first().waitFor();
    check('the old address of trends opens with Compare on', (await main(page).getByRole('switch').getAttribute('aria-checked')) === 'true'); await shot(page, 'compare');
    const upgrades = async () => Number((await main(page).locator('.kpi b .sr').first().innerText()).replace(/\D/g, '')); check('all 24 upgrades of the sample', (await upgrades()) === 24, String(await upgrades()));
    const bars = () => main(page).locator('.ch').first().locator('.h'); const sum = async () => (await bars().evaluateAll((all) => all.map((e) => Number(/: ([\d,]+) upgrade/.exec(e.getAttribute('aria-label'))[1].replace(/,/g, ''))))).reduce((a, b) => a + b, 0);
    d.cloud.requests.length = 0; let asked = 0; page.on('request', (r) => { if (/analytics/.test(r.url())) asked++; });
    for (const [name, n] of [['7 days', 7], ['30 days', 30], ['90 days', 13], ['1 year', null]]) { await main(page).getByRole('radio', { name }).click(); check(`${name}: the bars add up`, (await sum()) === (await upgrades()) && (n === null || (await bars().count()) === n), `${await sum()} ${await upgrades()} ${await bars().count()}`); }
    check('another range asks no server', asked === 0); check('one year has no comparison and says for how long upgrades are kept', await main(page).getByRole('switch').isDisabled() && await main(page).getByText('Upgrades are kept for 180 days.').isVisible());
    await main(page).getByRole('radio', { name: '30 days' }).click(); await bars().last().hover(); check('a bar tells its number', /upgrade/.test(await main(page).locator('.tip').innerText())); await shot(page, 'tip');
    await bars().last().focus(); await page.keyboard.press('ArrowLeft'); check('arrow keys move between the bars', await bars().nth(28).evaluate((e) => e === document.activeElement));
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
    for (const [user, plan, want] of [['user_2', 'Free', '/upgrade?tier=plus,/upgrade?tier=max'], ['user_1', 'Plus', '/upgrade?tier=max'], ['user_3', 'Ultra', '/upgrade?tier=plus']]) {
      const page = await d.open(user); await page.goto('/dashboard/billing?status=canceled'); await main(page).getByText('Your plan', { exact: true }).waitFor();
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
    await page.keyboard.press('Control+k'); await page.keyboard.press('Escape'); await wait(300); check('Escape closes it', !(await page.locator('.spot input').count()));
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
