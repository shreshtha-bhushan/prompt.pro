/* The dashboard prototype. The slider, menus, switches, rolling digits, buttons and star are the side panel's own code:
   ../2026-12-27-side-panel/parts.js and heatmap.js, loaded unchanged. Everything here is sample data. */
{
const $ = (id) => document.getElementById(id), { patch, roll } = Parts;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const STAR = 'M16 2C16 12 21 16 30 16 21 16 16 20 16 30 16 20 11 16 2 16 11 16 16 12 16 2Z';
const I = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${{
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>', history: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  library: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>', context: '<path d="M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>',
  studio: '<path d="M20 13.500V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.500"/><path d="m9 15 .8-3.600L18.500 2.700l2.800 2.800-8.700 8.700z"/>', analytics: '<path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/>',
  down: '<path d="m7 9.500 5 5 5-5"/>', updown: '<path d="m7.500 9.500 4.500-4.500 4.500 4.500M7.500 14.500l4.500 4.500 4.500-4.500"/>', next: '<path d="m9.500 6 6 6-6 6"/>', back: '<path d="m14.500 6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>', ok: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5.500" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18.500" cy="12" r="1.600"/></g>',
  copy: '<rect x="8.500" y="8.500" width="12" height="12" rx="3"/><path d="M5 15.500A2 2 0 0 1 3.500 13.500v-7a3 3 0 0 1 3-3h7a2 2 0 0 1 2 1.500"/>', save: '<path d="M6.500 4h11v16L12 16l-5.500 4z"/>',
  bin: '<path d="M4 6.500h16M9 6.500V4h6v2.500M6.500 6.500 7.500 20h9l1-13.500"/>', pen: '<path d="m5 19 1-4L16.500 4.500l3 3L9 18z"/>', out: '<path d="M8 16 17 7M9.500 7H17v7.500"/>',
  bar: '<rect x="3" y="4.500" width="18" height="15" rx="3.500"/><path d="M9.500 4.500v15"/>', insp: '<rect x="3" y="4.500" width="18" height="15" rx="3.500"/><path d="M14.500 4.500v15"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  gear: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>', card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/>', help: '<circle cx="12" cy="12" r="9.500"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.600 2.200c-.8.400-1.100.9-1.100 1.800M12 16.700v.01"/>', leave: '<path d="M10 4H6.500A2.500 2.500 0 0 0 4 6.500v11A2.500 2.500 0 0 0 6.500 20H10M15.500 8l4 4-4 4M19 12H9.500"/>'
}[n]}</svg>`;
const star = (s = 18) => `<svg class="star" width="${s}" height="${s}" viewBox="0 0 32 32" style="fill:currentColor;stroke:none" aria-hidden="true"><path d="${STAR}"/></svg>`;
const SW = '<span class="sw"><span class="sw-b"></span><span class="sw-t"><i></i></span></span>';
const H = 36e5, DAY = 24 * H, now = Date.now(), mac = /Mac|iP/.test(navigator.platform), MOD = mac ? '⌘' : 'Ctrl ';
const made = {}, date = (t, o) => (made[JSON.stringify(o)] ??= new Intl.DateTimeFormat('en-GB', o)).format(t);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const count = (n, w) => `${Number(n).toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`;

/* ---------- sample data: the side panel's ---------- */
const TOPICS = ['write a cold email to a dentist', 'explain vector databases to a designer', 'turn these notes into a project brief', 'name ideas for a budgeting app', 'compare three crm tools for a small team', 'fix the tone of this apology email', 'outline a talk about remote work', 'write a sql query for weekly active users', 'plan content for the next two weeks', 'summarise this contract in plain english', 'write a job post for a frontend developer', 'five interview questions for a sales lead'];
const older = () => {
  const out = []; let x = 7; const next = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let d = 5; d < 364; d++) {
    const t = new Date(now); t.setDate(t.getDate() - d); const rest = [0, 6].includes(t.getDay());
    for (let k = Math.floor(next() ** 1.7 * (rest ? 2.2 : 5)); k > 0; k--) { const from = TOPICS[Math.floor(next() * TOPICS.length)], a = 38 + Math.floor(next() * 26); t.setHours(18 - k * 2, Math.floor(next() * 60)); out.push({ id: 1000 + out.length, site: ['ChatGPT', 'ChatGPT', 'Claude', 'Gemini', 'Grok'][Math.floor(next() * 5)], at: +t, how: ['Enhance', 'Concise', 'Elaborate'][Math.floor(next() * 3)], a, b: 84 + Math.floor(next() * 11), from, text: `${from[0].toUpperCase() + from.slice(1)}.\n\nSay who it is for, what it must include and how long it should be.` }); }
  }
  return out;
};
const BRIEF = 'Harbor Studio designs and builds kitchens for families in older houses. ' + 'Visits come first, then a fixed price, then a drawing the client can change twice. We never quote by phone. '.repeat(48).trim();
const fresh = () => ({
  draft: 'write landing page copy for my scheduling tool', strategy: 'enhance', tone: 'Professional', mode: 'quick', project: 'p1', credits: 342, fluff: false, tokens: false, run: null, result: null,
  q: { history: '', library: '', help: '' }, site: '', sort: 'new', day: 0, range: 30, cmp: false, table: {}, edits: {}, insp: true, ask: {},
  set: { enabled: true, strategy: 'Enhance', tone: 'Professional', auto: true, tokens: false, fluff: false, site: true }, saved: null,
  history: [
    { id: 1, site: 'ChatGPT', at: now - 5 * 6e4, how: 'Enhance', a: 59, b: 91, from: 'write landing page copy for my scheduling tool', text: 'Write landing page copy for a scheduling tool used by clinic managers.\n\nLead with fewer missed appointments, then cover reminders, rescheduling and reporting.\n\nKeep each section under 60 words and end with one clear next step.' },
    { id: 2, site: 'Claude', at: now - 50 * 6e4, how: 'Concise', a: 65, b: 88, from: 'review this react component and tell me whats wrong with it', text: 'Review the React component below. List problems with correctness, re-renders and accessibility, most serious first. Then give a corrected version.' },
    { id: 3, site: 'Gemini', at: now - 26 * H, how: 'Elaborate', a: 42, b: 87, from: 'market research on ev charging', text: 'Summarise the EV charging market in India since 2022.\n\nCover the main operators, how they price, and where growth is slowest. Cite each source and say where the data is weak.' },
    { id: 4, site: 'Grok', at: now - 29 * H, how: 'Enhance', from: 'email asking a client for late payment', text: 'Write a short, polite email asking a client to pay an invoice that is two weeks late. Ask for a payment date.' },
    { id: 5, site: 'ChatGPT', at: now - 100 * H, how: 'Enhance', a: 61, b: 90, from: 'plan a 3 day trip to jaipur', text: 'Plan a three-day trip to Jaipur for two people who like food and old buildings. Group each day by area to limit travel.' }, ...older()],
  library: [
    { id: 1, t: 'Code reviewer', b: 'Review the following code for performance, readability and maintainability. List the most serious problems first.' },
    { id: 2, t: 'Content strategist', b: 'Develop a content plan based on my audience and business goals. Ask me for anything you need to know first.' },
    { id: 4, t: 'Client newsletter', b: 'Write a newsletter for {{client}} about {{topic}}. Three short sections and one link.' },
    { id: 3, t: 'Meeting summary', b: 'Turn these notes into decisions, owners and dates. Mark anything that was left open.' }],
  projects: [{ id: 'p1', n: 'PromptPro' }, { id: 'p2', n: 'Harbor Studio' }],
  notes: [
    { id: 1, p: 'p1', t: 'React stack', b: 'Next.js, React, TypeScript and Tailwind CSS.', on: true },
    { id: 2, p: 'p1', t: 'Target audience', b: 'Developers, founders and people who use AI every day.', on: true },
    { id: 5, p: 'p1', t: 'Launch date', b: 'Launch is in March. No discounts before then.', on: false, src: 'ChatGPT', at: now - 26 * H },
    { id: 3, p: 'p2', t: 'Site rules', b: 'No stock photos. Prices include tax.', on: true },
    { id: 6, p: 'p2', t: 'Client brief', b: BRIEF, on: true },
    { id: 4, p: '', t: 'Brand tone', b: 'Confident, professional and conversational.', on: false }]
});
let S = fresh(), demo = '', uid = 9000, R = { page: 'home', id: '', sub: '' };

const HOW = { enhance: ['Enhance', 'Clearer, with better structure.', '🚀'], elaborate: ['Elaborate', 'Adds detail, steps and examples.', '📝'], concise: ['Concise', 'Says the same in fewer words.', '⚡'], role: ['Expert', 'Opens by naming the right expert.', '🎓'] };
const MODES = { quick: ['Quick', 1, '⚡', 'Fast, for daily use'], advanced: ['Advanced', 5, '🚀', 'Slower, thinks more'], max: ['Max', 10, '👑', 'Our strongest model'] }, MK = Object.keys(MODES);
const PLANS = { Free: { price: 0, credits: 50, modes: 'Quick', prompts: '25', notes: '5', days: 30, score: 'No' }, Plus: { price: 10, credits: 500, modes: 'Quick, Advanced', prompts: '250', notes: '50', days: 90, score: 'Yes' }, Ultra: { price: 25, credits: 2000, modes: 'Quick, Advanced, Max', prompts: 'Unlimited', notes: 'Unlimited', days: 365, score: 'Yes' } }, PN = Object.keys(PLANS);
const TONES = ['Professional', 'Casual', 'Humorous', 'Formal', 'Academic', 'Creative', 'Technical', 'Direct'];
const plan = () => (demo === 'free' ? 'Free' : demo === 'ultra' ? 'Ultra' : 'Plus'), top = () => PN.indexOf(plan()), needs = (i) => PN[i];
const left = () => (demo === 'low' ? 0 : demo === 'free' ? Math.min(S.credits, 38) : S.credits), cost = () => MODES[S.mode][1];
const empty = () => demo === 'empty', busy = () => demo === 'loading', off = () => demo === 'offline';
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0), dayName = (t, w) => date(t, { weekday: w, day: 'numeric', month: w ? 'long' : 'short' });
const past = () => (empty() ? [] : S.history.filter((h) => midnight(now) - midnight(h.at) < PLANS[plan()].days * DAY));
const prompts = () => (empty() ? [] : S.library), projects = () => (empty() ? [] : S.projects), notesOf = (p) => (empty() ? [] : S.notes.filter((n) => n.p === p));
const pname = (id) => S.projects.find((p) => p.id === id)?.n || 'General';
const headline = (h) => { const l = h.from.split('\n')[0]; return l[0].toUpperCase() + l.slice(1); };
const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'Now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : date(t, { day: 'numeric', month: 'short' }); };
const day = (t) => { const d = Math.round((midnight(Date.now()) - midnight(t)) / DAY); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 8 ? 'Previous 7 days' : d < 31 ? 'Previous 30 days' : date(t, { month: 'long' }); };
const when = (t) => (day(t) === 'Yesterday' ? date(t, { hour: '2-digit', minute: '2-digit' }) : ago(t));
const FITS = { notes: 10, each: 4000, all: 12000 };
const inUse = (p) => notesOf(p).filter((n) => n.on);
const fits = (p) => { let room = FITS.all; return inUse(p).map((n, i) => { const got = i < FITS.notes ? Math.min(n.b.length, FITS.each, room) : 0; room -= got; return { n, got, cut: got < n.b.length }; }); };
const blanks = (t) => [...new Set([...t.matchAll(/\{\{\s*([^{}]{1,40}?)\s*\}\}/g)].map((m) => m[1]))];
const tell = () => (demo === 'expired' ? '<div class="tell" style="margin:0 0 12px" role="status"><span>Your session ended. What you see here is from your last visit.</span><button class="ghost sm" data-do="signIn">Sign in</button></div>' : off() ? '<div class="tell" style="margin:0 0 12px" role="status"><span>You are offline. This is what was loaded before.</span><button class="ghost sm" data-do="retry">Try again</button></div>' : '');
const bones = (n) => `<div role="status" aria-label="Loading">${'<div class="lr"><div class="tx"><div class="bone"></div><div class="bone"></div></div></div>'.repeat(n)}</div>`;
const none = (icon, h, p, act, label) => `<div class="none">${I(icon, 34)}<h2>${h}</h2><p>${p}</p>${act ? `<button class="cta sm" data-do="${act}">${label}</button>` : ''}</div>`;
const sw = (on, attrs, label) => `<button role="switch" aria-checked="${!!on}" ${attrs} aria-label="${esc(label)}">${SW}</button>`;
const ib = (icon, act, label, more = '') => `<button class="ib" data-do="${act}" aria-label="${label}" title="${label}" ${more}>${I(icon)}</button>`;
const seg = (label, list, on, attr, cls = '') => `<div class="seg ${cls}" role="radiogroup" aria-label="${label}" style="--n:${list.length};--i:${list.findIndex((x) => x[0] === on)}">${list.map(([k, n, e]) => `<button role="radio" aria-checked="${k === on}" tabindex="${k === on ? 0 : -1}" data-${attr}="${k}">${e ? `<span class="emo" aria-hidden="true">${e}</span>` : ''}${n}</button>`).join('')}</div>`;
const scoreOf = (h) => (h.b ? `<span class="score" aria-label="Score ${h.a} before, ${h.b} after">${h.a}${I('next', 11)}<b>${h.b}</b></span>` : '');
const link = (page, id = '', sub = '') => `#${[page, id, sub].filter((x) => x !== '').join('/')}`;
const go = (...a) => { const l = link(...a); if (location.hash !== l) history.pushState(null, '', l); route(); };

/* ---------- which words changed, from the panel ---------- */
function changes(a, b) {
  const x = a.match(/\S+|\n+/g) || [], y = b.match(/\S+|\n+/g) || [], w = y.length + 1, t = new Uint16Array((x.length + 1) * w), eq = (i, k) => x[i].toLowerCase() === y[k].toLowerCase();
  for (let i = x.length - 1; i >= 0; i--) for (let k = y.length - 1; k >= 0; k--) t[i * w + k] = eq(i, k) ? t[(i + 1) * w + k + 1] + 1 : Math.max(t[(i + 1) * w + k], t[i * w + k + 1]);
  const out = []; const add = (kind, s) => { const l = out[out.length - 1]; if (l && l[0] === kind) l[1].push(s); else out.push([kind, [s]]); };
  let i = 0, k = 0; while (i < x.length || k < y.length) { if (i < x.length && k < y.length && eq(i, k)) { add('', y[k++]); i++; } else if (i < x.length && (k >= y.length || t[(i + 1) * w + k] >= t[i * w + k + 1])) add('del', x[i++]); else add('ins', y[k++]); }
  return out.map(([kind, s]) => { const text = s.map((v) => (v[0] === '\n' ? (kind === 'del' ? '' : v) : v)).join(' ').replace(/ ?(\n+) ?/g, '$1'); return !kind ? esc(text) : text.split(/(\n+)/).map((v) => (v.trim() ? `<${kind}>${esc(v)}</${kind}>` : v)).join(''); }).join(' ').replace(/(\n) /g, '$1');
}
const VIEWS = [['new', 'Upgraded'], ['diff', 'Changes'], ['old', 'Original']];
const paper = (view, from, text) => (view === 'diff' ? changes(from, text) : esc(view === 'new' ? text : from));

/* ---------- sidebar ---------- */
const NAV = [['home', 'Home'], ['studio', 'Studio'], ['history', 'History'], ['library', 'Library'], ['analytics', 'Analytics']];
const meter = () => `<span class="meter ${left() / PLANS[plan()].credits <= 0.2 ? 'low' : ''}"><i style="transform:scaleX(${left() / PLANS[plan()].credits})"></i></span>`;
function sidebar() {
  const a = (page, id, icon, name, n) => `<a href="${link(page, id)}" data-key="s-${page}${id}" ${R.page === page && (page !== 'project' || R.id === (id || 'general')) ? 'aria-current="page"' : ''} ${page === 'project' ? `data-ctx="project" data-id="${id}"` : ''}>${I(icon)}<span>${esc(name)}</span>${n ? `<small>${n.toLocaleString('en')}</small>` : ''}</a>`;
  patch($('bar'), `<div class="brand">${star(17)}<span>PromptPro</span><span class="plan">${plan()}</span>${ib('bar', 'bar', `Hide sidebar (${MOD}\\)`)}</div>
  <button class="seek" data-do="spot">${I('find', 16)}<span>Search</span><kbd>${MOD}K</kbd></button>
  <nav class="side" aria-label="Main">${NAV.map(([k, n]) => a(k, '', k, n, busy() ? 0 : k === 'history' ? past().length : k === 'library' ? prompts().length : 0)).join('')}
  <div class="sh"><h2 style="font:inherit">Projects</h2>${ib('plus', 'newProject', 'New project')}</div>${a('project', 'general', 'context', 'General', notesOf('').length)}${projects().map((p) => a('project', p.id, 'context', p.n, notesOf(p.id).length)).join('')}</nav>
  <div class="foot2">${busy() ? '<div class="cred" role="status" aria-label="Loading credits"><div class="bone"></div><div class="bone"></div></div>' : `<button class="cred" data-go="billing"><span><b>${roll(left())} credits</b>Resets in 12 days</span>${meter()}</button>`}
  <button class="me" data-do="account" aria-haspopup="menu"><span class="face">SB</span><span class="tx"><b>Shreshtha</b></span>${I('updown', 15)}</button></div>`);
}
const TABS = { home: 'Home', history: 'History', library: 'Library', context: 'Context' };
$('nav').innerHTML = Object.entries(TABS).map(([k, v]) => `<button id="t-${k}" data-tab="${k}" class="tb" title="${v}">${I(k, 20)}<span>${v}</span></button>`).join('') + `<i></i><div class="dk" aria-hidden="true">${Object.entries(TABS).map(([k, v]) => `<div class="tb" data-dk="${k}">${I(k, 20)}<span>${v}</span></div>`).join('')}</div>`;
function tabs() {
  const on = { studio: 'home', project: 'context' }[R.page] || (TABS[R.page] ? R.page : ''), n = $('nav'), i = Object.keys(TABS).indexOf(on);
  for (const e of n.querySelectorAll('.tb')) { const is = (e.dataset.tab || e.dataset.dk) === on; e.classList.toggle('on', is); if (e.dataset.tab) e.ariaCurrent = is ? 'page' : null; }
  n.querySelector(':scope>i').hidden = n.querySelector('.dk').hidden = i < 0;
  if (n.clientWidth) n.style.setProperty('--at', `${6 + Math.max(i, 0) * (44 + (n.clientWidth - 12 - 242) / 3)}px`);
}
new ResizeObserver(tabs).observe($('nav'));

/* ---------- pages: each gives a title, toolbar buttons and panes ---------- */
const lists = {}; // what the arrow keys walk through
const row = (page, x, key, title, sub, end, sel, ctx, tail = '') => `<div class="lr ${sel ? 'sel' : ''}" data-key="${key}" data-ctx="${ctx}" data-id="${x.id}"><a href="${link(...page, x.id)}" data-row="${x.id}" ${sel ? 'aria-current="true"' : ''}><span class="tx"><b>${title}</b><small>${sub}</small></span>${end}</a>${tail}</div>`;
const findBar = (k, ph, more = '') => `<div class="lh"><label class="find">${I('find', 16)}<input type="search" data-q="${k}" placeholder="${ph}" aria-label="${ph}" value="${esc(S.q[k])}" autocomplete="off"></label>${more}</div>`;
const wide = () => innerWidth >= 900;

const page = {
  home() {
    const list = past().slice(0, 6), c = calendar(), P = projects();
    return { cls: 'home1', tools: '', title: '', html: `<section class="pn page" data-key="home"><div class="in home"><div class="hi"><h1>${greet()}</h1><p>${empty() ? 'Write a rough prompt. PromptPro makes it clear.' : 'What are you working on?'}</p></div>
      <div>${tell()}<div class="comp"><textarea id="homeT" data-draft maxlength="10000" aria-label="Your prompt" placeholder="Write a rough prompt">${esc(S.draft)}</textarea><div class="cb"><button class="cap" data-do="pickProject" aria-haspopup="menu" aria-label="Project: ${esc(pname(S.project))}. Change project">${I('context', 16)}<span>${esc(pname(S.project))}</span><small>${inUse(S.project).length ? count(inUse(S.project).length, 'note') : 'No notes on'}</small>${I('updown', 13)}</button><button class="cta" data-go="studio">Open in Studio</button></div></div>
      <h2 class="lab">Recent upgrades${list.length ? '<a class="link" href="#history">All</a>' : ''}</h2>${busy() ? `<div class="grp">${bones(5)}</div>` : list.length ? `<div class="grp">${list.map((h) => `<a class="row" href="${link('history', h.id)}" data-key="r${h.id}"><span class="tx"><b>${esc(headline(h))}</b><small>${h.site} · ${ago(h.at)}</small></span>${scoreOf(h)}</a>`).join('')}</div>` : '<div class="grp"><div class="row"><span class="tx wrap"><b>Nothing upgraded yet</b><small>Upgrades from Studio and from your chats show here.</small></span></div></div>'}</div>
      <div>${c || (busy() ? '<h2 class="lab" style="margin-top:0">Activity</h2><div class="grp" style="height:232px"></div>' : `<h2 class="lab" style="margin-top:0">Use it in your chats</h2><div class="grp"><div class="row"><span class="tx wrap"><b>Add the extension</b><small>Upgrades messages in ChatGPT, Claude, Gemini and Grok.</small></span><button class="ghost sm" data-do="store">Get it</button></div></div>`)}
      <h2 class="lab">Projects</h2><div class="grp">${P.map((p) => `<a class="row" href="${link('project', p.id)}" data-key="p${p.id}"><span class="tx"><b>${esc(p.n)}</b><small>${inUse(p.id).length} of ${count(notesOf(p.id).length, 'note')} on</small></span><span class="ico">${I('next', 15)}</span></a>`).join('')}<button class="row" data-do="newProject"><span class="tx"><b>New project</b>${P.length ? '' : '<small>Facts the AI should know, kept together.</small>'}</span><span class="ico">${I('plus', 17)}</span></button></div></div></div></section>` };
  },

  studio() {
    const r = S.result, run = S.run, t = S.draft.trim(), broke = left() < cost(), used = fits(S.project), chars = used.reduce((a, f) => a + f.got, 0), stale = !r || r.key !== recipe(), view = S.view || 'new';
    const blocked = demo === 'expired' ? ['Your session ended.', 'signIn', 'Sign in'] : off() ? ['You are offline. Your text stays here.', 'retry', 'Try again'] : broke ? [`${left() ? `${MODES[S.mode][0]} needs ${count(cost(), 'credit')} and you have ${left()}.` : 'No credits left.'} More on ${dayName(now + 12 * DAY)}.`, 'plans', 'See plans'] : null;
    const button = `<button class="${stale && !blocked ? 'cta' : 'ghost'}" id="upB" data-do="upgrade" ${!t || blocked || run ? 'disabled style="opacity:.45"' : ''}><span>${run ? 'Upgrading' : 'Upgrade'}</span><small style="font-size:13px;font-weight:500;opacity:.62">${count(cost(), 'credit')}</small></button>`;
    const out = run ? `<section class="pn st2 busy" data-key="busy"><div class="heat" id="heat3"></div><p class="say"><span class="sweep" role="status">Upgrading your prompt</span><span class="fact">${HOW[S.strategy][0]}, ${MODES[S.mode][0]}, ${S.tone.toLowerCase()} tone${used.length ? `, ${count(used.length, 'note')}` : ''}</span></p></section>`
      : S.failed ? `<section class="pn st2" data-key="bad"><div class="ph"><h2>Result</h2></div><div class="bad1" role="alert"><h3>This upgrade did not finish</h3><p>The AI model did not answer. Your ${count(cost(), 'credit')} ${cost() === 1 ? 'was' : 'were'} returned, and your prompt is unchanged.</p><button class="ghost sm" data-do="upgrade">Try again</button></div></section>`
      : r ? `<section class="pn st2" data-key="done"><div class="ph"><h2>${stale ? 'Last result' : 'Result'}</h2><small>${count(r.text.length, 'character')}</small></div>${seg('Version', VIEWS, view, 'view')}<div class="paper">${paper(view, r.from, r.text)}</div>${r.used ? `<p class="why" style="margin:0 0 16px">Used ${count(r.used, 'note')} from ${esc(r.project)}.</p>` : ''}<div class="pf" style="margin-top:auto"><button class="${stale ? 'ghost' : 'cta'}" data-do="copyR">${I('copy', 16)}<span>Copy</span></button><button class="ghost" data-do="saveR">${I('save', 16)}<span>Save to Library</span></button></div></section>`
      : `<section class="pn st2" data-key="idle"><div class="ph"><h2>Result</h2></div><div class="mid"><div class="none"><p style="margin:0 auto">Your upgraded prompt shows here, next to the original.</p></div></div></section>`;
    return { cls: 'studio', title: 'Studio', tools: `<div class="gl">${t || r ? ib('plus', 'clearStudio', 'Start a new prompt') : ''}${ib('insp', 'insp', 'Settings for this upgrade', `aria-pressed="${wideInsp() && S.insp}"`)}</div>`,
      html: `<section class="pn st1" data-key="src"><div class="ph"><h2>Your prompt</h2><small id="chars">${S.draft.length.toLocaleString('en')} of 10,000</small></div><textarea class="write" id="studioT" data-draft maxlength="10000" aria-label="Your prompt" placeholder="Write or paste a prompt">${esc(S.draft)}</textarea><div class="pf">${button}${blocked ? `<span class="why warn" style="margin:0;flex:1">${blocked[0]} <button class="link" data-do="${blocked[1]}">${blocked[2]}</button></span>` : `<kbd>${MOD}Enter</kbd>`}</div></section>${out}<aside class="pn insp" data-key="insp" aria-label="Settings for this upgrade">${studioSettings(used, chars)}</aside>` };
  },

  history() {
    const q = S.q.history.trim().toLowerCase(), all = past(); let list = all.filter((h) => (!S.site || h.site === S.site) && (!S.day || midnight(h.at) === S.day) && (h.from + h.text + h.site).toLowerCase().includes(q));
    if (S.sort === 'jump') list = list.filter((h) => h.b).sort((a, b) => b.b - b.a - (a.b - a.a) || b.at - a.at);
    lists.history = list.map((h) => h.id); const h = all.find((x) => String(x.id) === R.id) || (wide() ? list[0] : null); lists.now = h?.id;
    let last = '', out = ''; for (const x of list) { const d = S.sort === 'jump' ? 'Biggest improvement' : day(x.at); if (d !== last) { out += `<h2 class="day" data-key="d-${d}">${d}</h2>`; last = d; } out += row(['history'], x, `h${x.id}`, esc(headline(x)), `${x.site} · ${S.sort === 'jump' ? ago(x.at) : when(x.at)}`, scoreOf(x), h === x, 'history'); }
    const on = S.site || S.sort !== 'new', chips = [S.site && ['site', S.site], S.day && ['day', dayName(S.day)]].filter(Boolean);
    return { cls: 'two-up', title: 'History', sub: busy() || !all.length ? '' : count(list.length, 'upgrade'), open: !!R.id && !!h, tools: h && !busy() ? `<div class="gl">${ib('bin', 'delH', 'Delete')}${ib('more', 'moreH', 'More', 'aria-haspopup="menu"')}</div>` : '',
      html: `<section class="pn list" data-key="hl" aria-label="Upgrades">${tell()}${busy() ? bones(8) : !all.length ? '' : findBar('history', 'Search history', ib('filter', 'filterH', 'Filter and sort', `aria-haspopup="menu" ${on ? 'style="background:#e5e5ea;color:#111"' : ''}`)) + (chips.length ? `<div class="chips" style="margin:4px 4px 0">${chips.map(([k, n]) => `<button class="sm" data-off="${k}" aria-pressed="true" aria-label="Only ${n}. Show all">${n} <span aria-hidden="true">✕</span></button>`).join('')}</div>` : '') + (list.length ? out + `<p class="why" style="text-align:center;margin:16px 0 0">${plan()} keeps ${PLANS[plan()].days} days</p>` : none('find', 'No matches', 'Try other words, or clear the filters.', 'clearQ', 'Clear'))}</section>
      <article class="pn item" data-key="hi-${h?.id || ''}">${busy() ? '<div class="in" style="padding-top:20px"><div class="bone" style="width:60%;height:22px"></div><div class="bone"></div><div class="paper" style="height:180px"></div></div>' : h ? record(h) : `<div class="mid">${!all.length ? none('history', 'No upgrades yet', 'Prompts you upgrade in Studio or in a chat are kept here.', 'toStudio', 'Open Studio') : none('history', 'Choose an upgrade', 'It opens here.')}</div>`}</article>` };
  },

  library() {
    const q = S.q.library.trim().toLowerCase(), all = prompts(), list = all.filter((l) => (l.t + l.b).toLowerCase().includes(q)), isNew = R.id === 'new';
    lists.library = list.map((l) => l.id); const l = isNew ? { id: 'new', t: '', b: '' } : all.find((x) => String(x.id) === R.id) || (wide() ? list[0] : null); lists.now = l?.id;
    return { cls: 'two-up', title: 'Library', sub: busy() || !all.length ? '' : `${all.length} of ${PLANS[plan()].prompts === 'Unlimited' ? 'unlimited' : PLANS[plan()].prompts} prompts`, open: !!R.id && !!l, tools: `<div class="gl">${ib('plus', 'newPrompt', 'New prompt')}${l && !isNew && !busy() ? ib('bin', 'delL', 'Delete') : ''}</div>`,
      html: `<section class="pn list" data-key="ll" aria-label="Saved prompts">${tell()}${busy() ? bones(6) : !all.length && !isNew ? '' : findBar('library', 'Search prompts') + (isNew ? row(['library'], l, 'lnew', esc(edit('l', l).t || 'New prompt'), 'Not saved yet', '', true, '') : '') + (list.length || isNew ? list.map((x) => row(['library'], x, `l${x.id}`, esc(edit('l', x).t), esc(edit('l', x).b), S.edits[`l${x.id}`] ? '<span class="dash" title="Not saved yet"></span>' : '', l === x, 'library')).join('') : none('find', 'No matches', 'No saved prompt has these words.', 'clearQ', 'Clear search'))}</section>
      <article class="pn item" data-key="li-${l?.id || ''}">${busy() ? '' : l ? editor('l', l) : `<div class="mid">${!all.length ? none('library', 'Keep prompts you reuse', 'Save one here, then insert it in any supported chat.', 'newPrompt', 'New prompt') : none('library', 'Choose a prompt', 'It opens here.')}</div>`}</article>` };
  },

  project() {
    const pid = R.id === 'general' ? '' : R.id; if (pid && !projects().some((p) => p.id === pid)) { R.id = 'general'; return page.project(); }
    const all = notesOf(pid), isNew = R.sub === 'new', n = isNew ? { id: 'new', t: '', b: '', p: pid } : all.find((x) => String(x.id) === R.sub) || (wide() ? all[0] : null), name = pname(pid);
    lists.project = all.map((x) => x.id); lists.now = n?.id;
    return { cls: 'two-up', title: name, sub: busy() || !all.length ? '' : `${inUse(pid).length} of ${count(all.length, 'note')} on`, open: !!R.sub && !!n, tools: `<div class="gl">${ib('plus', 'newNote', 'New note')}${n && !isNew && !busy() ? ib('bin', 'delN', 'Delete note') : ''}${pid ? ib('more', 'moreP', 'Project options', 'aria-haspopup="menu"') : ''}</div><div class="gl">${ib('insp', 'insp', 'What the AI gets', `aria-pressed="${wideInsp() && S.insp}"`)}</div>`,
      html: `<section class="pn list" data-key="pl-${pid}" aria-label="Notes">${tell()}${busy() ? bones(4) : (isNew ? row(['project', R.id], n, 'nnew', esc(edit('n', n).t || 'New note'), 'Not saved yet', '', true, '') : '') + all.map((x) => row(['project', R.id], x, `n${x.id}`, esc(edit('n', x).t), esc(edit('n', x).b), S.edits[`n${x.id}`] ? '<span class="dash" title="Not saved yet"></span>' : '', n === x, 'note', sw(x.on, `data-on="${x.id}"`, `Use ${x.t}`))).join('') + (all.length ? `<p class="why" style="margin:14px 12px 0">Studio uses the notes that are on. ${pid ? 'Notes from other places stay out.' : 'Projects never use these.'}</p>` : '')}</section>
      <article class="pn item" data-key="ni-${n?.id || pid}">${busy() ? '' : n ? editor('n', n) : `<div class="mid">${none('context', all.length ? 'Choose a note' : pid ? `Nothing saved for ${esc(name)}` : 'Tell the AI once', all.length ? 'It opens here.' : 'Save facts such as your audience or tech stack, then use them in every upgrade.', all.length ? '' : 'newNote', 'New note')}</div>`}</article>
      <aside class="pn insp" data-key="pinsp" aria-label="What the AI gets"><div>${gets(pid)}</div></aside>` };
  },

  analytics() { return { cls: 'slim0', title: '', tools: '', html: `<section class="pn page" data-key="an"><div class="in">${tell()}<h1 class="pt">Analytics</h1>${analytics()}</div></section>` }; },

  billing() {
    const P = PLANS[plan()], cell = (k) => PN.map((n) => `<td class="${n === plan() ? 'mine' : ''}">${typeof k === 'function' ? k(PLANS[n]) : PLANS[n][k]}</td>`).join('');
    return { cls: '', title: '', tools: '', html: `<section class="pn page" data-key="bi"><div class="in" style="max-width:920px">${tell()}<h1 class="pt">Plans and billing</h1>
      <div class="grp now">${busy() ? '<div class="bone"></div><div class="bone"></div>' : `<div class="t"><h2>${plan()}</h2><span>${P.price ? `$${P.price} a month` : 'No payment'}</span></div><p style="margin:14px 0 0"><b style="font-weight:550">${roll(left())} of ${P.credits.toLocaleString('en')} credits left</b> <span style="color:var(--soft)">New credits on ${dayName(now + 12 * DAY)}</span></p>${meter()}`}</div>
      <h2 class="lab">Compare plans</h2><div class="grp cmpW"><table class="cmpT"><thead><tr><th scope="col"><span class="sr">What you get</span></th>${PN.map((n) => `<th scope="col" class="${n === plan() ? 'mine' : ''}">${n}<b>$${PLANS[n].price}</b><small>${PLANS[n].price ? 'a month' : 'always free'}</small></th>`).join('')}</tr></thead><tbody>
      ${[['Credits a month', (p) => p.credits.toLocaleString('en')], ['AI modes', 'modes'], ['Saved prompts', 'prompts'], ['Context notes', 'notes'], ['History', (p) => `${p.days} days`], ['Score charts', 'score']].map(([n, k]) => `<tr><th scope="row">${n}</th>${cell(k)}</tr>`).join('')}</tbody><tfoot><tr><td></td>${PN.map((n, i) => `<td class="${n === plan() ? 'mine' : ''}">${n === plan() ? '<span style="color:var(--soft);font-size:14px">Your plan</span>' : `<button class="${i > top() && i === top() + 1 ? 'cta' : 'ghost'} sm" data-do="buy" data-plan="${n}">${i > top() ? 'Get' : 'Change to'} ${n}</button>`}</td>`).join('')}</tr></tfoot></table></div>
      <p class="why">One credit is one Quick upgrade. Advanced uses 5, Max uses 10.</p>
      <h2 class="lab">Payment</h2><div class="grp"><button class="row" data-do="whop"><span class="tx"><b>Payment method and invoices</b><small>Opens Whop, where your payments are handled</small></span><span class="ico">${I('out')}</span></button></div></div></section>` };
  },

  settings() {
    const s = S.set, P = (k, t, d, dis) => `<button class="row" role="switch" aria-checked="${s[k]}" data-set="${k}" ${dis ? 'disabled style="opacity:.45"' : ''}><span class="tx wrap"><b>${t}</b><small>${d}</small></span>${SW}</button>`, V = (k, t) => `<button class="row" data-pick="${k}" aria-haspopup="menu"><span class="tx"><b>${t}</b></span><span class="val">${s[k]}${I('updown', 15)}</span></button>`;
    return { cls: '', title: '', tools: '', html: `<section class="pn page slim" data-key="se"><div class="in">${tell()}<h1 class="pt">Settings</h1>
      <p class="saved" role="status">${S.saved === 'busy' ? `${Parts.ring('busy', 16)}Saving` : S.saved ? (demo === 'noext' ? 'Saved in this browser. Add the extension to use it in your chats.' : `${Parts.ring('ok', 16)}Saved in your extension`) : demo === 'noext' ? 'The extension is not in this browser. Changes are kept here until you add it.' : 'Changes apply to the extension at once.'}</p>
      <div class="grp">${P('enabled', 'PromptPro in your chats', 'Shows the PromptPro button in ChatGPT, Claude, Gemini and Grok.')}</div>
      <h2 class="lab">New upgrades start with</h2><div class="grp">${V('strategy', 'Strategy')}${V('tone', 'Tone')}</div>
      <h2 class="lab">Writing</h2><div class="grp">${P('auto', 'Autocomplete', 'Suggests words as you type. Free AI models may keep this text and train on it.')}${P('fluff', 'No filler', 'Removes words that add nothing.')}${P('tokens', 'Low token mode', 'Keeps upgraded prompts short.')}</div>
      <h2 class="lab">In chats</h2><div class="grp">${P('site', 'Remember each site', 'Keeps a separate strategy and tone for each AI site.')}</div>
      <h2 class="lab">Account</h2><div class="grp"><button class="row" data-do="clerk"><span class="tx"><b>Name, email and password</b></span><span class="ico">${I('next', 16)}</span></button><button class="row" data-go="billing"><span class="tx"><b>Plan</b></span><span class="val">${plan()}${I('next', 16)}</span></button><button class="row red" data-do="signOut"><span class="tx"><b>Sign out</b></span></button></div></div></section>` };
  },

  help() {
    const q = S.q.help.trim().toLowerCase(), list = HELP.filter(([a, b]) => (a + b).toLowerCase().includes(q));
    return { cls: '', title: '', tools: '', html: `<section class="pn page slim" data-key="he"><div class="in"><h1 class="pt">Help</h1>${findBar('help', 'Search help')}
      <div class="grp qa" style="margin-top:12px">${list.map(([a, b], i) => `<button class="row" data-ask="${esc(a)}" data-key="q${a}" aria-expanded="${!!S.ask[a]}"><span class="tx wrap"><b style="white-space:normal">${a}</b></span><span class="ico turn">${I('down')}</span></button><div class="fold ${S.ask[a] ? 'open' : ''}" data-key="a${a}"><div ${S.ask[a] ? '' : 'inert'}><p>${b}</p></div></div>`).join('') || none('find', 'No answer found', 'Try one or two other words.', 'clearQ', 'Clear search')}</div>
      ${q ? '' : `<h2 class="lab">Keyboard</h2><div class="grp">${[['Search everything', `${MOD}K`], ['Find in this list', '/'], ['Upgrade in Studio', `${MOD}Enter`], ['Hide or show the sidebar', `${MOD}\\`], ['Next or previous item', '↑ ↓'], ['Delete an item, with undo', 'Delete']].map(([a, b]) => `<div class="keys"><span>${a}</span><kbd>${b}</kbd></div>`).join('')}</div>`}
      <h2 class="lab">Still stuck</h2><div class="grp"><button class="row" data-do="support"><span class="tx"><b>Write to us</b><small>Address to be decided</small></span><span class="ico">${I('out')}</span></button></div></div></section>` };
  }
};
const HELP = [
  ['What does an upgrade do?', 'It rewrites your rough prompt so an AI understands it better: what you want, for whom, and in what form. It does not answer the prompt.'],
  ['What does a credit pay for?', 'One Quick upgrade uses 1 credit, Advanced uses 5 and Max uses 10. The button always shows the cost before you press it.'],
  ['When do I get new credits?', 'Once a month. The date is at the bottom of the sidebar and under Plans and billing.'],
  ['What is a project?', 'A place for facts that belong together, such as a client or a product. An upgrade uses only the notes of the project you choose. General notes are separate.'],
  ['How much of my notes does the AI get?', 'Up to 10 notes, 4,000 characters from each and 12,000 in all. A project page shows exactly what is sent.'],
  ['Why did my upgrade fail?', 'Usually the AI model did not answer in time. Your prompt stays as it was. Studio tells you whether credits were used.'],
  ['Do my settings reach the extension?', 'Yes, if the extension is in this browser. Settings says so after each change.']
];
const greet = () => { const h = new Date().getHours(); return `${h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening'}, Shreshtha.`; };
const wideInsp = () => innerWidth >= 1100;

/* ---------- pieces ---------- */
function record(h) {
  const v = S.view || 'new', saved = S.library.some((l) => l.b === h.text);
  return `<div class="in"><h2 class="title">${esc(headline(h))}</h2><p class="meta">${h.site} · ${h.how} · ${date(h.at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>${h.b ? `<div class="jump"><span>${h.a}</span>${I('next', 18)}<b>${h.b}</b><small>prompt score</small></div>` : '<div style="height:16px"></div>'}
  ${seg('Version', VIEWS, v, 'view')}<div class="paper">${paper(v, h.from, h.text)}</div></div><div class="foot"><div><button class="cta" data-do="copyH">${I('copy', 16)}<span>Copy</span></button><button class="ghost" data-do="saveH" ${saved ? 'disabled style="opacity:.55"' : ''}>${I('save', 16)}<span>${saved ? 'In your Library' : 'Save to Library'}</span></button><button class="ghost" data-do="openH">${I('studio', 16)}<span>Open in Studio</span></button></div></div>`;
}
const edit = (kind, x) => S.edits[kind + x.id] || x;
function editor(kind, x) {
  const e = edit(kind, x), dirty = !!S.edits[kind + x.id] || x.id === 'new', note = kind === 'n', b = blanks(e.b);
  return `<form class="ed in" data-kind="${kind}" data-id="${x.id}"><input name="t" maxlength="200" autocomplete="off" placeholder="${note ? 'Title, such as Brand voice' : 'Title'}" aria-label="Title" value="${esc(e.t)}"><p class="meta">${note ? `In ${esc(pname(x.p))}${x.src ? ` · Saved from ${x.src}, ${ago(x.at)}` : ''}` : x.id === 'new' ? 'New prompt' : 'Saved prompt'} · <span data-n>${count(e.b.length, 'character')}</span></p><textarea class="write" name="b" maxlength="20000" aria-label="${note ? 'Note' : 'Prompt'}" placeholder="${note ? 'Short sentences. No jargon.' : 'Write the prompt. Put words to fill in between {{ and }}.'}">${esc(e.b)}</textarea>${b.length ? `<p class="blanks">To fill in each time: ${b.map((n) => `<em class="blank">${esc(n)}</em>`).join(' ')}</p>` : ''}
  <div class="foot"><div>${dirty ? `<button class="cta" ${e.t.trim() && e.b.trim() ? '' : 'disabled'}>Save ${note ? 'note' : 'prompt'}</button><button type="button" class="ghost" data-do="undoEdit">Cancel</button>` : note ? '' : `<button type="button" class="cta" data-do="copyL">${I('copy', 16)}<span>Copy</span></button><button type="button" class="ghost" data-do="openL">${I('studio', 16)}<span>Open in Studio</span></button>`}</div></div></form>`;
}
const pie = (k, warn) => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style="stroke-width:3"><circle cx="12" cy="12" r="9" stroke="#ffffff24"/><circle cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${Math.max(k * 100, 1)} 100" stroke="${warn ? 'var(--warn)' : 'var(--ink)'}"/></svg>`;
function gets(pid) {
  const f = fits(pid), n = f.reduce((a, x) => a + x.got, 0), cut = f.some((x) => x.cut), A = [0.95, 0.6, 0.4, 0.28, 0.2];
  if (!f.length) return '<h2 class="lab">What the AI gets</h2><p style="color:var(--soft);margin:0 2px">Nothing yet. Turn on a note and it shows here, word for word.</p>';
  return `<h2 class="lab">What the AI gets</h2><div class="paper gets" tabindex="0" aria-label="Text sent with an upgrade">${esc([`Context: ${pname(pid)}`, ...f.map((x) => `${x.n.t}\n${x.n.b.slice(0, x.got)}`)].join('\n\n'))}</div>
  <div class="fits"><div class="hd">${pie(n / FITS.all, cut)}<span class="tx wrap"><b>${n.toLocaleString('en')} of ${FITS.all.toLocaleString('en')} characters</b><small>The most an upgrade reads</small></span></div><div class="bar4" style="--t:1">${f.map((x, i) => `<i style="width:${x.got / FITS.all * 100}%;opacity:${A[i % 5]}"></i>`).join('')}</div><ul>${f.map((x, i) => `<li><i style="opacity:${A[i % 5]}"></i><span>${esc(x.n.t)}</span><small>${x.cut ? `First ${x.got.toLocaleString('en')} of ${x.n.b.length.toLocaleString('en')}` : x.got.toLocaleString('en')}</small></li>`).join('')}</ul>${cut ? '<p class="why warn" style="margin:8px 0 0">One note is too long. Shorten it, or split it in two.</p>' : ''}</div>`;
}
function studioSettings(used, chars) {
  const N = notesOf(S.project), m = MODES[S.mode];
  return `<h2 class="lab">Notes</h2><div class="grp"><button class="row" data-do="pickProject" aria-haspopup="menu"><span class="tx"><b>${esc(pname(S.project))}</b><small>${used.length ? `${count(used.length, 'note')}, ${chars.toLocaleString('en')} characters` : 'No notes on'}</small></span><span class="ico">${I('updown', 15)}</span></button>${N.map((x) => `<button class="row" role="switch" aria-checked="${x.on}" data-on="${x.id}" data-key="sn${x.id}"><span class="tx"><b>${esc(x.t)}</b></span>${SW}</button>`).join('')}</div>
  <h2 class="lab">Strategy</h2>${seg('Strategy', Object.entries(HOW).map(([k, v]) => [k, v[0], v[2]]), S.strategy, 'strategy', 'tall')}<p class="why" style="margin-left:4px">${HOW[S.strategy][1]}</p>
  <h2 class="lab">AI mode</h2><div class="grp"><div class="modes"><button class="modeT" id="modeT" data-do="modes" aria-haspopup="menu" aria-label="AI mode: ${m[0]}, ${count(m[1], 'credit')}. Choose from a list"><b data-swap id="modeN">${m[0]}</b><span data-swap id="modeC">${count(m[1], 'credit')}</span>${I('next', 15)}</button>
  <div class="track" id="track" data-key="track-${plan()}" role="slider" tabindex="0" aria-label="AI mode" aria-valuemin="0" aria-valuemax="2" style="--x:${MK.indexOf(S.mode) / 2}"><div class="stops" aria-hidden="true">${MK.map((k, i) => `<span class="${i > top() ? 'off' : ''}">${MODES[k][2]}${i > top() ? '<small>🔒</small>' : ''}</span>`).join('')}</div><div class="fill" aria-hidden="true"><div class="stops">${MK.map((k) => `<span>${MODES[k][2]}</span>`).join('')}</div></div><span class="knob" aria-hidden="true"><span>${m[2]}</span></span></div></div></div>
  <h2 class="lab">Writing</h2><div class="grp"><button class="row" data-do="tone" aria-haspopup="menu"><span class="tx"><b>Tone</b></span><span class="val">${S.tone}${I('updown', 15)}</span></button><button class="row" role="switch" aria-checked="${S.fluff}" data-flip="fluff"><span class="tx"><b>No filler</b></span>${SW}</button><button class="row" role="switch" aria-checked="${S.tokens}" data-flip="tokens"><span class="tx"><b>Low token mode</b></span>${SW}</button></div>`;
}
function mode() {
  const el = $('track'); if (!el) return; const name = (i) => MODES[MK[i]];
  if (!el.own) mode.on = Parts.slider(el, { stops: MK.map((k) => MODES[k][2]), now: () => MK.indexOf(S.mode), last: top,
    show(i) { Parts.swap($('modeN'), name(i)[0]); Parts.swap($('modeC'), i > top() ? `needs ${needs(i)}` : count(name(i)[1], 'credit')); }, change(i) { S.mode = MK[i]; draw(); }, locked: (i) => needPlan(MK[i]), hint: (i) => { $('live').textContent = `${name(i)[0]} needs the ${needs(i)} plan`; } });
  const i = MK.indexOf(S.mode); el.ariaValueNow = i; el.ariaValueText = `${name(i)[0]}, ${count(name(i)[1], 'credit')}`; mode.on.sync();
}
const needPlan = (k) => { const [n, c] = MODES[k], P = needs(MK.indexOf(k)); sheet(`${n} needs ${P}`, `<p style="color:var(--soft)">${n} uses a stronger AI model and costs ${c} credits per upgrade. ${P} includes it, with ${PLANS[P].credits.toLocaleString('en')} credits a month.</p><div class="two"><button class="ghost" data-do="close">Not now</button><button class="cta" data-do="plans">See plans</button></div>`); };

/** The panel's activity squares. Pressing a day opens it in History. */
function calendar() {
  if (busy()) return ''; const list = past(), days = PLANS[plan()].days, by = {}, t0 = new Date(midnight(now)), dow = (t0.getDay() + 6) % 7, at = (i) => +new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - dow - 84 + i);
  for (const h of list) by[midnight(h.at)] = (by[midnight(h.at)] || 0) + 1;
  const most = Math.max(1, ...Object.values(by)), shown = list.filter((h) => h.at >= at(0)).length; let cells = '', months = '', free = 0, was = '', lastDay = 0;
  for (let i = 0; i < 91; i++) if (by[at(i)]) lastDay = i;
  for (let i = 0; i < 91; i++) {
    const t = at(i), n = by[t] || 0, col = Math.floor(i / 7), gone = (+t0 - t) / DAY >= days - 0.1, none = t > now || gone;
    if (!(i % 7)) { const m = date(t, { month: 'short' }); if (m !== was && col >= free && col < 12 && new Date(at(i + 7)).getMonth() === new Date(t).getMonth()) { months += `<span style="grid-column:${col + 1}">${m}</span>`; free = col + 2; } was = m; }
    const s = `style="--a:${gone && days < 90 ? 0.03 : none ? 0 : [0.07, 0.26, 0.48, 0.72, 0.95][Math.ceil(n / most * 4)]}"`;
    cells += n && !none ? `<button ${s} data-day="${t}" tabindex="${i === lastDay ? 0 : -1}" title="${dayName(t, 'long')}, ${count(n, 'upgrade')}" aria-label="${dayName(t, 'long')}, ${count(n, 'upgrade')}"></button>` : `<span ${s}></span>`;
  }
  return shown ? `<h2 class="lab" style="margin-top:0">Activity</h2><section class="grp cal" id="cal" aria-label="Activity"><p class="hd"><b>${shown}</b> upgrades in ${days < 90 ? `${days} days` : '13 weeks'}</p><div class="mo" aria-hidden="true">${months}</div><div class="gd" role="group" aria-label="Upgrades by day. Arrow keys move between days.">${cells}</div><p class="ft"><span>${days < 90 ? `${plan()} keeps ${days} days` : 'Press a day'}</span><span aria-hidden="true">Less</span>${[0.07, 0.26, 0.48, 0.72, 0.95].map((a) => `<i style="--a:${a}"></i>`).join('')}<span aria-hidden="true">More</span></p></section>` : '';
}

/* ---------- analytics ---------- */
const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']], est = (h) => (h.how === 'Elaborate' ? 5 : 1);
const mean = (l, k) => { const s = l.filter((h) => h.b); return s.length ? Math.round(s.reduce((a, h) => a + h[k], 0) / s.length) : null; };
function analytics() {
  const D = S.range, keep = PLANS[plan()].days, all = past(), end = midnight(now) + DAY, cut = (from, to) => all.filter((h) => h.at >= end - from * DAY && h.at < end - to * DAY), cur = cut(D, 0), prev = cut(D * 2, D), can = keep >= D * 2, cmp = S.cmp && can;
  const top1 = `<div class="arow">${seg('Time range', RANGES, D, 'range')}<button class="cmp" role="switch" aria-checked="${cmp}" data-do="cmp" ${can ? '' : 'disabled style="opacity:.55"'}><span>${can ? `Compare with the ${D} days before` : 'No earlier period kept'}</span>${SW}</button></div>`;
  if (busy()) return `${top1}<div class="grp kpi" role="status" aria-label="Loading">${'<div><div class="bone"></div><div class="bone"></div></div>'.repeat(4)}</div><div class="chs"><div class="ch full" style="height:280px"></div><div class="ch" style="height:240px"></div><div class="ch" style="height:240px"></div></div>`;
  if (!cur.length) return top1 + `<div style="padding:60px 0">${none('analytics', D < 365 && all.length ? 'No upgrades in this period' : 'Nothing to count yet', 'Upgrade a prompt and it shows here.', 'toStudio', 'Open Studio')}</div>`;
  const days = (l) => new Set(l.map((h) => midnight(h.at))).size, sum = (l) => l.reduce((a, h) => a + est(h), 0), was = (a, b) => (cmp ? `<small>${b === null ? '' : a === b ? 'Same as before' : `${b.toLocaleString('en')} before`}</small>` : ''), locked = plan() === 'Free';
  const step = D <= 30 ? 1 : D === 90 ? 7 : 30, N = Math.ceil(D / step), part = (l, off) => Array.from({ length: N }, (_, i) => { const to = end - off * DAY - (N - 1 - i) * step * DAY, from = Math.max(to - step * DAY, end - (off + D) * DAY); return { from, to: to - DAY, l: l.filter((h) => h.at >= from && h.at < to) }; }), now1 = part(cur, 0), before = cmp ? part(prev, D) : null;
  const lab = (b) => (step === 1 ? dayName(b.from) : `${dayName(b.from)} to ${dayName(b.to)}`), split = (k) => Object.entries(cur.reduce((o, h) => ({ ...o, [h[k]]: (o[h[k]] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const card = (id, title, legend, plot, table, full) => `<section class="ch ${full ? 'full' : ''}" data-key="c-${id}"><header><h2>${title}</h2>${S.table[id] ? '' : legend}<button class="ghost sm" data-table="${id}" aria-pressed="${!!S.table[id]}">${S.table[id] ? 'Chart' : 'Table'}</button></header>${S.table[id] ? `<div class="scr" tabindex="0" role="region" aria-label="${title}, table">${table}</div>` : plot}</section>`;
  const T = (head, rows) => `<table class="tbl"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
  const hb = (l) => { const m = l[0]?.[1] || 1; return `<div class="hb">${l.map(([n, v]) => `<span>${n}</span><i style="width:${v / m * 100}%"></i><b>${v} <span style="color:var(--soft);font-weight:400">${Math.round(v / cur.length * 100)}%</span></b>`).join('')}</div>`; };
  const pts = now1.map((b) => ({ n: lab(b), a: mean(b.l, 'a'), b: mean(b.l, 'b') }));
  return `${top1}<div class="grp kpi"><div><small>Upgrades</small><b>${roll(cur.length)}</b>${was(cur.length, prev.length)}</div><div><small>Credits, estimated</small><b>${roll(sum(cur))}</b>${was(sum(cur), sum(prev))}</div><div><small>Average score</small><b><s>${mean(cur, 'a') ?? '–'} to</s> ${mean(cur, 'b') ?? '–'}</b>${was(mean(cur, 'b'), mean(prev, 'b'))}</div><div><small>Active days</small><b>${roll(days(cur))} <s>of ${D}</s></b>${was(days(cur), days(prev))}</div></div>${D > keep ? `<p class="why">${plan()} keeps ${keep} days, so older upgrades are not counted.</p>` : ''}
  <div class="chs">${card('up', step === 1 ? 'Upgrades by day' : step === 7 ? 'Upgrades by week' : 'Upgrades by month', cmp ? `<span class="lgd"><span><i style="--c:#d1d1d6"></i>This period</span><span><i style="--c:#76767b"></i>Before</span></span>` : '', bars(now1, before, lab), T(cmp ? ['Date', 'This period', 'Before'] : ['Date', 'Upgrades'], now1.map((b, i) => [lab(b), b.l.length, ...(cmp ? [before[i].l.length] : [])])), true)}
  ${locked ? `<section class="ch full" data-key="c-lock"><header><h2>Prompt score</h2></header><p style="color:var(--soft);margin:0 0 12px">See how much each upgrade improves your prompts over time. Included in Plus and Ultra.</p><button class="ghost sm" data-do="plans">See plans</button></section>` : card('sc', 'Prompt score', '<span class="lgd"><span><i class="ln" style="--c:#30d158"></i>After</span><span><i class="ln" style="--c:#aeaeb2"></i>Before</span></span>', lines(pts), T(['Date', 'Before', 'After'], pts.filter((p) => p.b).map((p) => [p.n, p.a, p.b])), true)}
  ${card('si', 'Where you use it', '', hb(split('site')), T(['Site', 'Upgrades'], split('site')))}${card('st', 'Strategies', '', hb(split('how')), T(['Strategy', 'Upgrades'], split('how')))}</div>`;
}
const nice = (m) => { const s = [1, 2, 5, 10, 20, 25, 50, 100, 200].find((x) => m / x <= 4) || 500; return { s, t: Math.max(s, Math.ceil(m / s) * s) }; };
const VW = () => Math.max(300, Math.min(1056, ($('main').clientWidth || 1000) - 64) - 32);
function bars(a, b, lab) {
  const W = VW(), Hh = 220, x0 = 28, y0 = Hh - 24, { s, t } = nice(Math.max(1, ...a.map((x) => x.l.length), ...(b || []).map((x) => x.l.length))), slot = (W - x0) / a.length, y = (v) => y0 - v / t * (y0 - 8), w = Math.min(24, slot * (b ? 0.36 : 0.62)), every = Math.ceil(a.length / (W / 74));
  const bar = (x, v, c) => (v ? `<path class="m" fill="${c}" d="M${x} ${y0}V${Math.min(y(v) + 4, y0)}q0-4 4-4h${Math.max(w - 8, 0)}q4 0 4 4V${y0}z"/>` : '');
  return `<svg class="plot" viewBox="0 0 ${W} ${Hh}" height="${Hh}" role="group" aria-label="Bar chart. Arrow keys move between bars.">${Array.from({ length: t / s + 1 }, (_, i) => `<line class="g" x1="${x0}" x2="${W}" y1="${y(i * s)}" y2="${y(i * s)}"/><text x="${x0 - 8}" y="${y(i * s) + 4}" text-anchor="end">${i * s}</text>`).join('')}${a.map((d, i) => { const x = x0 + slot * i + (slot - (b ? w * 2 + 2 : w)) / 2, n = d.l.length, p = b?.[i].l.length; return `${b ? bar(x, p, '#76767b') : ''}${bar(b ? x + w + 2 : x, n, '#d1d1d6')}${(a.length - 1 - i) % every ? '' : `<text x="${Math.min(W - 18, x0 + slot * (i + 0.5))}" y="${Hh - 4}" text-anchor="middle">${dayName(d.from)}</text>`}<rect class="h" x="${x0 + slot * i}" y="0" width="${slot}" height="${y0}" tabindex="${i === a.length - 1 ? 0 : -1}" role="img" aria-label="${lab(d)}: ${count(n, 'upgrade')}${b ? `, ${p} before` : ''}" data-tip="${count(n, 'upgrade')}|${lab(d)}${b ? `, ${p} before` : ''}"/>`; }).join('')}</svg>`;
}
function lines(p) {
  const W = VW(), Hh = 220, x0 = 28, y0 = Hh - 24, x = (i) => x0 + 8 + (W - x0 - 16) * (p.length > 1 ? i / (p.length - 1) : 0.5), y = (v) => y0 - v / 100 * (y0 - 8), every = Math.ceil(p.length / (W / 74)), has = p.map((d, i) => [d, i]).filter(([d]) => d.b);
  const path = (k, c) => `<path class="l" stroke="${c}" d="${has.map(([d, i], n) => `${n ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[k]).toFixed(1)}`).join('')}"/>${has.length ? `<circle cx="${x(has.at(-1)[1])}" cy="${y(has.at(-1)[0][k])}" r="5" fill="${c}" style="stroke:#1c1c1e;stroke-width:2"/>` : ''}`;
  return `<svg class="plot" viewBox="0 0 ${W} ${Hh}" height="${Hh}" role="group" aria-label="Line chart of average score before and after. Arrow keys move between dates.">${[0, 25, 50, 75, 100].map((v) => `<line class="g" x1="${x0}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${x0 - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}${path('a', '#aeaeb2')}${path('b', '#30d158')}${p.map((d, i) => ((p.length - 1 - i) % every ? '' : `<text x="${Math.min(W - 18, x(i))}" y="${Hh - 4}" text-anchor="middle">${d.n.split(' to ')[0]}</text>`)).join('')}${has.map(([d, i], n) => { const l = n ? (x(has[n - 1][1]) + x(i)) / 2 : x0, r = n < has.length - 1 ? (x(has[n + 1][1]) + x(i)) / 2 : W; return `<rect class="h" x="${l}" y="0" width="${r - l}" height="${y0}" tabindex="${n === has.length - 1 ? 0 : -1}" role="img" aria-label="${d.n}: ${d.a} before, ${d.b} after" data-tip="${d.a} to ${d.b}|${d.n}"/>`; }).join('')}</svg>`;
}
{
  const tip = (e) => { const r = e.target.closest?.('[data-tip]'), box = $('body').querySelector('.tip'); if (!r) { if (e.type !== 'focusin') box?.remove(); return; } const c = r.closest('.ch'), [a, b] = r.dataset.tip.split('|'), t = box?.parentNode === c ? box : document.createElement('div'); if (box && box !== t) box.remove(); t.className = 'tip'; t.innerHTML = `<b>${a}</b><small>${b}</small>`; c.append(t); const R1 = r.getBoundingClientRect(), C = c.getBoundingClientRect(); t.style.transform = `translate(${Math.max(8, Math.min(C.width - t.offsetWidth - 8, R1.left - C.left + R1.width / 2 - t.offsetWidth / 2))}px,48px)`; };
  $('body').addEventListener('pointerover', tip); $('body').addEventListener('focusin', tip); $('body').addEventListener('pointerleave', () => $('body').querySelector('.tip')?.remove());
}

/* ---------- drawing ---------- */
const spots = {}; let shown = '';
function draw() {
  $('body').querySelector('.tip')?.remove();
  const p = page[R.page](), b = $('body'), place = R.page + (R.page === 'project' ? R.id : '');
  for (const x of b.querySelectorAll('.pn')) spots[x.dataset.key] = x.scrollTop;
  if (place !== shown) { b.innerHTML = ''; b.html = ''; }
  b.className = `body ${p.cls} ${S.insp ? '' : 'noinsp'} ${p.open ? 'open' : ''}`; $('main').classList.toggle('open-item', !!p.open);
  patch(b, p.html); if (place !== shown) for (const x of b.querySelectorAll('.pn')) x.scrollTop = spots[x.dataset.key] || 0;
  patch($('tool'), `<button class="ib show" data-do="bar" aria-label="Show sidebar" title="Show sidebar">${I('bar')}</button><button class="ib back" data-do="backList" aria-label="Back to the list">${I('back', 20)}</button><div class="tt">${p.title ? `<h1>${esc(p.title)}</h1>${p.sub ? `<small>${p.sub}</small>` : ''}` : ''}</div>${p.tools}<button class="only" data-do="account" aria-haspopup="menu" aria-label="Your account"><span class="face s">SB</span></button>`);
  document.title = `${p.title || { home: 'Home', analytics: 'Analytics', billing: 'Plans and billing', settings: 'Settings', help: 'Help' }[R.page]} · PromptPro prototype`;
  sidebar(); tabs(); mode(); edge(); $('sky').hidden = R.page !== 'home';
  if (place !== shown) { shown = place; b.animate && Parts.move(b, [{ opacity: 0 }, { opacity: 1 }], 160); }
  heat();
}
function edge() { const ps = [...$('body').querySelectorAll('.pn')], y = Math.max(0, ...ps.map((p) => (p.offsetParent ? p.scrollTop : 0)), $('body').scrollTop); $('main').classList.toggle('clear', y < 4 && !['studio', 'history', 'library', 'project'].includes(R.page)); const s = $('sky').firstElementChild; $('sky').style.transform = R.page === 'home' ? `translateY(${-y}px)` : ''; if (s) heat(); }
$('body').addEventListener('scroll', edge, { capture: true, passive: true });
function route() { const [p, id = '', sub = ''] = location.hash.slice(1).split('/'); const was = R; R = { page: page[p] ? p : 'home', id: decodeURIComponent(id), sub }; if (p === 'trends') { R.page = 'analytics'; S.cmp = true; } if (R.page === 'project' && !R.id) R.id = 'general'; if (was.page !== R.page || was.id !== R.id) S.view = 'new'; if (R.page === 'project') S.project = R.id === 'general' ? '' : R.id; close(false); draw(); }
addEventListener('hashchange', route); addEventListener('popstate', route); { let w = innerWidth; addEventListener('resize', () => { if (w !== innerWidth) { w = innerWidth; draw(); } }); }

/* ---------- sheet, toast, search ---------- */
let opener, toastT;
const layer = () => { const on = !$('sheet').inert || !$('spot').inert; for (const x of ['bar', 'main', 'nav']) $(x).inert = on; $('veil').hidden = !on; };
function sheet(title, html) { if ($('sheet').inert && $('spot').inert) opener = document.activeElement; $('spot').inert = true; $('sheet').innerHTML = `<div class="bar"><h2 id="sheetT">${title}</h2><button class="rd" style="width:32px;height:32px" data-do="close" aria-label="Close">${I('x', 16)}</button></div><div>${html}</div>`; $('sheet').inert = false; layer(); ($('sheet').querySelector('input') || $('sheet')).focus({ preventScroll: true }); }
function close(back = true) { if ($('sheet').inert && $('spot').inert) return; $('sheet').inert = $('spot').inert = true; layer(); if (back && opener?.isConnected) opener.focus({ preventScroll: true }); }
function toast(text, undo, bad) { clearTimeout(toastT); $('toast').innerHTML = `${undo ? '' : bad ? Parts.ring('bad', 18) : I('ok', 17)}<span>${esc(text)}</span>${undo ? '<button data-do="undo">Undo</button>' : ''}`; $('toast').hidden = false; toast.undo = undo; toastT = setTimeout(() => { $('toast').hidden = true; }, undo ? 6000 : 2400); }
for (const [e, f] of [['pointerenter', () => clearTimeout(toastT)], ['focusin', () => clearTimeout(toastT)], ['pointerleave', () => { toastT = setTimeout(() => { $('toast').hidden = true; }, 2400); }]]) $('toast').addEventListener(e, f);
let hits = [], at = 0;
function spot() { if (!$('spot').inert) return close(); Parts.shut(false, true); if ($('sheet').inert) opener = document.activeElement; $('sheet').inert = true; $('spot').inert = false; layer(); $('spotQ').value = ''; search(); $('spotQ').focus(); }
function search() {
  const q = $('spotQ').value.trim().toLowerCase(), ok = (s) => s.toLowerCase().includes(q), G = [];
  const pages = [...NAV.map(([k, n]) => [n, k, k]), ['Plans and billing', 'billing', 'card'], ['Settings', 'settings', 'gear'], ['Help', 'help', 'help']].map(([n, k, i]) => ({ n, i, run: () => go(k) }));
  const acts = [['New prompt', 'plus', () => go('library', 'new')], ['New note', 'plus', () => act.newNote()], ['New project', 'plus', () => act.newProject()]].map(([n, i, run]) => ({ n, i, run }));
  const add = (t, l, n) => { l = l.filter((x) => ok(x.n + ' ' + (x.more || ''))).slice(0, n); if (l.length) G.push([t, l]); };
  add('Go to', q ? pages : pages.slice(0, 5), 8); add('Projects', [{ id: 'general', n: 'General' }, ...projects()].map((p) => ({ n: p.n, i: 'context', run: () => go('project', p.id) })), 4);
  if (q) { add('Notes', empty() ? [] : S.notes.map((n) => ({ n: n.t, s: pname(n.p), more: n.b.slice(0, 400), i: 'context', run: () => go('project', n.p || 'general', n.id) })), 4); add('Prompts', prompts().map((l) => ({ n: l.t, more: l.b, i: 'library', run: () => go('library', l.id) })), 4); add('History', past().map((h) => ({ n: headline(h), s: ago(h.at), more: h.text, i: 'history', run: () => go('history', h.id) })), 5); }
  add('Do', acts, 3); hits = G.flatMap((g) => g[1]); at = 0; let i = 0;
  $('spotR').innerHTML = G.map(([t, l]) => `<h3>${t}</h3>${l.map((x) => `<div role="option" id="o${i}" data-hit="${i}" aria-selected="${!i++}">${I(x.i)}<span class="tx"><b>${esc(x.n)}</b></span>${x.s ? `<small>${esc(x.s)}</small>` : ''}</div>`).join('')}`).join('') || '<p>No matches</p>'; if (hits.length) $('spotQ').setAttribute('aria-activedescendant', 'o0'); else $('spotQ').removeAttribute('aria-activedescendant');
}
const point = (i) => { at = (i + hits.length) % hits.length; for (const o of $('spotR').querySelectorAll('[data-hit]')) o.ariaSelected = +o.dataset.hit === at; $('spotQ').setAttribute('aria-activedescendant', `o${at}`); $(`o${at}`)?.scrollIntoView({ block: 'nearest' }); };
const pick = () => { const h = hits[at]; if (!h) return; close(); h.run(); };
$('spotQ').addEventListener('input', search);
$('spotQ').addEventListener('keydown', (e) => { if (!hits.length) return; if (e.key === 'ArrowDown') { e.preventDefault(); point(at + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); point(at - 1); } else if (e.key === 'Enter') { e.preventDefault(); pick(); } });
$('spotR').addEventListener('pointermove', (e) => { const o = e.target.closest('[data-hit]'); if (o && +o.dataset.hit !== at) point(+o.dataset.hit); });
$('spotR').addEventListener('click', (e) => { const o = e.target.closest('[data-hit]'); if (o) { at = +o.dataset.hit; pick(); } });
$('veil').addEventListener('click', () => close());

/* ---------- doing things ---------- */
async function copy(text, b) { try { await navigator.clipboard.writeText(text); } catch { return toast("Couldn't copy. Select the text instead.", null, true); } if (b?.isConnected) Parts.flash(b, 'Copied'); else toast('Copied'); }
function remove(list, id, label) { const i = S[list].findIndex((x) => x.id === id), x = S[list][i], k = { history: 'history', library: 'library', notes: 'project' }[list], ids = lists[k] || [], n = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1]; if (!x) return; S[list].splice(i, 1); delete S.edits[(list === 'notes' ? 'n' : 'l') + id];
  const on = String(k === 'project' ? R.sub : R.id) === String(id); if (on) go(k, ...(k === 'project' ? [R.id] : []), ...(n !== undefined && wide() ? [n] : [])); else draw(); toast(label, () => { S[list].splice(i, 0, x); draw(); }); }
const recipe = () => JSON.stringify([S.draft.trim(), S.strategy, S.mode, S.tone, S.fluff, S.tokens, S.project, inUse(S.project).map((n) => n.id + n.b)]);
function rewrite(t) {
  const known = S.history.find((h) => h.from === t); let out = known ? known.text : `${t[0].toUpperCase() + t.slice(1).replace(/[.\s]+$/, '')}.\n\nSay who it is for, what it must include and how long it should be.`;
  if (S.strategy === 'concise') out = out.split('\n\n').slice(0, 2).join('\n\n'); if (S.strategy === 'elaborate') out += '\n\nBefore you write, list what is still unclear. After you write, check the result against each point above.'; if (S.strategy === 'role') out = `You are an experienced specialist in this field.\n\n${out}`; return out;
}
async function upgrade() {
  const t = S.draft.trim(); if (!t || S.run || off() || demo === 'expired' || left() < cost()) return; if (R.page !== 'studio') return go('studio');
  const me = S.run = {}, c = cost(), key = recipe(), used = fits(S.project).length, from = S.draft; S.failed = false; draw(); spark(); await wait(Parts.calm.matches ? 900 : 2400); if (S.run !== me) return; dim(); S.run = null;
  if (demo === 'fail') S.failed = true; else { const text = rewrite(t); S.credits -= c; S.result = { from, text, key, used, project: pname(S.project) }; S.view = 'new'; S.history.unshift({ id: ++uid, site: 'Studio', at: Date.now(), how: HOW[S.strategy][0], from, text }); $('live').textContent = 'Upgraded prompt ready'; }
  draw();
}
const toStudio = (t) => { S.draft = t; S.result = null; S.failed = false; go('studio'); };
const cur = () => S.history.find((h) => String(h.id) === String(lists.now)), curL = () => S.library.find((l) => String(l.id) === String(lists.now));
const saveTo = (t, b) => { if (S.library.some((l) => l.b === b)) return toast('Already in your Library'); S.library.unshift({ id: ++uid, t, b }); draw(); toast('Saved to Library', () => { S.library.shift(); draw(); }); };
const menu = (b, rows, o) => Parts.menu($('win'), b, rows, o);
const act = {
  bar() { $('win').classList.toggle('wide'); const w = $('win').classList.contains('wide'); $('bar').inert = w; setTimeout(() => { draw(); if (w) $('tool').querySelector('.show').focus({ preventScroll: true }); }, Parts.calm.matches ? 0 : 290); },
  insp() { if (wideInsp()) { S.insp = !S.insp; return draw(); } if (R.page === 'project') sheet('What the AI gets', gets(S.project).replace(/<h2.*?<\/h2>/, '')); else { sheet('This upgrade', ''); redoSheet(); } },
  spot, close: () => close(), undo() { const f = toast.undo; $('toast').hidden = true; f?.(); }, plans() { close(false); go('billing'); }, toStudio: () => go('studio'), upgrade,
  backList() { go(R.page, ...(R.page === 'project' ? [R.id] : [])); }, signIn() { $('dState').value = demo = ''; draw(); toast('Signed in again'); }, async retry(b) { Parts.state(b, 'busy', 'Trying'); await wait(900); $('dState').value = demo = ''; b.isConnected; $('body').innerHTML = ''; $('body').html = ''; draw(); toast('Up to date'); },
  account(b, keys) { menu(b, [{ label: 'Settings', icon: I('gear'), run: () => go('settings') }, { label: 'Plans and billing', icon: I('card'), run: () => go('billing') }, ...(innerWidth < 768 ? [{ label: 'Studio', icon: I('studio'), run: () => go('studio') }, { label: 'Analytics', icon: I('analytics'), run: () => go('analytics') }, { label: 'Search', icon: I('find'), run: spot }] : []), { label: 'Help', icon: I('help'), run: () => go('help') }, { label: 'Sign out', icon: I('leave'), line: true, run: () => act.signOut() }], { label: 'Account', keys }); },
  signOut: () => toast('Signs you out. Not part of the prototype.'), store: () => toast('Opens the Chrome Web Store in a new tab'), whop: () => toast('Opens Whop in a new tab'), buy: (b) => toast(`Opens checkout for ${b.dataset.plan} in a new tab`), clerk: () => toast('Opens your account details'), support: () => toast('Needs an address first'),
  pickProject(b, keys) { menu(b, [['', 'General'], ...projects().map((p) => [p.id, p.n])].map(([id, n]) => ({ label: n, hint: count(notesOf(id).length, 'note'), on: S.project === id, run: () => { S.project = id; draw(); redoSheet(); } })), { label: 'Project', keys }); },
  tone(b, keys) { menu(b, TONES.map((t) => ({ label: t, on: t === S.tone, run: () => { S.tone = t; draw(); redoSheet(); } })), { label: 'Tone', keys }); },
  modes(b, keys) { menu(b, MK.map((k, i) => ({ label: MODES[k][0], sub: MODES[k][3], icon: `<span class="emo">${MODES[k][2]}</span>`, hint: i > top() ? `${needs(i)} 🔒` : count(MODES[k][1], 'credit'), on: k === S.mode, run: () => { if (i > top()) return needPlan(k); S.mode = k; draw(); redoSheet(); } })), { label: 'AI mode', keys }); },
  clearStudio() { const old = [S.draft, S.result]; S.draft = ''; S.result = null; S.failed = false; $('studioT').value = ''; draw(); $('studioT').focus(); if (old[0]) toast('Started a new prompt', () => { [S.draft, S.result] = old; if ($('studioT')) $('studioT').value = S.draft; draw(); }); },
  copyR: (b) => copy(S.view === 'old' ? S.result.from : S.result.text, b), saveR: () => saveTo(headline(S.result).slice(0, 60), S.result.text),
  copyH: (b) => copy(S.view === 'old' ? cur().from : cur().text, b), saveH: () => saveTo(headline(cur()).slice(0, 60), cur().text), openH: () => toStudio(cur().from), delH: () => remove('history', cur().id, 'Upgrade deleted'),
  moreH(b, keys) { menu(b, [{ label: 'Copy original', icon: I('copy'), run: () => copy(cur().from) }, { label: 'Clear history', icon: I('bin'), red: true, line: true, run: () => sheet('Clear all history?', `<p style="color:var(--soft)">This deletes ${count(past().length, 'upgrade')} here and in your extension. It cannot be undone. Saved prompts stay.</p><div class="two"><button class="ghost" data-do="close">Keep history</button><button class="ghost red" data-do="clearH">Clear history</button></div>`) }], { label: 'History', keys }); },
  clearH() { S.history = []; close(false); go('history'); draw(); toast('History cleared'); },
  filterH(b, keys) { menu(b, [{ label: 'Newest first', on: S.sort === 'new', run: () => { S.sort = 'new'; draw(); } }, { label: 'Biggest improvement', on: S.sort === 'jump', run: () => { S.sort = 'jump'; draw(); } }, ...['', 'ChatGPT', 'Claude', 'Gemini', 'Grok', 'Studio'].map((s, i) => ({ label: s || 'Every site', line: !i, on: S.site === s, run: () => { S.site = s; draw(); } }))], { label: 'Filter and sort', keys }); },
  clearQ() { S.q[R.page] = ''; S.site = ''; S.day = 0; const i = $('body').querySelector('[data-q]'); if (i) i.value = ''; draw(); i?.focus(); },
  newPrompt() { if (plan() === 'Free' && S.library.length >= 25) return; go('library', 'new'); $('body').querySelector('.ed input')?.focus(); setTimeout(() => $('body').querySelector('.ed input')?.focus(), 30); },
  copyL: (b) => copy(curL().b, b), openL: () => toStudio(curL().b), delL: () => remove('library', curL().id, 'Prompt deleted'),
  newNote() { const p = S.project || 'general'; if (plan() === 'Free' && S.notes.length >= 5 && !empty()) return sheet('Free keeps 5 notes', '<p style="color:var(--soft)">You have 5 or more. Delete one, or get Plus for 50 notes.</p><div class="two"><button class="ghost" data-do="close">Not now</button><button class="cta" data-do="plans">See plans</button></div>'); go('project', p, 'new'); setTimeout(() => $('body').querySelector('.ed input')?.focus(), 30); },
  delN: () => remove('notes', +lists.now || lists.now, 'Note deleted'),
  undoEdit() { const f = $('body').querySelector('.ed'), { kind, id } = f.dataset; delete S.edits[kind + id]; if (id === 'new') return act.backList(); const x = (kind === 'n' ? S.notes : S.library).find((y) => String(y.id) === id); f.t.value = x.t; f.b.value = x.b; draw(); },
  newProject: () => sheet('New project', '<form data-form="project"><div class="grp"><label class="fld"><span>Name</span><input name="n" required maxlength="60" autocomplete="off" placeholder="Acme website"></label></div><button class="cta wide">Create project</button></form>'),
  moreP(b, keys, id = S.project) { menu(b, [{ label: 'Rename project', icon: I('pen'), run: () => sheet('Rename project', `<form data-form="rename" data-id="${id}"><div class="grp"><label class="fld"><span>Name</span><input name="n" required maxlength="60" autocomplete="off" value="${esc(pname(id))}"></label></div><button class="cta wide">Save name</button></form>`) }, { label: 'Delete project', icon: I('bin'), red: true, line: true, run: () => sheet(`Delete ${esc(pname(id))}?`, `<p style="color:var(--soft)">Its ${count(notesOf(id).length, 'note')} ${notesOf(id).length === 1 ? 'is' : 'are'} deleted too. This cannot be undone.</p><div class="two"><button class="ghost" data-do="close">Keep project</button><button class="ghost red" data-do="delP" data-id="${id}">Delete project</button></div>`) }], { label: 'Project', keys, at: moreP.at }); },
  delP(b) { const { id } = b.dataset, n = pname(id); S.projects = S.projects.filter((p) => p.id !== id); S.notes = S.notes.filter((x) => x.p !== id); S.project = ''; close(false); go('project', 'general'); toast(`${n} deleted`); },
  cmp() { S.cmp = !S.cmp; draw(); }
};
const moreP = {};
/** The inspector on a narrow window is the same thing in a sheet. */
function redoSheet() { if ($('sheet').inert || !$('sheetT') || $('sheetT').textContent !== 'This upgrade') return; const u = fits(S.project), el = $('sheet').children[1]; const own = document.querySelector('.pn.insp #track'); if (own) document.querySelector('.pn.insp').innerHTML = ''; el.innerHTML = studioSettings(u, u.reduce((a, f) => a + f.got, 0)); mode(); }

async function saveSet(k, v) { S.set[k] = v; const me = S.saved = 'busy'; draw(); saveSet.n = (saveSet.n || 0) + 1; const n = saveSet.n; await wait(350); if (n === saveSet.n && me) { S.saved = true; draw(); } }
$('win').addEventListener('click', (e) => {
  const b = e.target.closest('button,a'); if (!b || b.closest('.menu,.spot,[role=slider]')) return; const d = b.dataset, keys = e.detail === 0;
  if (b.matches('a[href^="#"]') && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); const l = b.getAttribute('href'); if (location.hash !== l) history.pushState(null, '', l); route(); } else if (d.do) act[d.do]?.(b, keys); else if (d.go) { close(false); go(d.go); } else if (d.tab) go(d.tab === 'context' ? 'project' : d.tab, ...(d.tab === 'context' ? [S.project || 'general'] : []));
  else if (d.view) { S.view = d.view; draw(); } else if (d.strategy) { S.strategy = d.strategy; draw(); redoSheet(); } else if (d.on) { const n = S.notes.find((x) => x.id === +d.on); n.on = !n.on; draw(); redoSheet(); } else if (d.flip) { S[d.flip] = !S[d.flip]; draw(); redoSheet(); }
  else if (d.off) { S[d.off] = d.off === 'day' ? 0 : ''; draw(); } else if (d.day) { S.day = +d.day; S.site = ''; S.q.history = ''; go('history'); } else if (d.range) { S.range = +d.range; draw(); } else if (d.table) { S.table[d.table] = !S.table[d.table]; draw(); }
  else if (d.set) saveSet(d.set, !S.set[d.set]); else if (d.pick) menu(b, (d.pick === 'tone' ? ['None', ...TONES.filter((t) => /Pro|Cas|Dir|Cre/.test(t))] : ['Enhance', 'Elaborate', 'Concise']).map((t) => ({ label: t, on: S.set[d.pick] === t, run: () => saveSet(d.pick, t) })), { label: d.pick, keys }); else if (d.ask) { S.ask[d.ask] = !S.ask[d.ask]; draw(); }
});
$('win').addEventListener('input', (e) => {
  const x = e.target; if ('draft' in x.dataset) { S.draft = x.value; draw(); } else if (x.dataset.q) { S.q[x.dataset.q] = x.value; draw(); }
  const f = x.closest('.ed'); if (f) { const { kind, id } = f.dataset, o = (kind === 'n' ? S.notes : S.library).find((y) => String(y.id) === id), v = { t: f.t.value, b: f.b.value }; if (o && o.t === v.t && o.b === v.b) delete S.edits[kind + id]; else S.edits[kind + id] = v; draw(); }
});
$('win').addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target; if (f.matches('.ed')) { const { kind, id } = f.dataset, v = { t: f.t.value.trim(), b: f.b.value.trim() }, list = kind === 'n' ? S.notes : S.library; if (!v.t || !v.b) return; delete S.edits[kind + id]; let to = id; if (id === 'new') { to = ++uid; list.unshift({ id: to, ...v, ...(kind === 'n' ? { p: S.project, on: true } : {}) }); if (empty()) { demo = ''; $('dState').value = ''; } } else Object.assign(list.find((y) => String(y.id) === id), v); if (kind === 'n') go('project', R.id, to); else go('library', to); return toast('Saved'); }
  const n = f.n.value.trim(); if (!n) return; if (f.dataset.form === 'rename') { S.projects.find((p) => p.id === f.dataset.id).n = n; close(); draw(); } else { const id = `p${++uid}`; if (empty()) { demo = ''; $('dState').value = ''; } S.projects.push({ id, n }); close(false); go('project', id); }
});
$('win').addEventListener('contextmenu', (e) => {
  const x = e.target.closest('[data-ctx]'); if (!x || !x.dataset.ctx || x.closest('.pn.item')) return; const { ctx, id } = x.dataset, a = x.querySelector('a') || x, o = { at: { x: e.clientX, y: e.clientY } }; if (ctx === 'project' && id === 'general') return; e.preventDefault();
  if (ctx === 'project') { moreP.at = o.at; act.moreP(a, false, id); moreP.at = undefined; return; }
  const h = S.history.find((y) => y.id === +id), l = S.library.find((y) => y.id === +id), n = S.notes.find((y) => y.id === +id);
  menu(a, ctx === 'history' ? [{ label: 'Copy', icon: I('copy'), run: () => copy(h.text) }, { label: 'Save to Library', icon: I('save'), run: () => saveTo(headline(h).slice(0, 60), h.text) }, { label: 'Open in Studio', icon: I('studio'), run: () => toStudio(h.from) }, { label: 'Delete', icon: I('bin'), red: true, line: true, run: () => remove('history', h.id, 'Upgrade deleted') }]
    : ctx === 'library' ? [{ label: 'Copy', icon: I('copy'), run: () => copy(l.b) }, { label: 'Open in Studio', icon: I('studio'), run: () => toStudio(l.b) }, { label: 'Delete', icon: I('bin'), red: true, line: true, run: () => remove('library', l.id, 'Prompt deleted') }]
    : [{ label: n.on ? 'Turn off' : 'Turn on', icon: I('ok'), run: () => { n.on = !n.on; draw(); } }, { label: 'Copy', icon: I('copy'), run: () => copy(n.b) }, { label: 'Delete', icon: I('bin'), red: true, line: true, run: () => remove('notes', n.id, 'Note deleted') }], { label: 'Actions', ...o });
});
addEventListener('keydown', (e) => {
  const k = e.key, mod = e.ctrlKey || e.metaKey, t = e.target, typing = t.matches?.('input,textarea,select');
  if (mod && k.toLowerCase() === 'k') { e.preventDefault(); return spot(); } if (mod && k === '\\') { e.preventDefault(); return act.bar(); }
  if (k === 'Escape') { if (!$('sheet').inert || !$('spot').inert) return close(); if (t.dataset?.q && t.value) { t.value = ''; S.q[t.dataset.q] = ''; draw(); } return; }
  if (!$('sheet').inert || !$('spot').inert) { if (k === 'Tab') { const box = $('sheet').inert ? $('spot') : $('sheet'), f = [...box.querySelectorAll('button,input,[tabindex="0"]')].filter((x) => !x.disabled && x.tabIndex >= 0), a = document.activeElement; if (e.shiftKey ? a === f[0] || a === box : a === f.at(-1)) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); } } if (!t.closest?.('[role=radiogroup]')) return; }
  if (mod && k === 'Enter' && 'draft' in (t.dataset || {})) { e.preventDefault(); return R.page === 'home' ? go('studio') : upgrade(); }
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[k], g = t.closest?.('[role=radiogroup]');
  if (g && step) { e.preventDefault(); const all = [...g.querySelectorAll('button')], i = (all.indexOf(t) + step + all.length) % all.length, where = [...document.querySelectorAll('[role=radiogroup]')].indexOf(g); all[i].focus(); all[i].click(); [...document.querySelectorAll('[role=radiogroup]')][where]?.querySelectorAll('button')[i]?.focus(); return; }
  const cell = t.closest?.('[data-day],.plot .h'); if (cell && step) { e.preventDefault(); const all = [...cell.parentNode.querySelectorAll('[data-day],.h')], n = all[Math.max(0, Math.min(all.length - 1, all.indexOf(cell) + step))]; cell.setAttribute('tabindex', -1); n.setAttribute('tabindex', 0); return n.focus(); }
  if (mod || e.altKey || typing) return; if (k === '/') { const q = $('body').querySelector('[data-q]'); if (q) { e.preventDefault(); q.focus(); } return; }
  const inList = t.closest?.('.pn.list') || t === document.body; if (!inList) return;
  if (k === 'Delete' && lists.now && ['history', 'library', 'project'].includes(R.page)) { e.preventDefault(); return ({ history: act.delH, library: act.delL, project: act.delN })[R.page](); }
  if ((k === 'ArrowDown' || k === 'ArrowUp') && lists[R.page]?.length) { e.preventDefault(); const l = lists[R.page], i = l.indexOf(lists.now), n = l[Math.max(0, Math.min(l.length - 1, i + step))]; go(R.page, ...(R.page === 'project' ? [R.id] : []), n); setTimeout(() => { const r = $('body').querySelector(`[data-row="${n}"]`); r?.focus({ preventScroll: true }); r?.closest('.lr').scrollIntoView({ block: 'nearest' }); }, 0); }
});

/* ---------- the star: same settings as the panel and web/src/components/home/WorkspaceHero.tsx ---------- */
let makeHeat; const mounts = {}, calm = Parts.calm;
function spark() { if (makeHeat && $('heat3')) { mounts.busy = makeHeat($('heat3'), 1.5, 0, 0, 2000); mounts.busy.setSpeed(calm.matches ? 0 : 1.5); $('heat3').own = true; } }
function dim() { mounts.busy?.dispose(); mounts.busy = null; }
function heat() { mounts.hero?.setSpeed(!document.hidden && !calm.matches && R.page === 'home' && !$('sky').hidden && $('main').classList.contains('clear') ? 0.25 : 0); }
document.addEventListener('visibilitychange', heat); calm.addEventListener('change', heat);
(async () => {
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0A0A0A"/><path d="M16 4C16 13 21 16 28 16C21 16 16 19 16 28C16 19 11 16 4 16C11 16 16 13 16 4Z" fill="#FFFFFF"/></svg>');
  const { blob } = await Paper.toProcessedHeatmap(icon), img = new Image(); img.src = URL.createObjectURL(blob); await img.decode();
  const c = Paper.getShaderColorFromString; makeHeat = (el, scale, x, y, frame) => { const d = document.createElement('div'); el.append(d); return new Paper.ShaderMount(d, Paper.heatmapFragmentShader, { u_image: img, u_contour: 1, u_angle: 90, u_noise: 1, u_innerGlow: 0.75, u_outerGlow: 0.25, u_colorBack: c('#080808'), u_colors: [c('#ffffff'), c('#000000')], u_colorsCount: 2, u_fit: Paper.ShaderFitOptions.contain, u_offsetX: x, u_offsetY: y, u_originX: 0.5, u_originY: 0.5, u_rotation: 0, u_scale: scale, u_worldHeight: 0, u_worldWidth: 0 }, undefined, 0, frame, 1, 1.5e6, ['u_image']); };
  const was = $('sky').hidden; $('sky').hidden = false; mounts.hero = makeHeat($('sky'), 2.1, 0.2, 0.05, 3500); $('sky').hidden = was; heat();
})().catch((e) => console.warn('No heatmap here:', e.message));

$('dState').onchange = (e) => { demo = e.target.value; const page0 = R.page; S = { ...fresh(), range: S.range }; if (demo === 'empty') { S.draft = ''; S.project = ''; } dim(); Parts.shut(false, true); $('toast').hidden = true; close(false); shown = ''; if (page0 === 'project') location.hash = demo === 'empty' ? '#project/general' : '#project/p1'; draw(); };
const asked = new URLSearchParams(location.search); if (asked.get('state')) { $('dState').value = demo = asked.get('state'); if (demo === 'empty') { S.draft = ''; S.project = ''; } }
route();
}
