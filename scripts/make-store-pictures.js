/**
 * The pictures for the Chrome Web Store, 1280x800: the real side panel with invented content, beside one line of text.
 *   npm run build --prefix panel && node scripts/make-store-pictures.js      into assets/store/
 */
const fs = require('fs'); const path = require('path');
const { launch } = require('./lib/open-site');
const { openWorld } = require('./lib/open-panel');
const { withChat } = require('./lib/open-chat');
const { uuid } = require('./lib/fake-cloud');

const OUT = path.join(__dirname, '../assets/store');
const uri = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(__dirname, '..', file)).toString('base64')}`;
const THESIS = { id: uuid(100), name: 'City cycling thesis' };
const note = (n, title, content, kind) => ({ id: uuid(n), title, content, projectId: THESIS.id, ...(kind ? { kind } : {}) });
const notes = [
  note(1, 'Research question', 'How did new cycle lanes change commuting in Pune between 2022 and 2026?'),
  note(2, 'My supervisor wants', 'Short paragraphs. Name the source for every number. Say where the data is weak.'),
  note(3, 'Sources so far', 'City traffic counts, two commuter surveys, and twelve interviews with shop owners.'),
  note(4, 'Terms I use', 'Say "cycle lane", not "bike path". Say "commuters", not "users".')
];
const rules = note(9, 'Rules', ['No more than 80 words', 'No emojis', 'Always mention “source”', 'Never say “bike path”'].map((r) => `- ${r}`).join('\n'), 'rules');
const ROUGH = 'summarise my survey results for chapter 3';
const BETTER = 'Summarise the results of my two commuter surveys for chapter 3 of my thesis on cycle lanes in Pune.\n\nStart with the main finding in one sentence. Then give the three largest changes between 2022 and 2026, each with its number and source.\n\nEnd with what the surveys cannot show. Use short paragraphs.';
const prompts = [
  ['Explain a paper', 'Explain {{paper}} to a first-year student. Define each technical term once.', ['study']],
  ['Weekly update', 'Turn these points into an update for {{team}}. Lead with what changed.', ['work']],
  ['Meeting to tasks', 'List the decisions and tasks in these notes. Give each task an owner and a date.', ['work']],
  ['Reply to a client', 'Write a polite reply to {{client}}. Answer every question and suggest one next step.', ['work']]
].map(([title, text, tags], n) => ({ id: uuid(20 + n), title, text, tags }));

const base = { account: { projects: [THESIS], blocks: notes, library: prompts }, store: { projects: [THESIS], currentProjectId: THESIS.id } };
const ruled = { ...base, account: { ...base.account, blocks: [...notes, rules] } };
/** The reply of the fixture, about the thesis */
const WORDS = [['Sure! Here is a shorter version:', 'Here is the summary for chapter 3:'], ['We measure every <strong>wall</strong>', 'More people now cycle to <strong>work</strong>'], ['Plan the visit', 'Trips by cycle went up'], ['Draw the kitchen', 'Short car trips went down'], ['npm run build\nnpm test', 'n = 412'], ['Book a free visit.', 'The surveys do not cover weekends.']];
const reply = (w) => w.openChat('ChatGPT', { change: (html) => WORDS.reduce((h, [from, to]) => { if (!h.includes(from)) throw new Error(`not in the fixture: ${from}`); return h.replace(from, to); }, withChat('ChatGPT')(html).replaceAll('\r\n', '\n')) });

/** file: [headline, text, options, the chat, brings the panel there] */
const pictures = {
  '1-context': ['Explain your project once', 'Keep notes for each project and add them to any chat in one press.', base, (w) => w.openChat('ChatGPT', { text: ROUGH }),
    async (p) => { await p.tab('Context'); await p.sees('Research question'); }],
  '2-upgrade': ['Turn a rough message into a clear prompt', 'See the new version first. Replace your message, insert it, or keep your own.', base, (w) => w.openChat('ChatGPT', { text: ROUGH }),
    async (p) => { await p.page.locator('.msgc .draft').getByText(ROUGH, { exact: true }).waitFor(); await p.page.locator('.msgc .cta', { hasText: 'Upgrade' }).click(); await p.button('Replace message').waitFor(); }],
  '3-continue': ['Continue in another AI', 'Take your notes, rules and the last reply from one chat to the next.', ruled, reply,
    async (p) => { await p.tab('Context'); await p.menu('Project options', 'Continue in another AI'); await p.page.getByRole('switch', { name: 'Last reply in ChatGPT' }).waitFor(); }],
  '4-check': ['Check the reply against your rules', 'Write your rules once. See which ones the last reply broke.', ruled, reply,
    async (p) => { await p.tab('Context'); await p.page.locator('#p-context').getByRole('button', { name: /^Rules/ }).click(); await p.press('Check the last reply'); await p.sees(/rules? broken/); }],
  '5-library': ['Keep the prompts that work', 'Save a prompt, fill in the blanks, and use it in ChatGPT, Claude, Gemini or Grok.', base, (w) => w.openChat('Claude', {}),
    async (p) => { await p.tab('Library'); await p.sees('Weekly update'); }]
};

const frame = (title, text, panel) => `<!doctype html><style>
@font-face{font-family:Geist;src:url(${uri('panel/public/Geist-Variable.woff2', 'font/woff2')});font-weight:100 900}
*{margin:0;box-sizing:border-box}body{width:1280px;height:800px;overflow:hidden;background:#050505;color:#fff;font-family:Geist;position:relative}
.glow{position:absolute;right:-60px;top:60px;width:760px;height:700px;background:radial-gradient(closest-side,#ffffff26,#0000)}
.words{position:absolute;left:84px;top:0;height:800px;width:560px;display:flex;flex-direction:column;justify-content:center}
.name{position:absolute;top:60px;display:flex;align-items:center;gap:12px;font-size:24px;font-weight:600;letter-spacing:-.02em}.name img{width:40px}
h1{font-size:64px;line-height:1.05;letter-spacing:-.04em;font-weight:600;text-wrap:balance}p{margin-top:24px;font-size:26px;line-height:1.4;color:#b9b9c2;text-wrap:pretty}
.panel{position:absolute;right:96px;top:40px;height:720px;width:400px;border-radius:24px;box-shadow:0 0 0 1px #ffffff2e,0 30px 90px #000}
</style><div class="glow"></div><div class="words"><div class="name"><img src="${uri('assets/brand/icon-192.png', 'image/png')}">PromptPro</div><h1>${title}</h1><p>${text}</p></div><img class="panel" src="data:image/png;base64,${panel}">`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launch(); let failed = 0;
  for (const [file, [title, text, options, chat, go]] of Object.entries(pictures).filter(([n]) => n.includes(process.argv[2] || ''))) {
    const world = await openWorld(browser, structuredClone(options));
    try {
      world.server.answer = () => ({ status: 200, body: { success: true, rewritten: BETTER, path: 'v4', creditsBalance: 99 } });
      await chat(world);
      const p = await world.openPanel({ width: 400, height: 720 });
      const screen = await p.page.context().newCDPSession(p.page);
      await screen.send('Emulation.setDeviceMetricsOverride', { width: 400, height: 720, deviceScaleFactor: 2, mobile: false });
      await go(p); await p.page.waitForTimeout(1500);
      const shot = Buffer.from((await screen.send('Page.captureScreenshot', { format: 'png' })).data, 'base64').toString('base64');
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.setContent(frame(title, text, shot)); await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(OUT, `screenshot-${file}.png`) }); await page.close();
      console.log(`made screenshot-${file}.png`);
    } catch (e) { failed++; console.log(`FAIL ${file}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } finally { await world.close(); }
  }
  await browser.close(); process.exit(failed ? 1 : 0);
})();
