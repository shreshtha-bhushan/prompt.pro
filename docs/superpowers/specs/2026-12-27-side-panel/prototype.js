{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const I = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${{
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  history: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  library: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  context: '<path d="M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>',
  down: '<path d="m7 9.500 5 5 5-5"/>', updown: '<path d="m7.500 9.500 4.500-4.500 4.500 4.500M7.500 14.500l4.500 4.500 4.500-4.500"/>', next: '<path d="m9.500 6 6 6-6 6"/>', back: '<path d="m14.500 6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', again: '<path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300L20 9.500M20 4v5.500h-5.500"/>', x: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>', ok: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5.500" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18.500" cy="12" r="1.600"/></g>',
  copy: '<rect x="8.500" y="8.500" width="12" height="12" rx="3"/><path d="M5 15.500A2 2 0 0 1 3.500 13.500v-7a3 3 0 0 1 3-3h7a2 2 0 0 1 2 1.500"/>', save: '<path d="M6.500 4h11v16L12 16l-5.500 4z"/>', saved: '<path fill="currentColor" d="M6.500 4h11v16L12 16l-5.500 4z"/>',
  person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5.5 19.500c.8-3.500 3.300-5 6.500-5s5.700 1.500 6.500 5"/>',
  bin: '<path d="M4 6.500h16M9 6.500V4h6v2.500M6.500 6.500 7.500 20h9l1-13.500"/>', pen: '<path d="m5 19 1-4L16.500 4.500l3 3L9 18z"/>', lock: '<rect x="5.500" y="11" width="13" height="9" rx="2.500"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>', out: '<path d="M8 16 17 7M9.500 7H17v7.500"/>'
}[n]}</svg>`;

const SW = '<span class="sw"><span class="sw-b"></span><span class="sw-t"><i></i></span></span>';
const H = 36e5, now = Date.now();
const made = {}, date = (t, o) => (made[JSON.stringify(o)] ??= new Intl.DateTimeFormat('en-GB', o)).format(t); // making a formatter is slow, using one is not
const { patch, roll } = Parts, wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Older sample upgrades, the same ones every time, so that groups, search and the activity squares have something true to show. */
const TOPICS = ['write a cold email to a dentist', 'explain vector databases to a designer', 'turn these notes into a project brief', 'name ideas for a budgeting app', 'compare three crm tools for a small team', 'fix the tone of this apology email', 'outline a talk about remote work', 'write a sql query for weekly active users', 'plan content for the next two weeks', 'summarise this contract in plain english', 'write a job post for a frontend developer', 'five interview questions for a sales lead'];
const older = () => {
  const out = []; let x = 7; const next = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let d = 5; d < 91; d++) {
    const t = new Date(now); t.setDate(t.getDate() - d); const rest = [0, 6].includes(t.getDay());
    for (let k = Math.floor(next() ** 1.7 * (rest ? 2.2 : 5)); k > 0; k--) { const from = TOPICS[Math.floor(next() * TOPICS.length)], a = 38 + Math.floor(next() * 26); t.setHours(18 - k * 2, Math.floor(next() * 60)); out.push({ id: 1000 + out.length, site: ['ChatGPT', 'ChatGPT', 'Claude', 'Gemini', 'Grok'][Math.floor(next() * 5)], at: +t, how: ['Enhance', 'Concise', 'Elaborate'][Math.floor(next() * 3)], a, b: 84 + Math.floor(next() * 11), from, text: `${from[0].toUpperCase() + from.slice(1)}.\n\nSay who it is for, what it must include and how long it should be.` }); }
  }
  return out;
};
const BRIEF = 'Harbor Studio designs and builds kitchens for families in older houses. '+'Visits come first, then a fixed price, then a drawing the client can change twice. We never quote by phone. '.repeat(48).trim();
const fresh = () => ({
  tab: 'home', draft: 'write landing page copy for my scheduling tool', strategy: 'enhance', tone: 'Professional', ai: true, mode: 'quick', project: 'p1', added: null, credits: 342, q: { history: '', library: '', day: 0 }, synced: now - 4 * 6e4,
  prefs: { auto: true, fluff: false, tokens: false, site: true, badge: true, stats: true, sound: false },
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
    { id: 5, p: 'p1', t: 'Launch date', b: 'Launch is in March. No discounts before then.', on: false, from: 'ChatGPT', at: now - 26 * H },
    { id: 3, p: 'p2', t: 'Site rules', b: 'No stock photos. Prices include tax.', on: true },
    { id: 6, p: 'p2', t: 'Client brief', b: BRIEF, on: true },
    { id: 4, p: '', t: 'Brand tone', b: 'Confident, professional and conversational.', on: false }]
});
let later = false;
const RULES = [['No more than 60 words a section', true], ['Never say “cheap” or “best”', false, 'The <span class="hit">best</span> way to book patients'], ['No emojis', true]];
let S = fresh(), demo = '', site = 'ChatGPT', uid = 5000, toastT, opener = [], pageKind = null;

const HOW = { enhance: ['Enhance', 'Clearer, with better structure.', '🚀'], elaborate: ['Elaborate', 'Adds detail, steps and examples.', '📝'], concise: ['Concise', 'Says the same in fewer words.', '⚡'] };
const MODES = { quick: ['Quick', 1, '⚡', 'Fast, for daily use'], advanced: ['Advanced', 5, '🚀', 'Slower, thinks more'], max: ['Max', 10, '👑', 'Our strongest model'] }, MK = Object.keys(MODES);
const PLANS = { Free: { price: 0, credits: 50, modes: 'Quick', prompts: '25', notes: '5', days: 30 }, Plus: { price: 10, credits: 500, modes: 'Quick, Advanced', prompts: '250', notes: '50', days: 90 }, Ultra: { price: 25, credits: 2000, modes: 'Quick, Advanced, Max', prompts: 'Unlimited', notes: 'Unlimited', days: 365 } };
const plan = () => (demo === 'free' ? 'Free' : demo === 'ultra' ? 'Ultra' : 'Plus');
const top = () => Object.keys(PLANS).indexOf(plan()), needs = (i) => Object.keys(PLANS)[i], locked = (m) => MK.indexOf(m) > top();
const left = () => (demo === 'low' ? 0 : S.credits);
const ai = () => S.ai && !guest() && demo !== 'offline';
const cost = () => (ai() && demo !== 'expired' ? MODES[S.mode][1] : 0);
const TONES = ['Professional', 'Casual', 'Humorous', 'Formal', 'Academic', 'Creative', 'Technical', 'Direct'];
const GO = '<span class="go" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 32 32"><path d="M16 2C16 12 21 16 30 16 21 16 16 20 16 30 16 20 11 16 2 16 11 16 16 12 16 2Z"/></svg></span>';
const project = () => S.projects.find((p) => p.id === S.project);
const pname = () => project()?.n || 'General';
const notes = () => (demo === 'empty' ? [] : S.notes);
const inUse = () => notes().filter((n) => n.on && n.p === S.project);
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const key = () => JSON.stringify([S.project, inUse()]);
const greet = () => { const h = new Date().getHours(); return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening'; };
const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : date(t, { day: 'numeric', month: 'short' }); };
const day = (t) => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 8 ? 'Previous 7 days' : d < 31 ? 'Previous 30 days' : date(t, { month: 'long' }); };
const when = (t) => (day(t) === 'Yesterday' ? date(t, { hour: '2-digit', minute: '2-digit' }) : ago(t));
const guest = () => demo === 'guest';
const dayName = (t, w) => date(t, { weekday: w, day: 'numeric', month: w ? 'long' : 'short' }), midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
const past = () => (demo === 'empty' ? [] : S.history.filter((h) => midnight(now) - midnight(h.at) < PLANS[plan()].days * 864e5));
/** What an upgrade reads of the notes that are on: at most 10 notes, 4,000 characters each, 12,000 in all (CONTEXT_MAX_* in the service worker). */
const FITS = { notes: 10, each: 4000, all: 12000 };
const fits = () => { let room = FITS.all; return inUse().map((n, i) => { const got = i < FITS.notes ? Math.min(n.b.length, FITS.each, room) : 0; room -= got; return { n, got, cut: got < n.b.length }; }); };
const tooLong = () => { const c = fits().filter((f) => f.cut), out = c.filter((f) => !f.got).length; return c.length ? `${count(c.length, 'note')} ${c.length === 1 ? 'is' : 'are'} too long for an upgrade, so it uses ${out === c.length ? 'none of the text' : `the first ${FITS.each.toLocaleString('en')} characters`}.` : ''; };
const tell = () => (demo === 'expired' ? '<div class="tell" role="status"><span>Your session ended. Everything on this device is still here.</span><button class="ghost sm" data-do="signInNow">Sign in</button></div>' : demo === 'offline' ? '<div class="tell" role="status"><span>Couldn’t reach your account. This is what is saved on this device.</span><button class="ghost sm" data-do="retry">Try again</button></div>' : '');
const bones = (n) => `<div class="grp" style="margin-top:16px" role="status" aria-label="Loading">${'<div class="row"><div class="tx"><div class="bone"></div><div class="bone"></div></div></div>'.repeat(n)}</div>`;
const headline = (h) => { const l = h.from.split('\n')[0]; return l[0].toUpperCase() + l.slice(1); };
const sw = (on, attrs, label) => `<button role="switch" aria-checked="${!!on}" ${attrs} aria-label="${esc(label)}">${SW}</button>`;
const BIN = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path class="lid" d="M4 6.500h16M9 6.500V4h6v2.500"/><path d="M6.500 6.500 7.500 20h9l1-13.500M10.500 11v5M13.500 11v5"/></svg>';
const SEND = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><g class="arrow"><path class="shaft" pathLength="1" d="M7.500 16.500 17 7"/><path class="tip" d="M9.500 7H17v7.500"/></g></svg>';
const sides = () => `<div class="sides" inert><button class="sact l" data-kind="insert">${SEND}<span>Insert</span></button><button class="sact r" data-kind="delete">${BIN}<span>Delete</span></button></div>`;
const none = (icon, h, p, act, label) => `<div class="none">${I(icon, 34)}<h2>${h}</h2><p>${p}</p>${act ? `<button class="cta sm" data-do="${act}">${label}</button>` : ''}</div>`;
const score = (t) => { const h = S.history.find((x) => x.b && (x.text === t || x.from === t)); if (h) return h.text === t ? h.b : h.a; if (t === 'write landing page copy for my scheduling tool') return 59; return Math.min(74, 22 + t.trim().split(/\s+/).length * 4); };
const blanks = (t) => [...new Set([...t.matchAll(/\{\{\s*([^{}]{1,40}?)\s*\}\}/g)].map((m) => m[1]))];
const show = (t) => esc(t).replace(/\{\{\s*([^{}]{1,40}?)\s*\}\}/g, (m, n) => `<em class="blank">${n}</em>`);
const attached = () => [`Context: ${pname()}`, ...inUse().map((n) => `${n.t}\n${n.b}`), '---'].join('\n\n');
const insertable = () => (site ? '' : 'disabled');

/* ---------- screens ---------- */
/** The message in the open chat, with the two things people do to it: add context and upgrade. */
function card() {
  if (demo === 'loading') return bones(2);
  if (!site) return `<div class="card msgc"><h2>Open a chat to start</h2><div class="grp" style="margin:10px -14px -14px;border-radius:0 0 20px 20px">${['ChatGPT', 'Claude', 'Gemini', 'Grok'].map((s) => `<button class="row" data-site="${s}"><span class="tx"><b>${s}</b></span><span class="ico">${I('out', 18)}</span></button>`).join('')}</div></div>`;
  const t = S.draft.trim(), n = inUse().length, same = S.added !== null && S.added === key(), c = cost(), broke = ai() && left() < c;
  const plus = same ? ['remove', 'Remove notes from your message', I('ok', 18)] : S.added !== null && n ? ['add', 'Update the notes in your message', I('again', 17)] : n ? ['add', `Add ${count(n, 'note')} to your message`, I('plus', 18)] : ['toContext', 'Choose notes', I('next', 16)];
  return `<section class="card msgc" aria-label="Your message"><div class="mh"><h2>Your message</h2>${t && S.prefs.badge ? `<span class="score">Score <b style="color:${score(t) >= 80 ? 'var(--ok)' : 'var(--ink)'}">${score(t)}</b></span>` : ''}</div>
    <p class="draft ${t ? '' : 'no'}">${t ? esc(t) : `Write in ${site} and your message shows here.`}</p>
    <div class="caps"><button data-do="projects" aria-haspopup="dialog" aria-label="Project: ${esc(pname())}. Change project">${I('context', 17)}<span>${esc(pname())}</span>${I('updown', 14)}</button><small>${n ? count(n, 'note') : 'No notes on'}</small><button data-key="plus" data-do="${plus[0]}" id="plusBtn" class="${same ? 'in' : ''}" aria-label="${plus[1]}" title="${plus[1]}">${plus[2]}</button></div>
    ${demo === 'expired' ? `<button class="cta wide" data-do="signInNow">Sign in to upgrade</button><p class="why">Your session ended. <button class="link" data-do="basic">Use the basic rewrite</button></p>` : broke ? `<button class="ghost wide" data-do="ai">Use the basic rewrite</button><p class="why warn">${left() ? `${MODES[S.mode][0]} needs ${count(c, 'credit')} and you have ${left()}.` : 'No credits left.'} More on ${dayName(now + 12 * 864e5)}. <button class="link" data-do="plans">See plans</button></p>` : `<button class="cta wide" data-do="upgrade" ${t ? '' : 'disabled'}><span>Upgrade</span>${c ? `<small>${roll(c)} credit${c === 1 ? '' : 's'}</small>` : '<small>Free, on this device</small>'}</button>`}${S.first ? `<p class="tip"><span>${t ? 'Press Upgrade. Your message changes only when you say so.' : `Write anything in ${site}. No idea?`}</span><button class="link" data-do="${t ? 'tipOff' : 'example'}">${t ? 'Hide tip' : 'Use an example'}</button></p>` : ''}</section>`;
}
const draw = {
  home() {
    const low = demo === 'low', wait = demo === 'loading', off = demo === 'offline', i = Object.keys(HOW).indexOf(S.strategy), P = PLANS[plan()], on = ai(), m = MODES[S.mode];
    const say = [greet() + (guest() ? '.' : ','), guest() ? '' : 'Shreshtha.'];
    if (!draw.said) { $('hiA').innerHTML = Parts.rise(say[0]); $('hi').innerHTML = say[1] && Parts.rise(say[1], 2); } else if (draw.said !== say.join()) { $('hiA').textContent = say[0]; $('hi').textContent = say[1]; } draw.said = say.join();
    $('status').innerHTML = off ? '<span class="dot no"></span>Offline. Basic rewrites still work.' : site ? `<span class="dot"></span>Ready in ${site}` : '<span class="dot no"></span>No supported chat in this tab';
    patch($('homeB'), `${card()}
    <h2 class="lab" id="hS">Strategy</h2>
    <div class="seg tall" role="radiogroup" aria-labelledby="hS" style="--i:${i}">${Object.entries(HOW).map(([k, v]) => `<button role="radio" aria-checked="${k === S.strategy}" tabindex="${k === S.strategy ? 0 : -1}" data-strategy="${k}"><span class="emo" aria-hidden="true">${v[2]}</span>${v[0]}</button>`).join('')}</div>
    <p class="why">${HOW[S.strategy][1]}</p>
    <div class="grp" style="margin-top:16px">
      ${guest() ? '<div class="row"><span class="tx"><b>AI optimization</b><small>Needs a free account</small></span><button class="ghost sm" data-do="signInNow">Sign in</button></div>' : `<button class="row" role="switch" aria-checked="${S.ai}" data-do="ai"><span class="tx"><b>AI optimization</b><small>${off ? 'Back when you are online' : S.ai ? 'Rewrites with an AI model' : 'Basic rewrite on this device'}</small></span>${SW}</button>
      <div class="fold ${on ? 'open' : ''}"><div ${on ? '' : 'inert'}><div class="modes"><button class="modeT" id="modeT" data-do="modes" aria-haspopup="menu" aria-label="AI mode: ${m[0]}, ${count(m[1], 'credit')}. Choose from a list"><b data-swap id="modeN">${m[0]}</b><span data-swap id="modeC">${count(m[1], 'credit')}</span>${I('next', 15)}</button>
        <div class="track" id="track" data-key="track-${plan()}" role="slider" tabindex="0" aria-label="AI mode" aria-valuemin="0" aria-valuemax="2" style="--x:${MK.indexOf(S.mode) / 2}"><div class="stops" aria-hidden="true">${MK.map((k) => `<span class="${locked(k) ? 'off' : ''}">${MODES[k][2]}${locked(k) ? '<small>🔒</small>' : ''}</span>`).join('')}</div><div class="fill" aria-hidden="true"><div class="stops">${MK.map((k) => `<span>${MODES[k][2]}</span>`).join('')}</div></div><span class="knob" aria-hidden="true"><span>${m[2]}</span></span></div></div></div></div>`}
      <button class="row" data-do="tone" aria-haspopup="dialog"><span class="tx"><b>Tone</b></span><span class="val">${S.tone}${I('updown', 15)}</span></button>
    </div>
    ${guest() ? '' : wait ? '<div class="grp"><div class="row" role="status" aria-label="Loading credits"><div class="tx"><div class="bone"></div></div></div></div>' : `<div class="grp"><button class="row" data-do="credits" style="display:block;padding-bottom:14px"><span style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px"><b style="font-size:15px;font-weight:500">${roll(left())} of ${P.credits.toLocaleString('en')} credits left</b><span style="color:var(--soft)">Resets in 12 days</span></span><span class="meter ${low ? 'low' : ''}" style="display:block"><i style="transform:scaleX(${left() / P.credits})"></i></span></button></div>`}`);
    mode();
  },
  history() {
    if (demo === 'loading') { $('historyMore').hidden = true; return patch($('historyB'), bones(4)); }
    const q = S.q.history.trim().toLowerCase(), D = S.q.day, all = past(), list = all.filter((h) => (!D || midnight(h.at) === D) && (h.from + h.text + h.site).toLowerCase().includes(q));
    let last = '', open = false, out = D ? `<div class="chips"><button data-do="clearDay" aria-pressed="true" aria-label="Only ${dayName(D)}. Show every day">${dayName(D)} <span aria-hidden="true">✕</span></button></div>` : '';
    for (const h of list) {
      const d = day(h.at);
      if (d !== last) { out += `${open ? '</div>' : ''}<h2 class="day" data-key="d-${d}">${d}</h2><div class="grp" data-key="g-${d}">`; last = d; open = true; }
      out += `<div class="swipe" data-key="h${h.id}" data-r="delete" ${site ? 'data-l="insert"' : ''}>${sides()}<button class="row" data-open="${h.id}"><span class="tx"><b>${esc(headline(h))}</b><small>${h.site} · ${when(h.at)}</small></span>${h.b ? `<span class="score" aria-label="Score ${h.a} before, ${h.b} after">${h.a}${I('next', 11)}<b>${h.b}</b></span>` : ''}</button></div>`;
    }
    $('historyFind').hidden = !all.length; $('historyMore').hidden = !all.length;
    patch($('historyB'), !all.length ? none('history', 'No upgrades yet', 'Prompts you upgrade in a chat are kept here.') : !list.length ? none('find', 'No matches', `Nothing in your history has “${esc(S.q.history)}”.`, 'clearQ', 'Clear search') : tell() + out + '</div>' + (D || q ? '' : `<p class="why" style="text-align:center">${plan()} keeps ${PLANS[plan()].days} days</p>`));
  },
  library() {
    if (demo === 'loading') return patch($('libraryB'), bones(3));
    const q = S.q.library.trim().toLowerCase(), all = demo === 'empty' ? [] : S.library, list = all.filter((l) => (l.t + l.b).toLowerCase().includes(q));
    $('libraryFind').hidden = !all.length;
    patch($('libraryB'), !all.length ? none('library', 'Keep prompts you reuse', 'Save one here, then insert it in any supported chat.', 'newPrompt', 'New prompt') : !list.length ? none('find', 'No matches', `No saved prompt has “${esc(S.q.library)}”.`, 'clearQ', 'Clear search')
      : tell() + `<div style="height:16px"></div>` + (site ? '' : '<p class="why" style="margin:0 0 12px">Open a supported chat to insert a prompt. You can still copy it.</p>') + list.map((l) => `<article class="card"><h3><button data-prompt="${l.id}">${esc(l.t)}</button></h3><p>${show(l.b)}</p><div class="acts"><button class="ghost sm" data-insert="${l.id}" ${insertable()}>${GO}Insert</button><button class="ghost sm" data-copy="${l.id}">${I('copy', 16)}Copy</button><button class="rd bare" data-more="${l.id}" aria-label="More for ${esc(l.t)}">${I('more', 18)}</button></div></article>`).join(''));
  },
  context() {
    if (demo === 'loading') { $('projName').textContent = pname(); return patch($('contextB'), bones(3)); }
    const own = notes().filter((n) => n.p === S.project), n = inUse().length;
    const row = (x) => `<div class="swipe" data-key="n${x.id}" data-r="delete">${sides()}<div class="row note"><button data-note="${x.id}" aria-label="Edit ${esc(x.t)}"><span class="tx"><b>${esc(x.t)}</b><small>${esc(x.b)}</small></span></button>${sw(x.on, `data-on="${x.id}" id="on${x.id}"`, x.t)}</div></div>`;
    const same = S.added === key(), was = S.added !== null;
    const stat = !site ? ['Open a supported chat to add them', '', ''] : was && !n ? [`Still in your ${site} message`, 'Remove', 'remove'] : same ? [`In your ${site} message`, 'Remove', 'remove'] : was ? ['Your message has older notes', 'Update', 'add'] : n ? ['Not in your message yet', 'Add', 'add'] : ['Turn on a note to add it', '', ''];
    $('projName').textContent = pname(); $('projMore').hidden = !project();
    patch($('contextB'), !own.length ? tell() + none('context', project() ? `Nothing saved for ${esc(pname())}` : 'Tell the AI once', 'Save facts such as your audience or tech stack, then add them to any chat.', 'newNote', 'New note') : `${tell() && tell() + '<div style="height:12px"></div>'}
      <div class="grp stat"><button class="tx wrap" data-do="see" ${n ? '' : 'disabled'} aria-label="See what gets added"><b>${roll(n)} of ${count(own.length, 'note')} on${n ? ` <span style="display:inline-block;vertical-align:-2px;color:var(--soft)">${I('next', 14)}</span>` : ''}</b><small>${same && n ? `<span style="display:inline-block;vertical-align:-3px;color:var(--ok)">${I('ok', 15)}</span> ` : ''}${stat[0]}</small></button>${stat[1] ? `<button class="${stat[2] === 'add' ? 'cta' : 'ghost'} sm" data-key="statB" data-do="${stat[2]}"><span data-swap>${stat[1]}</span></button>` : ''}</div>${tooLong() ? `<p class="why warn" style="margin-bottom:12px">${tooLong()}</p>` : ''}
      <div class="grp">${own.map(row).join('')}</div>
      ${later && project() ? `<div class="grp"><button class="row" data-do="rules"><span class="tx"><b>Rules</b><small>${count(RULES.length, 'rule')} for replies</small></span><span class="soon">Later</span><span class="ico">${I('next', 16)}</span></button></div>` : ''}`);
  }
};
/** The mode slider. The node stays the same while it is used; only a change of plan makes a new one. */
function mode() {
  const el = $('track'); if (!el) return; const name = (i) => MODES[MK[i]];
  if (!el.own) mode.on = Parts.slider(el, {
    stops: MK.map((k) => MODES[k][2]), now: () => MK.indexOf(S.mode), last: top,
    show(i) { Parts.swap($('modeN'), name(i)[0]); Parts.swap($('modeC'), i > top() ? `needs ${needs(i)}` : count(name(i)[1], 'credit')); },
    change(i) { S.mode = MK[i]; draw.home(); }, locked: (i) => needPlan(MK[i]), hint: (i) => { $('live').textContent = `${name(i)[0]} needs the ${needs(i)} plan`; }
  });
  const i = MK.indexOf(S.mode); el.ariaValueNow = i; el.ariaValueText = `${name(i)[0]}, ${count(name(i)[1], 'credit')}`; mode.on.sync();
}
const needPlan = (k) => { const [n, c] = MODES[k], P = needs(MK.indexOf(k)); sheet(`${n} needs ${P}`, `<p style="color:var(--soft)">${n} uses a stronger AI model and costs ${c} credits per upgrade. ${P} includes it, with ${PLANS[P].credits.toLocaleString('en')} credits a month.</p><button class="cta wide" data-do="plans" data-need="${P}">See plans</button><button class="ghost wide" style="margin-top:8px" data-do="close">Not now</button>`); };

$('p-home').innerHTML = `<div class="hero" id="hero"><div class="heat" id="heat1"></div><h1><span id="hiA"></span><br> <span id="hi"></span></h1><p class="site" id="status"></p></div><div id="homeB"></div>`;
const starry = (c) => `<svg class="${c}" width="26" height="26" viewBox="0 0 32 32"><path d="M16 2C16 12 21 16 30 16 21 16 16 20 16 30 16 20 11 16 2 16 11 16 16 12 16 2Z"/></svg>`, PTR = `<div class="ptr" aria-hidden="true">${starry('')}${starry('lit')}${Parts.ring('ok', 26)}</div>`;
const findBar = (k, ph) => `<label class="find" id="${k}Find">${I('find', 18)}<input type="search" id="${k}Q" placeholder="${ph}" aria-label="${ph}" autocomplete="off"></label>`;
$('p-history').innerHTML = `${PTR}<div class="big"><h1>History</h1><button class="rd" id="historyMore" data-do="historyMenu" aria-haspopup="menu" aria-label="History options">${I('more')}</button></div>${findBar('history', 'Search history')}<div id="historyB"></div>`;
$('p-library').innerHTML = `${PTR}<div class="big"><h1>Library</h1><button class="rd" data-do="newPrompt" aria-label="New prompt">${I('plus')}</button></div>${findBar('library', 'Search prompts')}<div id="libraryB"></div>`;
$('p-context').innerHTML = `${PTR}<div class="big"><button class="proj" data-do="projects" aria-haspopup="dialog" aria-label="Change project"><span id="projName"></span>${I('updown', 18)}</button><button class="rd" id="projMore" data-do="projMenu" aria-haspopup="menu" aria-label="Project options">${I('more')}</button><button class="rd" data-do="newNote" aria-label="New note">${I('plus')}</button></div><div id="contextB"></div>`;
const TABS = { home: 'Home', history: 'History', library: 'Library', context: 'Context' };
$('nav').innerHTML = Object.entries(TABS).map(([k, v]) => `<button role="tab" id="t-${k}" data-tab="${k}" class="tb" aria-controls="p-${k}" title="${v}">${I(k, 20)}<span>${v}</span></button>`).join('') + `<i></i><div class="dk" aria-hidden="true">${Object.entries(TABS).map(([k, v]) => `<div class="tb" data-dk="${k}">${I(k, 20)}<span>${v}</span></div>`).join('')}</div>`;
/** Where the pill goes is known before the buttons finish growing: three icons of 44, one of 110. */
function glide() { const n = $('nav'), i = Object.keys(TABS).indexOf(S.tab); n.style.setProperty('--at', `${6 + i * (44 + (n.clientWidth - 12 - 242) / 3)}px`); }
new ResizeObserver(glide).observe($('nav'));

/** The hero's size is chosen before Home comes on screen, never while someone is using it. */
const fit = () => { $('hero').classList.toggle('small', !!fit.seen && !!site && !!S.draft.trim()); };
function go(tab) {
  if (tab !== 'home') fit.seen = true; else if (S.tab !== 'home') fit();
  $('plan').hidden = guest(); $('plan').textContent = plan(); dots(); $('face').innerHTML = guest() ? I('person', 19) : 'SB';
  S.tab = tab; if (tab !== 'history') S.q.day = 0;
  Object.keys(TABS).forEach((k) => { const on = k === tab; $('p-' + k).inert = !on; $('t-' + k).ariaSelected = on; $('t-' + k).tabIndex = on ? 0 : -1; for (const e of [$('t-' + k), $('nav').querySelector(`[data-dk=${k}]`)]) e.classList.toggle('on', on); });
  glide();
  draw[tab](); bar(); heat();
}
function dots() { const wait = demo === 'loading' || sync.on, s = $('sync'); s.hidden = guest() || !(wait || demo === 'offline'); s.classList.toggle('wait', !!wait); s.ariaLabel = s.title = wait ? 'Syncing' : 'Not synced'; }
/** Asks the account for changes. Answers true when everything is up to date. */
function sync() { return (sync.on ??= wait(900).then(() => { const ok = demo !== 'offline'; sync.on = null; if (ok) S.synced = Date.now(); dots(); if (ok) $('live').textContent = 'Up to date'; draw[S.tab](); return ok; }), dots(), sync.on); }
const noSync = () => toast("Couldn't sync. Check your connection.", null, true);
for (const k of ['history', 'library', 'context']) Parts.pull($('p-' + k), { can: () => !guest() && demo !== 'loading' && S.tab === k, run: sync, fail: noSync });
/** The same actions for a swipe, a right-click and the Delete key. */
const rowOf = (key) => (key[0] === 'h' ? ['history', S.history.find((h) => h.id === +key.slice(1))] : ['notes', S.notes.find((n) => n.id === +key.slice(1))]);
function rowDo(key, kind) { const [list, x] = rowOf(key); if (kind === 'insert') insert(x.text); else if (kind === 'copy') copy(x.text); else remove(list, x, list === 'notes' ? 'Note deleted' : 'Deleted from history'); }
for (const k of ['history', 'context']) {
  Parts.swipe($('p-' + k), rowDo);
  $('p-' + k).addEventListener('contextmenu', (e) => {
    const el = e.target.closest('.swipe'); if (!el) return; e.preventDefault(); const key = el.dataset.key, b = el.querySelector('.row [data-note],.row[data-open]'), hist = key[0] === 'h';
    Parts.menu($('pp'), b, [{ label: hist ? 'Open' : 'Edit', icon: I(hist ? 'next' : 'pen'), run: () => b.click() }, ...(hist ? [...(site ? [{ label: `Insert in ${site}`, icon: I('out'), run: () => rowDo(key, 'insert') }] : []), { label: 'Copy', icon: I('copy'), run: () => rowDo(key, 'copy') }] : []), { label: 'Delete', icon: I('bin'), red: true, line: true, run: () => rowDo(key, 'delete') }], { label: 'Actions', at: { x: e.clientX, y: e.clientY }, keys: e.button !== 2 });
  });
  $('p-' + k).addEventListener('keydown', (e) => { const el = e.key === 'Delete' && e.target.closest('.swipe'); if (!el) return; const to = (el.nextElementSibling || el.previousElementSibling)?.querySelector('.row button,button.row'); rowDo(el.dataset.key, 'delete'); (to?.isConnected ? to : $('t-' + k)).focus(); });
}
function bar() { const p = $('p-' + S.tab), at = S.tab === 'home' ? 34 : 24; const solid = p.scrollTop > at; $('head').classList.toggle('solid', solid); $('headT').textContent = solid && S.tab !== 'home' ? (S.tab === 'context' ? pname() : TABS[S.tab]) : 'PromptPro'; }
Object.keys(TABS).forEach((k) => $('p-' + k).addEventListener('scroll', () => { bar(); if (k === 'home') heat(); }, { passive: true }));

/* ---------- layers: page, sheet, toast ---------- */
const layer = () => { const sh = !$('sheet').inert, pg = !$('push').inert, st = !$('start').inert; $('app').inert = sh || pg || st; if (pg) $('push').toggleAttribute('data-under', sh); heat(); };
function page(html, foot = '', kind = null) {
  if ($('push').inert) opener.push(mark());
  const same = !$('push').inert && page.kind === kind, all = `<div class="body">${html}</div>${foot ? `<div class="foot">${foot}</div>` : ''}`; pageKind = page.kind = kind; $('push').className = 'push' + (foot ? ' has' : '');
  if (same) return patch($('push'), all);
  $('push').innerHTML = $('push').html = all; $('push').scrollTop = 0; $('push').inert = false; layer(); $('push').focus({ preventScroll: true });
}
const pageBar = (t, extra = '') => `<div class="bar"><button class="rd bare" data-do="back" aria-label="Back">${I('back')}</button><h2>${t}</h2>${extra}</div>`;
function back() {
  const busy = pageKind === 'busy'; dim(); if (detail.h && pageKind === 'detail') detail.h.fresh = false; if (S.tab === 'home') { fit.seen = true; fit(); }
  $('push').inert = true; pageKind = null; draw[S.tab](); layer(); refocus(opener.pop()); if (busy) leave(); }
/** One sheet. When it already shows something, it changes size to fit the next thing, and can go back to the last one. */
function sheet(title, html, { back = null, dir = 1 } = {}) {
  const el = $('sheet'), was = el.inert ? 0 : el.offsetHeight; $('toast').hidden = true; el.style.transform = '';
  if (!was) opener.push(mark());
  sheet.now = { title, html, back };
  el.innerHTML = `<div class="grab"><i></i></div><div class="bar">${back ? `<button class="rd bare" data-do="sheetBack" aria-label="Back">${I('back')}</button>` : ''}<h2 id="sheetT">${title}</h2><button class="rd" data-do="close" aria-label="Close">${I('x', 18)}</button></div><div id="sheetB">${html}</div>`;
  el.scrollTop = 0; el.inert = false; $('veil').hidden = false; $('push').style.pointerEvents = 'none'; layer(); el.focus({ preventScroll: true });
  if (was) { Parts.move(el, [{ height: `${was}px` }, { height: `${el.offsetHeight}px` }], 260, 'cubic-bezier(.32,.72,0,1)'); Parts.move($('sheetB'), [{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], 240); }
}
$('push').addEventListener('input', (e) => { if (e.target.closest('.paper')) { detail.h.text = detail.h.base = e.target.innerText; detail.h.on = []; $('chips')?.querySelectorAll('button').forEach((b) => { b.ariaPressed = false; }); } });
$('msg').addEventListener('input', () => { S.draft = $('msg').value; if (S.tab === 'home') draw.home(); });
function close(focus = true) { if ($('sheet').inert) return; $('sheet').inert = true; $('veil').hidden = true; $('push').style.pointerEvents = ''; layer(); const o = opener.pop(); if (focus) refocus(o); }
/** Choosing one of a few: a drawer. It shows the new tick for a moment before it closes. */
const pick = (rows) => `<div class="grp pick" role="radiogroup" aria-labelledby="sheetT">${rows.map(([label, sub, on, attrs]) => `<button class="row" role="radio" aria-checked="${!!on}" tabindex="${on ? 0 : -1}" ${attrs}><span class="tx"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="tick">${I('ok', 18)}</span></button>`).join('')}</div>`;
function picked(b) { b.parentElement.querySelectorAll('[role=radio]').forEach((x) => { x.ariaChecked = x === b; x.tabIndex = x === b ? 0 : -1; }); }
function chosen(b) { picked(b); $('sheet').style.pointerEvents = 'none'; setTimeout(() => { $('sheet').style.pointerEvents = ''; close(); }, Parts.calm.matches ? 0 : 140); }
const mark = () => { const f = document.activeElement; if (!f || f === document.body) return null; for (const a of ['id', 'data-do', 'data-open', 'data-prompt', 'data-more', 'data-note']) if (f.getAttribute(a)) return `[${a}="${f.getAttribute(a)}"]`; return null; };
const refocus = (s) => { const f = s && [...$('pp').querySelectorAll(s)].find((e) => !e.closest('[inert]')); (f || ($('push').inert ? $('t-' + S.tab) : $('push'))).focus({ preventScroll: true }); };
function toast(text, undo, bad) {
  clearTimeout(toastT); $('toast').innerHTML = `${undo || bad === 'plain' ? '' : bad ? Parts.ring('bad', 18) : I('ok', 17)}<span>${esc(text)}</span>${undo ? '<button data-do="undo">Undo</button>' : ''}`; $('toast').classList.toggle('low', !$('push').inert && !$('push').classList.contains('has'));
  $('toast').hidden = false; toast.undo = undo; toast.wait = () => { clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; }, undo ? 6000 : 2200); }; toast.wait();
}
for (const [e, f] of [['pointerenter', () => clearTimeout(toastT)], ['focusin', () => clearTimeout(toastT)], ['pointerleave', () => toast.wait?.()], ['focusout', () => toast.wait?.()]]) $('toast').addEventListener(e, f);

const put = (text) => { $('msg').value = S.draft = text; if (S.tab === 'home') draw.home(); };
/** Every change to the chat's message goes through here. It returns its Undo, which first looks whether the message is still what we wrote. */
function change(text) {
  const old = S.draft, at = site; put(text);
  return () => { if (site !== at) return gone(at, old); if (S.draft === text) return put(old); ask('Undo would remove what you wrote since.', 'Undo anyway', () => put(old)); };
}
function ask(why, label, run) { ask.run = run; sheet('Your message changed', `<p style="color:var(--soft)">${why}</p><button class="cta wide" data-do="close">Keep my message</button><button class="ghost wide" style="margin-top:8px" data-do="asked">${label}</button>`); }
function gone(at, text) { gone.text = text; gone.at = at; sheet(`${at} isn’t open here`, `<p style="color:var(--soft)">This text belongs to a message in ${at}. You can go back to that chat, or copy the text.</p><button class="cta wide" data-do="backTo">Go to that chat</button><button class="ghost wide" style="margin-top:8px" data-do="copyGone">Copy the text</button>`); }
/** Insert buttons: the text is in the chat at once, the star leaves, the button says so, and only then comes Undo. */
function send(b, text, then) { const undo = change(text); b.ariaDisabled = true; Parts.fly(b, $('pp'), () => { Parts.flash(b, 'Inserted'); Parts.sound.play('done'); setTimeout(() => { then?.(); toast(`Inserted in ${site}`, undo); }, 420); }); }
function insert(text, label = `Inserted in ${site}`) { toast(label, change(text)); }
function fillForm(l) { fillForm.l = l; sheet('Fill in the blanks', `<form id="fillF"><div class="grp">${blanks(l.b).map((b, i) => `<label class="fld"><span>${esc(b[0].toUpperCase() + b.slice(1))}</span><input name="v${i}" required maxlength="200" autocomplete="off"></label>`).join('')}</div><button class="cta wide">${GO}Insert in ${site}</button></form>`); $('sheet').querySelector('input').focus({ preventScroll: true }); }
/** Sample rewrites. The real ones come from the Upgrade the extension already has. */
function rewrite(t) {
  const known = S.history.find((h) => h.from === t);
  if (/landing page copy/.test(t) && S.strategy === 'concise') return 'Write landing page copy for a clinic scheduling tool. Four short sections: missed appointments, reminders, rescheduling, reporting. End with one next step.';
  if (/landing page copy/.test(t)) return 'Write landing page copy for a scheduling tool used by clinic managers.\n\nLead with fewer missed appointments, then cover reminders, rescheduling and reporting.\n\nKeep each section under 60 words and end with one clear next step.' + (S.strategy === 'elaborate' ? '\n\nFor each section, write a headline, two sentences of body text and one example from a small clinic.' : '');
  if (known) return known.text;
  return `${t[0].toUpperCase() + t.slice(1).replace(/[.!?\s]+$/, '')}.\n\nSay who this is for, what it must include and how long it should be. Ask me for anything that is missing before you start.`;
}
const CHIPS = { short: ['Shorter', (t) => t.split('\n\n').slice(0, 2).join('\n\n')], steps: ['Step by step', (t) => t + '\n\nWork through it step by step.'], format: ['Set a format', (t) => t + '\n\nAnswer with a short heading for each part, then three main points.'], expert: ['Expert role', (t) => 'Act as an expert in this field.\n\n' + t] };
/** An upgrade in progress. It keeps what it was started with, so changing project, mode or tone only affects the next one. */
let run = null;
function leave() { if (!run) return; run.left = true; if (!run.c) { clearTimeout(run.t); run = null; return toast('Stopped', null, 'plain'); } toast(`Still finishing. This may use ${count(run.c, 'credit')}.`, null, 'plain'); }
function upgrade() {
  const from = S.draft.trim(), notes = inUse().map(({ t, b }) => ({ t, b })), used = notes.map((n) => n.t), c = cost(); if (!from) return;
  const me = { id: [site, from, S.strategy, S.tone, S.mode, S.project, used].join('|'), c, left: false, owner: demo };
  page(`<div class="heat" id="heat3"></div>${pageBar('')}<p class="say"><span class="sweep" role="status">Upgrading your message</span><span class="fact" id="fact"></span></p>`, '', 'busy'); $('push').classList.add('busy'); spark();
  // What goes into it, one line at a time. These are facts, not progress.
  const facts = [c ? `${HOW[S.strategy][0]}, ${MODES[S.mode][0]}, ${S.tone.toLowerCase()} tone` : 'Basic rewrite on this device', used.length ? `With ${used.length > 2 ? `${used.length} notes from ${pname()}` : used.join(' and ')}` : 'Without notes'];
  const tell2 = (i) => { if (pageKind === 'busy' && $('fact')) { $('fact').innerHTML = Parts.rise(facts[i % 2]); clearTimeout(upgrade.t); upgrade.t = setTimeout(tell2, 1400, i + 1); } }; tell2(0);
  if (run?.id === me.id) { run.left = false; return; } // the same upgrade is still running, so don't pay twice
  run = me; const h = { id: ++uid, site, how: HOW[S.strategy][0] }, text = rewrite(from), a = score(from);
  me.t = setTimeout(() => {
    if (run === me) run = null; if (me.owner !== demo) return;
    Object.assign(h, { at: Date.now(), a, b: Math.max(a + 6, 91 - (from.length % 5)), from, text, base: text, used: notes, on: [], fresh: !me.left, ai: c });
    S.credits -= c; if (demo === 'empty') { demo = ''; $('dState').value = ''; Object.assign(S, { history: [], library: [], notes: [] }); }
    S.history.unshift(h); S.first = false; if (me.left) return draw[S.tab](); Parts.sound.play('done'); detail(h.id);
  }, 2600);
}
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch { return toast("Couldn't copy. Select the text instead."); }
  if (!btn) return toast('Copied');
  $('live').textContent = ''; $('live').textContent = 'Copied'; Parts.flash(btn, 'Copied');
}
/** Drag the sheet down to close it, with the limits of beUI's bottom-sheet: 120 px, or a quick flick. */
let drag;
$('sheet').addEventListener('pointerdown', (e) => { if (!e.target.closest('.grab,.bar') || e.target.closest('button') || e.button || drag) return; drag = { y: e.clientY, at: e.timeStamp, v: 0, last: e.clientY, id: e.pointerId }; $('sheet').setPointerCapture(e.pointerId); $('sheet').classList.add('held'); });
$('sheet').addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const y = e.clientY - drag.y, dt = e.timeStamp - drag.at; if (dt > 0) drag.v = (e.clientY - drag.last) / dt * 1000; drag.last = e.clientY; drag.at = e.timeStamp; $('sheet').style.transform = `translateY(${y > 0 ? y : y * .02}px)`; });
const drop = (e) => { if (!drag || e.pointerId !== drag.id) return; const y = e.clientY - drag.y, v = e.timeStamp - drag.at > 80 ? 0 : drag.v; drag = null; $('sheet').classList.remove('held'); $('sheet').offsetWidth; $('sheet').style.transform = ''; if (e.type === 'pointerup' && (y > 120 || (y > 12 && v > 600))) close(); };
$('sheet').addEventListener('pointerup', drop); $('sheet').addEventListener('pointercancel', drop);
/** Which words changed. The same longest-common-run idea that beUI's text-morph uses for letters. */
function changes(a, b) {
  const x = a.match(/\S+|\n+/g) || [], y = b.match(/\S+|\n+/g) || [], w = y.length + 1, t = new Uint16Array((x.length + 1) * w), eq = (i, k) => x[i].toLowerCase() === y[k].toLowerCase();
  for (let i = x.length - 1; i >= 0; i--) for (let k = y.length - 1; k >= 0; k--) t[i * w + k] = eq(i, k) ? t[(i + 1) * w + k + 1] + 1 : Math.max(t[(i + 1) * w + k], t[i * w + k + 1]);
  const out = []; const add = (kind, s) => { const l = out[out.length - 1]; if (l && l[0] === kind) l[1].push(s); else out.push([kind, [s]]); };
  let i = 0, k = 0; while (i < x.length || k < y.length) { if (i < x.length && k < y.length && eq(i, k)) { add('', y[k++]); i++; } else if (i < x.length && (k >= y.length || t[(i + 1) * w + k] >= t[i * w + k + 1])) add('del', x[i++]); else add('ins', y[k++]); }
  return out.map(([kind, s]) => { const text = s.map((v) => (v[0] === '\n' ? (kind === 'del' ? '' : v) : v)).join(' ').replace(/ ?(\n+) ?/g, '$1'); return !kind ? esc(text) : text.split(/(\n+)/).map((v) => (v.trim() ? `<${kind}>${esc(v)}</${kind}>` : v)).join(''); }).join(' ').replace(/(\n) /g, '$1');
}
function remove(list, item, label) { const i = S[list].indexOf(item); S[list].splice(i, 1); draw[S.tab](); toast(label, () => { S[list].splice(i, 0, item); draw[S.tab](); }); }

function detail(id, view = 'new') {
  dim();
  const h = S.history.find((x) => x.id === +id), saved = S.library.some((l) => l.b === h.text);
  detail.h = h; detail.view = view;
  const first = pageKind !== 'detail', live = h.fresh && site;
  page(`${pageBar('Upgrade', `<button class="rd bare" data-do="itemMenu" aria-label="More">${I('more')}</button>`)}
    <h1 class="title">${esc(headline(h))}</h1><p class="meta">${h.site} · ${h.how}${h.fresh ? '' : ` · ${ago(h.at)}`}</p>
    ${h.b ? `<div class="jump"><span>${h.a}</span>${I('next', 18)}<b id="num">${first ? h.a : h.b}</b><small>prompt score</small></div>` : '<div style="height:16px"></div>'}
    <div class="seg" role="radiogroup" aria-label="Version" style="--n:3;--i:${['new', 'diff', 'old'].indexOf(view)}">${[['new', 'Upgraded'], ['diff', 'Changes'], ['old', 'Original']].map(([k, n]) => `<button role="radio" aria-checked="${view === k}" tabindex="${view === k ? 0 : -1}" data-view="${k}">${n}</button>`).join('')}</div>
    <div class="paper" ${h.fresh && view === 'new' ? 'contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="Upgraded message, you can edit it" spellcheck="false"' : ''}>${view === 'diff' ? changes(h.from, h.text) : esc(view === 'new' ? h.text : h.from)}</div>
    ${h.fresh && view === 'new' ? `<div class="chips" id="chips" role="group" aria-label="Change it">${Object.entries(CHIPS).map(([k, v]) => `<button aria-pressed="${h.on.includes(k)}" data-chip="${k}"><span class="slot">${Parts.ring('busy', 16)}</span><span>${v[0]}</span></button>`).join('')}</div><p class="why" style="margin-left:4px">${h.ai ? `Each change uses ${count(h.ai, 'credit')}.` : 'Changes are free on this device.'}</p>` : ''}${h.used?.length ? `<div class="grp" style="margin-top:16px"><button class="row" data-do="used" aria-expanded="${!!h.seen}" aria-controls="usedB"><span class="tx"><b>Used ${count(h.used.length, 'note')}</b></span><span class="ico turn">${I('down', 18)}</span></button><div class="fold ${h.seen ? 'open' : ''}" id="usedB"><div ${h.seen ? '' : 'inert'}>${h.used.map((n) => `<div class="row"><span class="tx wrap"><b>${esc(n.t)}</b><small>${esc(n.b.length > 180 ? n.b.slice(0, 180) + '…' : n.b)}</small></span></div>`).join('')}</div></div></div>` : ''}`,
  `<button class="cta" data-do="insertH" ${insertable()}>${live ? `<span class="go" aria-hidden="true">${starry('').replace(/26/g, '17')}</span>` : ''}${live ? 'Replace message' : site ? `Insert in ${site}` : 'Open a chat to insert'}</button><button class="rd" data-do="copyH" aria-label="Copy">${I('copy')}</button><button class="rd" data-do="saveH" aria-label="${saved ? 'Saved to Library' : 'Save to Library'}">${I(saved ? 'saved' : 'save')}</button>`, 'detail');
  if (first && h.b) { const t0 = performance.now(), calm = Parts.calm.matches; const f = (t) => { const k = calm ? 1 : Math.min(1, Math.max(0, t - t0 - 160) / 450), n = $('num'); if (!n) return; n.textContent = Math.round(h.a + (h.b - h.a) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
}
function promptPage(id) {
  const l = S.library.find((x) => x.id === +id); promptPage.l = l;
  page(`${pageBar('Prompt', `<button class="rd bare" data-more="${l.id}" aria-label="More">${I('more')}</button>`)}<h1 class="title">${esc(l.t)}</h1><div class="paper">${show(l.b)}</div>`,
    `<button class="cta" data-insert="${l.id}" ${insertable()}>${site ? `${GO}Insert in ${site}` : 'Open a chat to insert'}</button><button class="rd" data-copy="${l.id}" aria-label="Copy">${I('copy')}</button>`, 'prompt');
}
function plans(sel, back = null) {
  const p = PLANS[sel], names = Object.keys(PLANS), now = plan(), row = (a, b) => `<div class="row"><span class="tx"><b>${a}</b></span><span class="val" style="color:var(--ink);white-space:normal;text-align:right">${b}</span></div>`, say = (t) => `<span data-swap>${t}</span>`;
  const html = `<div class="seg" role="radiogroup" aria-label="Plan" style="--i:${names.indexOf(sel)}">${names.map((n) => `<button role="radio" aria-checked="${n === sel}" tabindex="${n === sel ? 0 : -1}" data-plan="${n}">${n}</button>`).join('')}</div>
    <p class="price">$${roll(p.price)} <small>${say(p.price ? 'a month' : 'for as long as you like')}</small></p>
    <div class="grp">${row('Credits a month', roll(p.credits))}${row('AI modes', say(p.modes))}${row('Saved prompts', say(p.prompts))}${row('Context notes', say(p.notes))}${row('History', say(p.days + ' days'))}</div>
    <button class="cta wide" data-do="choose" ${sel === now ? 'disabled' : ''}>${say(sel === now ? 'Your plan' : `${names.indexOf(sel) > names.indexOf(now) ? 'Get' : 'Change to'} ${sel}`)}</button>`;
  if (!$('sheet').inert && sheet.now.title === 'Plans') { sheet.now.html = html; patch($('sheetB'), html); } else sheet('Plans', html, { back });
}
/** The last 13 weeks of upgrades, after beUI's heat-calendar, in the white of the star. Pressing a day opens it in History. */
function calendar() {
  const list = past(), days = PLANS[plan()].days, by = {}, t0 = new Date(midnight(now)), dow = (t0.getDay() + 6) % 7, at = (i) => +new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - dow - 84 + i);
  for (const h of list) by[midnight(h.at)] = (by[midnight(h.at)] || 0) + 1;
  const first = at(0), most = Math.max(1, ...Object.values(by)), shown = list.filter((h) => h.at >= first).length; let cells = '', months = '', free = 0;
  for (let i = 0; i < 91; i++) {
    const t = at(i), n = by[t] || 0, col = Math.floor(i / 7), row = i % 7, gone = (+t0 - t) / 864e5 >= days - 0.1, off = t > now || gone;
    if (!row) { const m = date(t, { month: 'short' }); if (m !== calendar.m && col >= free && col < 12 && new Date(at(i + 7)).getMonth() === new Date(t).getMonth()) { months += `<span style="grid-column:${col + 1}">${m}</span>`; free = col + 2; } calendar.m = m; }
    const s = `style="--n:${col + row};--a:${gone && days < 90 ? 0.03 : off ? 0 : [0.07, 0.26, 0.48, 0.72, 0.95][Math.ceil(n / most * 4)]}"`;
    cells += n && !off ? `<button ${s} data-day="${t}" tabindex="-1" aria-label="${dayName(t, 'long')}, ${count(n, 'upgrade')}"></button>` : `<span ${s}></span>`;
  }
  calendar.m = '';
  return shown ? `<h2 class="lab">Activity</h2><section class="grp cal" id="cal" aria-label="Activity"><p class="hd"><b>${shown}</b> upgrades in ${days < 90 ? `${days} days` : '13 weeks'}</p><div class="mo" aria-hidden="true">${months}</div><div class="gd" role="group" aria-label="Upgrades by day. Arrow keys move between days.">${cells}</div><p class="ft"><span id="calT">${calendar.hint = days < 90 ? `${plan()} keeps ${days} days` : 'Press a day to open it'}</span><span aria-hidden="true">Less</span>${[0.07, 0.26, 0.48, 0.72, 0.95].map((a) => `<i style="--a:${a}"></i>`).join('')}<span aria-hidden="true">More</span></p></section>` : '';
}
function profile() {
  const P = (k, t, s) => `<button class="row" role="switch" aria-checked="${S.prefs[k]}" data-pref="${k}"><span class="tx wrap"><b>${t}</b><small>${s}</small></span>${SW}</button>`;
  page(`${pageBar('Profile')}${guest() ? `<div class="who"><span class="face">${I('person', 26)}</span><div><b>No account</b><span>Prompts and notes are saved on this device</span></div></div><button class="cta wide" data-do="signInNow">Sign in</button>` : `<div class="who"><span class="face">SB</span><div><b>Shreshtha</b><span>${plan()} plan</span></div></div>
    <div class="grp"><button class="row" data-do="syncNow"><span class="tx"><b>Sync now</b><small id="syncT">${demo === 'offline' ? 'Not synced' : `Updated ${ago(S.synced)}`}</small></span><span class="ico" id="syncI">${I('again', 18)}</span></button><button class="row" data-do="dash"><span class="tx"><b>Account and billing</b><small>Opens your dashboard</small></span><span class="ico">${I('out', 18)}</span></button><button class="row" data-do="plans"><span class="tx"><b>Plan</b></span><span class="val">${plan()}${I('next', 16)}</span></button><button class="row" data-do="credits"><span class="tx"><b>Credits</b></span><span class="val">${left()} of ${PLANS[plan()].credits}${I('next', 16)}</span></button></div>`}
    ${calendar()}
    <h2 class="lab">Writing</h2><div class="grp">${P('auto', 'Autocomplete', 'Suggests words as you type. Free AI models may keep this text and train on it.')}${P('fluff', 'No filler', 'Removes words that add nothing.')}${P('tokens', 'Low token mode', 'Keeps upgraded prompts short.')}</div>
    <h2 class="lab">In chats</h2><div class="grp">${P('site', 'Remember each site', 'Keeps a separate strategy and tone for each AI site.')}${P('badge', 'Score badge', 'Shows the prompt score beside the message box.')}${P('sound', 'Sounds', 'Quiet ticks in this panel when you slide, switch and finish.')}</div>
    <h2 class="lab">Privacy</h2><div class="grp">${P('stats', 'Usage analytics', 'Shares how you use PromptPro, to improve it.')}<button class="row" data-do="dash"><span class="tx"><b>Privacy policy</b></span><span class="ico">${I('out', 18)}</span></button></div>
    ${guest() ? '' : '<div class="grp" style="margin-top:24px"><button class="row red" data-do="signOut"><span class="tx"><b>Sign out</b></span></button></div>'}`, '', 'profile');
  $('cal')?.querySelector('button:last-of-type')?.setAttribute('tabindex', '0');
}
{ const say = (e) => { const b = e.target.closest?.('[data-day]'), t = $('calT'); if (t) t.textContent = b ? b.ariaLabel : calendar.hint; }; $('push').addEventListener('pointerover', say); $('push').addEventListener('focusin', say); }
const pName = (id) => S.projects.find((p) => p.id === id)?.n || 'General';
function noteForm(n) {
  noteForm.n = n;
  sheet(n ? 'Edit note' : 'New note', `<form id="noteF"><div class="grp"><label class="fld"><span>Title</span><input name="t" required maxlength="200" autocomplete="off" placeholder="Brand voice" value="${esc(n?.t || '')}"></label><label class="fld"><span>Note</span><textarea name="b" required maxlength="20000" placeholder="Short sentences. No jargon.">${esc(n?.b || '')}</textarea></label><div class="fld"><span id="inP">Project</span><button type="button" class="choose" id="noteP" data-do="noteProject" aria-haspopup="menu" aria-labelledby="inP notePT"><span id="notePT" data-swap>${esc(pName(n ? n.p : S.project))}</span>${I('updown', 16)}</button><input type="hidden" name="p" value="${n ? n.p : S.project}"></div></div>${n?.from ? `<p class="why">Saved from ${n.from}, ${ago(n.at)}. <button type="button" class="link" data-do="chat">Open the chat</button></p>` : ''}<button class="cta wide">Save note</button>${n ? '<button type="button" class="ghost wide red" style="margin-top:8px;background:none" data-do="delNote">Delete note</button>' : ''}</form>`);
  if (!n) $('sheet').querySelector('input').focus({ preventScroll: true });
}
function projectForm(p, back = null) { projectForm.p = p; sheet(p ? 'Rename project' : 'New project', `<form id="projF"><div class="grp"><label class="fld"><span>Name</span><input name="n" required maxlength="60" autocomplete="off" placeholder="Acme website" value="${esc(p?.n || '')}"></label></div><button class="cta wide">${p ? 'Save name' : 'Create project'}</button></form>`, { back }); $('sheet').querySelector('input').focus({ preventScroll: true }); }

/* ---------- saving from the chat, as in the approved Context panel ---------- */
function pill(saved) { $('pillBox').innerHTML = !site ? '' : saved ? `<div class="pill" role="status">${I('ok', 17)}Saved to ${esc(pname())}<button class="un" id="unsave">Undo</button></div>` : `<div class="pill"><button id="keepIt">Save to ${esc(pname())}</button></div>`; }
$('pillBox').addEventListener('click', (e) => {
  if (e.target.id === 'keepIt') { if (plan() === 'Free' && S.notes.length >= 5) return act.newNote(); if (demo === 'empty') { demo = ''; $('dState').value = ''; Object.assign(S, { history: [], library: [], notes: [] }); } S.notes.push({ id: ++uid, p: S.project, t: 'Clinic managers', b: $('picked').textContent, on: true, from: site, at: Date.now() }); pill(true); }
  if (e.target.id === 'unsave') { S.notes = S.notes.filter((n) => n.b !== $('picked').textContent); pill(); }
  draw[S.tab]();
});

/* ---------- welcome ---------- */
const star = '<svg width="22" height="22" viewBox="0 0 32 32" style="fill:currentColor;stroke:none"><path d="M16 2C16 12 21 16 30 16 21 16 16 20 16 30 16 20 11 16 2 16 11 16 16 12 16 2Z"/></svg>';
const steps = [
  ['Upgrade a rough prompt', 'Write in the chat and press Upgrade. You see the new version before it replaces yours.', '<div class="bit"><small><span>You type</span></small>market research on ev charging</div><div class="bit new"><small><span>PromptPro suggests</span></small>Summarise the EV charging market in India since 2022. Cite each source and say where the data is weak.</div>'],
  ['What leaves your device', 'You can change all of this in Profile.', '<div class="grp"><div class="row"><span class="tx wrap"><b>AI upgrades</b><small>Your prompt goes to our servers and an AI model.</small></span></div><div class="row"><span class="tx wrap"><b>History, prompts and notes</b><small>Sync to your account while you are signed in.</small></span></div><button class="row" role="switch" aria-checked="AUTO" data-pref="auto"><span class="tx wrap"><b>Autocomplete</b><small>Sends text as you type. Free AI models may keep it and train on it.</small></span>${SW}</button></div>']];
const late = () => `<div class="top" style="gap:8px;font-size:15px;font-weight:600">${star}PromptPro</div><div style="flex:1;min-height:180px"></div><h1>Sign-in took too long</h1><p class="say">Nothing on this device changed. Try again, or use PromptPro without an account.</p><button class="cta" data-do="signIn">Try again</button><button class="ghost" data-do="skipIn">Use without an account</button>`;
function welcome(k) {
  welcome.k = k; $('start').inert = false; $('heat2').hidden = typeof k === 'number';
  $('startB').innerHTML = k === 'late' ? late() : k === 'in' ? `<div class="top" style="gap:8px;font-size:15px;font-weight:600">${star}PromptPro</div><div style="flex:1;min-height:180px"></div><h1>Better prompts, in the chat you already use</h1><p class="say">Works in ChatGPT, Claude, Gemini and Grok.</p><button class="cta" data-do="signIn">Sign in</button><button class="ghost" data-do="skipIn">Use without an account</button>`
    : k === 'wait' ? `<div class="top" style="gap:8px;font-size:15px;font-weight:600">${star}PromptPro</div><div style="flex:1;min-height:180px"></div><h1>Finish signing in</h1><p class="say">We opened a new tab. This panel continues by itself when you are done.</p><button class="cta" data-do="signedIn">Pretend I signed in</button><button class="ghost" data-do="cancelIn">Cancel</button>`
    : `<div class="top"><div class="pips" role="img" aria-label="Step ${k + 1} of 2">${steps.map((_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>${k < 1 ? '<button class="link" data-do="lastStep">Skip</button>' : ''}</div><div class="art step">${steps[k][2].replace('AUTO', S.prefs.auto)}</div><div class="step"><h1 tabindex="-1">${steps[k][0]}</h1><p class="say">${steps[k][1]}</p></div><button class="cta" data-do="nextStep">${k < 1 ? 'Next' : 'Write my first prompt'}</button>`;
  $('start').scrollTop = 0; layer(); (k === 'in' ? $('start') : $('startB').querySelector('.cta')).focus({ preventScroll: true });
}
function enter() { const first = !welcome.known; $('start').inert = true; welcome.known = false; setDemo(welcome.guest ? 'guest' : ''); if (first) { S.first = true; put(''); } $('dState').value = demo; go('home'); layer(); $('t-home').focus({ preventScroll: true }); }

function setDemo(v) { const keepAuto = S.prefs.auto; demo = v; S = fresh(); S.prefs.auto = keepAuto; S.credits = { free: 38, ultra: 1840 }[demo] ?? 342; Parts.sound.on = false; $('msg').value = S.draft; pill(); if (guest()) { S.projects = []; S.project = ''; S.notes = S.notes.filter((n) => !n.p); } }

/* ---------- actions ---------- */
const act = {
  profile, back, close, plans: (b) => plans(b?.dataset.need || (plan() === 'Free' ? 'Plus' : 'Ultra'), $('sheet').inert ? null : sheet.now), sheetBack() { const b = sheet.now.back; sheet(b.title, b.html, { back: b.back, dir: -1 }); }, dash: () => toast('Opens in a new tab'),
  ai() { S.ai = !S.ai; Parts.sound.play(S.ai ? 'on' : 'off'); draw.home(); },
  modes: (b, keys) => Parts.menu($('pp'), b, MK.map((k, i) => ({ label: MODES[k][0], sub: MODES[k][3], hint: i > top() ? `${needs(i)} 🔒` : count(MODES[k][1], 'credit'), icon: `<span class="emo" aria-hidden="true">${MODES[k][2]}</span>`, on: k === S.mode, run: () => { if (i > top()) return needPlan(k); S.mode = k; draw.home(); } })), { label: 'AI mode', keys }),
  tone() { sheet('Tone', pick(TONES.map((t) => [t, '', t === S.tone, `data-tone="${t}"`]))); $('sheetB').querySelector('[aria-checked=true]').focus({ preventScroll: true }); },
  projects() {
    if (guest()) return sheet('Projects', '<p style="color:var(--soft)">Sign in to keep a separate set of notes for each client or project.</p><button class="cta wide" data-do="signInNow">Sign in</button>');
    sheet('Projects', pick([...S.projects, { id: '', n: 'General' }].map((p) => [p.n, count(notes().filter((n) => n.p === p.id).length, 'note'), p.id === S.project, `data-proj="${p.id}"`])) + `<button class="ghost wide" style="margin-top:12px" data-do="newProject">${I('plus', 18)}New project</button>`);
    $('sheetB').querySelector('[aria-checked=true]').focus({ preventScroll: true });
  },
  noteProject: (b, keys) => Parts.menu($('pp'), b, [...S.projects, { id: '', n: 'General' }].map((p) => ({ label: p.n, on: p.id === b.form.elements.p.value, run: () => { b.form.elements.p.value = p.id; Parts.swap($('notePT'), p.n); } })), { label: 'Project', by: b.closest('.fld'), wide: true, keys }),
  newProject: () => projectForm(null, $('sheet').inert ? null : sheet.now), rename: () => projectForm(project()),
  projMenu: (b, keys) => Parts.menu($('pp'), b, [{ label: 'Rename project', icon: I('pen'), run: act.rename }, { label: 'Delete project', icon: I('bin'), red: true, run: act.delProject }], { label: 'Project options', keys }),
  delProject() { const p = project(), notes = S.notes.filter((n) => n.p === p.id), old = S.project; S.projects = S.projects.filter((x) => x !== p); S.notes = S.notes.filter((n) => n.p !== p.id); S.project = ''; draw.context(); refocus(null); toast(`Deleted ${p.n} and ${count(notes.length, 'note')}`, () => { S.projects.push(p); S.notes.unshift(...notes); S.project = old; draw.context(); }); },
  upgrade, basic: () => upgrade(), toContext: () => { go('context'); $('t-context').focus({ preventScroll: true }); },
  credits: () => sheet('Credits', `<div class="grp"><div class="row"><span class="tx"><b>Left this month</b></span><span class="val">${left()} of ${PLANS[plan()].credits}</span></div><div class="row"><span class="tx"><b>Resets</b></span><span class="val">In 12 days</span></div></div><h3 class="day">What an upgrade costs</h3><div class="grp">${Object.values(MODES).map((m) => `<div class="row"><span class="tx"><b>${m[0]}</b></span><span class="val">${count(m[1], 'credit')}</span></div>`).join('')}<div class="row"><span class="tx"><b>Basic rewrite</b></span><span class="val">Free</span></div></div><button class="ghost wide" style="margin-top:14px" data-do="plans">See plans</button>`),
  see: () => sheet(`What ${site || 'the AI'} gets`, `<p style="color:var(--soft)">This goes above your message. You can still edit it there.</p><div class="paper" style="background:#ffffff12;max-height:min(230px,34cqh);overflow:auto" tabindex="0">${esc(attached())}</div>${meter()}${S.added === key() || !site ? '' : '<button class="cta wide" data-do="addSeen">Add to my message</button>'}`),
  addSeen() { close(); act.add(); }, choose() { toast('Opens checkout in a new tab'); },
  rules: () => page(`${pageBar('Rules')}<h1 class="title">${esc(pname())}</h1><p class="meta">Checks a reply only when you ask.</p><div class="grp" style="margin-top:16px">${RULES.map((r) => `<div class="row"><span class="tx"><b>${r[0]}</b></span></div>`).join('')}</div>`, `<button class="cta" data-do="check" ${insertable()}>Check the last reply</button>`, 'rules'),
  check: () => sheet('1 of 3 rules broken', `<div class="grp">${RULES.map((r) => `<div class="row"><span style="color:${r[1] ? 'var(--ok)' : 'var(--bad)'}">${I(r[1] ? 'ok' : 'x', 18)}</span><span class="tx wrap"><b>${r[0]}</b>${r[2] ? `<small>${r[2]}</small>` : ''}</span></div>`).join('')}</div><button class="cta wide" data-do="askFix">Ask for a fix</button>`),
  askFix() { close(false); back(); insert('Rewrite your last reply. Do not use the word “best”.', 'Request added to your message'); },
  newNote() { if (plan() === 'Free' && S.notes.length >= 5) return sheet('All 5 notes are used', '<p style="color:var(--soft)">The Free plan keeps 5 notes. Delete one you no longer need, or move to Plus for 50.</p><button class="cta wide" data-do="plans">See plans</button><button class="ghost wide" style="margin-top:8px" data-do="close">Not now</button>'); noteForm(null); }, delNote() { close(false); refocus(null); remove('notes', noteForm.n, 'Note deleted'); },
  add() { S.added = key(); $('chip').hidden = false; $('chip').innerHTML = `${I('context', 15)}${esc(pname())}: ${esc(inUse().map((n) => n.t).join(', '))}`; draw[S.tab](); if (S.tab === 'home') $('plusBtn').focus({ preventScroll: true }); },
  remove() { S.added = null; $('chip').hidden = true; draw[S.tab](); if (S.tab === 'home') $('plusBtn').focus({ preventScroll: true }); },
  newPrompt() { sheet('New prompt', '<form id="promptF"><div class="grp"><label class="fld"><span>Title</span><input name="t" required maxlength="120" autocomplete="off" placeholder="Meeting summary"></label><label class="fld"><span>Prompt</span><textarea name="b" required style="height:168px" placeholder="Write a newsletter for {{client}} about {{topic}}."></textarea></label></div><p class="why">Put a word in {{double braces}} to be asked for it each time.</p><button class="cta wide">Save prompt</button></form>'); $('sheet').querySelector('input').focus({ preventScroll: true }); },
  chat: () => toast('Opens that chat in a new tab'),
  used(b) { detail.h.seen = !detail.h.seen; detail(detail.h.id, detail.view); if (detail.h.seen) setTimeout(() => b.parentElement.scrollIntoView({ block: 'nearest', behavior: Parts.calm.matches ? 'auto' : 'smooth' }), 290); }, clearDay() { S.q.day = 0; draw.history(); $('historyQ').focus(); },
  async syncNow(b) { if (sync.on) return; $('syncI').innerHTML = Parts.ring('busy', 20); $('syncT').textContent = 'Syncing'; const ok = await sync(); if (!$('syncT')) return; $('syncI').firstChild.dataset.s = ok ? 'ok' : 'bad'; $('syncT').textContent = ok ? 'Up to date' : "Couldn't sync. Check your connection."; },
  clearQ() { S.q[S.tab] = ''; $(S.tab + 'Q').value = ''; draw[S.tab](); $(S.tab + 'Q').focus(); },
  historyMenu: (b, keys) => Parts.menu($('pp'), b, [...(guest() ? [] : [{ label: 'Sync now', icon: I('again'), run: async () => ((await sync()) ? toast('Up to date') : noSync()) }]), { label: 'Clear history', icon: I('bin'), red: true, run: act.clearAsk }], { label: 'History options', keys }),
  clearAsk: () => sheet('Clear all history?', `<p style="color:var(--soft)">This deletes ${count(S.history.length, 'upgrade')} from this device${guest() ? '' : ' and your account'}. You can’t undo it. Saved prompts stay.</p><button class="cta wide" data-do="clearH">Clear history</button><button class="ghost wide" style="margin-top:8px" data-do="close">Keep history</button>`),
  clearH() { S.history = []; close(false); draw.history(); refocus(null); toast('History cleared'); },
  insertH(b) {
    const h = detail.h, t = detail.view === 'old' ? h.from : h.text; if (!h.fresh) return insert(t);
    if (h.site !== site) return gone(h.site, t);
    if (S.draft.trim() !== h.from && !h.sure) return ask('You wrote in the chat after this upgrade started. Replacing removes that.', 'Replace anyway', () => { h.sure = true; act.insertH($('push').querySelector('[data-do=insertH]')); });
    const undo = change(t); h.fresh = false; b.ariaDisabled = true;
    Parts.fly(b, $('pp'), () => { Parts.state(b, 'ok', 'Replaced'); Parts.sound.play('done'); setTimeout(() => { if (detail.h === h && pageKind === 'detail') back(); toast('Message replaced', undo); }, 620); });
  }, copyH(b) { copy(detail.view === 'old' ? detail.h.from : detail.h.text, b); },
  saveH(b) { const at = S.library.findIndex((l) => l.b === detail.h.text); if (at >= 0) return toast('Already in your Library'); S.library.unshift({ id: ++uid, t: headline(detail.h), b: detail.h.text }); b.innerHTML = I('saved'); b.ariaLabel = 'Saved to Library'; toast('Saved to Library'); },
  itemMenu: (b, keys) => Parts.menu($('pp'), b, [{ label: 'Delete from history', icon: I('bin'), red: true, run: act.delH }], { label: 'More', keys }),
  delH() { back(); remove('history', detail.h, 'Deleted from history'); },
  delP() { const l = S.library.find((x) => x.id === act.id); close(false); if (!$('push').inert) back(); refocus(null); remove('library', l, 'Prompt deleted'); },
  undo() { const f = toast.undo; $('toast').hidden = true; f?.(); if ($('sheet').inert) refocus(null); },
  asked() { close(false); ask.run(); if (!$('push').inert) return; refocus(null); }, copyGone(b) { copy(gone.text, b); }, backTo() { $('dSite').value = site = gone.at; close(); draw[S.tab](); },
  example() { toast('Example added', change('write landing page copy for my scheduling tool')); }, tipOff() { S.first = false; draw.home(); },
  signOut() { back(); demo = 'new'; $('dState').value = 'new'; welcome('in'); },
  signIn: () => welcome('wait'), signedIn() { welcome.guest = false; if (welcome.known) enter(); else welcome(0); }, skipIn() { welcome.guest = true; welcome(0); },
  signInNow() { close(false); if (!$('push').inert) back(); welcome.known = true; welcome('wait'); }, async retry(b) { Parts.state(b, 'busy', 'Trying'); await wait(700); if (demo !== 'offline') return; demo = ''; $('dState').value = ''; go(S.tab); refocus(null); toast('Up to date'); }, cancelIn() { if (welcome.known) { welcome.known = false; $('start').inert = true; layer(); refocus(null); } else welcome('in'); }, lastStep: () => welcome(1), nextStep: () => (welcome.k < 1 ? welcome(welcome.k + 1) : enter())
};
$('pp').addEventListener('click', (e) => {
  if (e.target === $('veil')) return close();
  const b = e.target.closest('button'); if (!b || b.ariaDisabled === 'true' || b.type === 'submit' && b.form) return; const d = b.dataset;
  if (d.tab) go(d.tab);
  else if (d.strategy) { S.strategy = d.strategy; draw.home(); }
  else if (d.on) { const n = S.notes.find((x) => x.id === +d.on); n.on = !n.on; Parts.sound.play(n.on ? 'on' : 'off'); draw.context(); }
  else if (d.day) { back(); go('history'); S.q.day = +d.day; draw.history(); $('p-history').scrollTop = 0; $('t-history').focus({ preventScroll: true }); }
  else if (d.pref) { S.prefs[d.pref] = !S.prefs[d.pref]; b.ariaChecked = S.prefs[d.pref]; if (d.pref === 'sound') Parts.sound.on = S.prefs.sound; Parts.sound.play(S.prefs[d.pref] ? 'on' : 'off'); }
  else if (d.tone) { S.tone = d.tone; draw.home(); (pick.moving ? picked : chosen)(b); }
  else if ('proj' in d) { S.project = d.proj; draw[S.tab](); pill(); (pick.moving ? picked : chosen)(b); }
  else if (d.plan) plans(d.plan);
  else if (d.open) detail(d.open); else if (d.view) detail(detail.h.id, d.view);
  else if (d.chip) chip(b, d.chip);
  else if (d.site) { $('dSite').value = site = d.site; draw[S.tab](); toast(`${site} opens in a new tab`); }
  else if (d.prompt) promptPage(d.prompt); else if (d.note) noteForm(S.notes.find((n) => n.id === +d.note));
  else if (d.insert) { const l = S.library.find((x) => x.id === +d.insert); if (blanks(l.b).length) fillForm(l); else send(b, l.b); }
  else if (d.copy) copy(S.library.find((l) => l.id === +d.copy).b, b);
  else if (d.more) { act.id = +d.more; Parts.menu($('pp'), b, [{ label: 'Delete prompt', icon: I('bin'), red: true, run: act.delP }], { label: 'More', keys: !e.detail }); }
  else if (d.do) act[d.do](b, !e.detail);
});
/** A quick change is a new rewrite: it takes a moment and uses credits. Taking one off goes back to the text before it. */
async function chip(b, k) {
  const h = detail.h, on = h.on.includes(k); if (chip.busy) return;
  if (!on) { if (left() < h.ai) return toast('Not enough credits', null, true); chip.busy = true; b.dataset.s = 'busy'; b.ariaBusy = true; $('push').querySelector('.paper').classList.add('wait'); await wait(700); chip.busy = false; S.credits -= h.ai; }
  h.on = on ? h.on.filter((x) => x !== k) : [...h.on, k]; h.text = Object.keys(CHIPS).filter((x) => h.on.includes(x)).reduce((t, x) => CHIPS[x][1](t), h.base); if (detail.h !== h || pageKind !== 'detail') return; /* paid for, so History keeps it */ detail(h.id, detail.view); if (!on) $('live').textContent = 'Changed';
}
/** How much of these notes an upgrade reads, after beUI's context-meter, with the extension's real limits. */
function meter() {
  const f = fits(), sum = f.reduce((t, x) => t + x.got, 0), k = sum / FITS.all, tone = f.some((x) => x.cut) ? 'var(--warn)' : 'var(--ink)', a = (i) => [1, 0.62, 0.4, 0.26][i % 4];
  return `<section class="fits" aria-label="What an upgrade reads"><div class="hd"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" style="stroke-width:3"><circle cx="13" cy="13" r="10" stroke="#ffffff24"/><circle cx="13" cy="13" r="10" pathLength="1" stroke="${tone}" stroke-dasharray="${Math.max(0.02, k)} 1"/></svg><span class="tx wrap"><b>${sum.toLocaleString('en')} of ${FITS.all.toLocaleString('en')} characters</b><small>The most an upgrade reads from notes</small></span></div><div class="bar4" aria-hidden="true">${f.map((x, i) => `<i style="width:${x.got / FITS.all * 100}%;opacity:${a(i)}"></i>`).join('')}</div><ul>${f.map((x, i) => `<li><i style="opacity:${a(i)}" aria-hidden="true"></i><span>${esc(x.n.t)}</span><small>${x.got ? '' : 'Left out, '}${x.cut && x.got ? `First ${x.got.toLocaleString('en')} of ` : ''}${x.n.b.length.toLocaleString('en')}</small></li>`).join('')}</ul></section>`;
}
$('pp').addEventListener('submit', async (e) => {
  e.preventDefault(); const form = e.target, f = Object.fromEntries(new FormData(form)), id = form.id, btn = form.querySelector('.cta'); if (btn.ariaDisabled === 'true') return;
  for (const k of Object.keys(f)) if (k !== 'p' && !f[k].trim()) { form.elements[k].value = ''; return form.reportValidity(); }
  if (id === 'fillF') { const keys = blanks(fillForm.l.b), text = fillForm.l.b.replace(/\{\{\s*([^{}]{1,40}?)\s*\}\}/g, (m, k) => f['v' + keys.indexOf(k)].trim()); return send(btn, text, () => { if (!form.isConnected || $('sheet').inert) return; close(false); if (!$('push').inert) back(); refocus(null); }); }
  const n = noteForm.n, p = projectForm.p; Parts.state(btn, 'busy', 'Saving'); form.querySelector('.failed')?.remove(); await wait(420);
  if (demo === 'offline') { Parts.state(btn, 'bad', 'Try again'); return btn.insertAdjacentHTML('beforebegin', '<p class="why warn failed" role="alert">Couldn’t save. Check your connection. Your text is still here.</p>'); }
  if (demo === 'empty') { demo = ''; $('dState').value = ''; S.history = []; S.library = []; S.notes = []; }
  if (id === 'promptF') S.library.unshift({ id: ++uid, t: f.t.trim(), b: f.b.trim() });
  if (id === 'noteF') { if (n) Object.assign(n, { t: f.t.trim(), b: f.b.trim(), p: f.p }); else S.notes.push({ id: ++uid, t: f.t.trim(), b: f.b.trim(), p: f.p, on: true }); }
  if (id === 'projF') { if (p) p.n = f.n.trim(); else { const x = { id: 'n' + ++uid, n: f.n.trim() }; S.projects.push(x); S.project = x.id; pill(); } }
  Parts.state(btn, 'ok', 'Saved'); Parts.sound.play('done'); $('live').textContent = 'Saved'; draw[S.tab](); await wait(480); if (form.isConnected && !$('sheet').inert) close();
});
for (const k of ['history', 'library']) $(k + 'Q').addEventListener('input', (e) => { S.q[k] = e.target.value; draw[k](); });
$('pp').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('sheet').inert) { if (sheet.now.back) act.sheetBack(); else close(); } else if (!$('push').inert) back(); else if (S.q[S.tab]) act.clearQ(); else return; e.preventDefault(); return; }
  const g = e.target.closest('[role=radiogroup],[role=tablist]'), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (g && step) { e.preventDefault(); const all = [...g.querySelectorAll('button')], n = all[(all.indexOf(e.target) + step + all.length) % all.length]; n.focus(); pick.moving = true; n.click(); pick.moving = false; }
  const dayB = e.target.closest('[data-day]');
  if (dayB && (step || e.key === 'Home' || e.key === 'End')) { e.preventDefault(); const all = [...$('cal').querySelectorAll('[data-day]')], i = all.indexOf(dayB), n = e.key === 'Home' ? all[0] : e.key === 'End' ? all.at(-1) : all[Math.min(all.length - 1, Math.max(0, i + step))]; dayB.tabIndex = -1; n.tabIndex = 0; n.focus(); }
  if (e.key === 'Tab' && !$('sheet').inert) { const f = [...$('sheet').querySelectorAll('button,input,textarea,select,[tabindex="0"]')].filter((x) => !x.disabled && x.tabIndex >= 0 && !x.closest('[inert]')), a = document.activeElement; if (e.shiftKey ? a === f[0] || a === $('sheet') : a === f.at(-1)) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); } }
});

/* ---------- the dashboard's heatmap, same settings as web/src/components/home/WorkspaceHero.tsx ---------- */
let makeHeat;
/** The star lights up while a message is upgraded, and is thrown away after. */
function spark() { if (makeHeat) { mounts.busy = makeHeat('heat3', 1.5, 0.12, -0.02, 2000); mounts.busy.setSpeed(calm.matches ? 0 : 1.5); } }
function dim() { mounts.busy?.dispose(); mounts.busy = null; }
const mounts = {}, calm = matchMedia('(prefers-reduced-motion:reduce)');
/** Runs only where it can be seen: a side panel stays open for hours. */
function heat() {
  const run = !document.hidden && !calm.matches, home = S.tab === 'home' && !$('app').inert && $('p-home').scrollTop < 190;
  mounts.hero?.setSpeed(run && home ? 0.25 : 0); mounts.start?.setSpeed(run && !$('start').inert && !$('heat2').hidden ? 0.25 : 0);
}
document.addEventListener('visibilitychange', heat); calm.addEventListener('change', heat);
(async () => {
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0A0A0A"/><path d="M16 4C16 13 21 16 28 16C21 16 16 19 16 28C16 19 11 16 4 16C11 16 16 13 16 4Z" fill="#FFFFFF"/></svg>');
  const { blob } = await Paper.toProcessedHeatmap(icon), img = new Image(); img.src = URL.createObjectURL(blob); await img.decode();
  const c = Paper.getShaderColorFromString, make = (id, scale, x, y, frame) => { const d = document.createElement('div'); $(id).append(d); return new Paper.ShaderMount(d, Paper.heatmapFragmentShader, { u_image: img, u_contour: 1, u_angle: 90, u_noise: 1, u_innerGlow: 0.75, u_outerGlow: 0.25, u_colorBack: c('#080808'), u_colors: [c('#ffffff'), c('#000000')], u_colorsCount: 2, u_fit: Paper.ShaderFitOptions.contain, u_offsetX: x, u_offsetY: y, u_originX: 0.5, u_originY: 0.5, u_rotation: 0, u_scale: scale, u_worldHeight: 0, u_worldWidth: 0 }, undefined, 0, frame, 1, 1.5e6, ['u_image']); };
  makeHeat = make; mounts.hero = make('heat1', 2.1, 0.24, 0.02, 3500); mounts.start = make('heat2', 1.5, 0.12, -0.02, 3500); heat();
})().catch((e) => console.warn('No heatmap here:', e.message));

$('dState').onchange = (e) => { const tab = S.tab; S.prefs.auto = true; setDemo(e.target.value); welcome.known = welcome.guest = false; $('chip').hidden = true; Parts.shut(false, true); $('sheet').inert = $('push').inert = true; $('veil').hidden = true; $('push').style.pointerEvents = ''; opener = []; for (const k of ['history', 'library']) $(k + 'Q').value = ''; $('start').inert = true; if (demo === 'new' || demo === 'late') { go('home'); welcome(demo === 'new' ? 'in' : 'late'); } else { layer(); go(tab); } };
$('dLater').onchange = (e) => { later = e.target.checked; draw[S.tab](); };
$('dSite').onchange = (e) => { site = e.target.value; pill(); S.added = null; $('chip').hidden = true; if (pageKind === 'detail') detail(detail.h.id, detail.view); if (pageKind === 'prompt') promptPage(promptPage.l.id); draw[S.tab](); };
$('dW').onchange = (e) => $('side').style.setProperty('--w', e.target.value + 'px');
pill();
const asked = new URLSearchParams(location.search);
go(asked.get('tab') || 'home');
if (asked.get('state')) { $('dState').value = asked.get('state'); $('dState').onchange({ target: $('dState') }); }
}
