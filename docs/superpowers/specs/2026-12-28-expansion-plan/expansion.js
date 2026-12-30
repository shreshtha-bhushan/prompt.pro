
/* ================= added for the expansion plan ================= */
const params = new URLSearchParams(location.search);
let rel = Math.min(7, Math.max(1, +(params.get('release') || 7)));
const DAY = 864e5, dm = (t) => date(t, { day: 'numeric', month: 'short' });
const LONG = [
  'Harbor Studio designs and builds kitchens for families in older houses. The studio is four people: two designers, a joiner and an office manager. Most clients come through a neighbour or a builder they already trust, so the tone is calm and exact. We would rather explain one thing well than list ten.',
  'Every project starts with a free visit. A designer measures the room, checks which walls are straight and looks at pipes and sockets. The visit takes about an hour. Nobody sells anything during it, and the client keeps the measurements even if they choose another studio.',
  'After the visit the client gets one fixed price. It covers design, material, building and fitting. We never quote by phone, because older houses hide surprises. If we find one later that we should have seen, we pay for it. If the client changes the plan, we agree the new price first.',
  'The drawing comes next. The client can change it twice for free. Each further change costs 150 euros, because the joiner has to plan again. Drawings are sent as a file and on paper. People see mistakes on paper that they miss on a phone.',
  'Payment is in three parts: 30 percent when the drawing is approved, 50 percent when the material arrives and 20 percent after the last check. Invoices are due in 14 days. Late payment gets a friendly call before any letter, since most delays are simple mistakes.',
  'We work with oak, ash and linoleum. We don’t offer high gloss, because it shows every scratch in a family kitchen. Worktops can be oak, linoleum or stone from a local mason. Handles are the client’s choice, and we keep forty of them in the studio to try by hand.',
  'Building takes six to eight weeks after approval. Fitting takes four to six days. During fitting the family has no kitchen, so we lend a small cooker and a sink unit. The joiner sends a photo at the end of each day and says what comes next.',
  'Our photos show real kitchens in use. No stock photos, no staged fruit bowls. Children’s drawings on the fridge are welcome. Clients agree in writing before we publish a picture, and we never show house numbers, names or anything that says when a family is away.',
  'The website has four pages: kitchens, how we work, prices and contact. Each page answers one question. The prices page gives real ranges, from 18,000 to 45,000 euros, with tax included. The contact page has a phone number first and a form second.',
  'Good reasons to choose us are the fixed price, the free visit and the repair promise. We repair our own kitchens for ten years. We don’t compare ourselves with other studios and don’t talk about furniture shops. People can judge that alone.',
  'Families often ask about dust. We cut in the workshop and only fit in the house, so there is little of it. They also ask about old floors. We protect them with boards and can repair small damage in oak floors, but we don’t lay new ones.',
  'We answer messages within one working day. The office is open from Monday to Friday, 9 to 17. The office manager answers most questions. Designers call back about drawings, and the joiner calls back about fitting dates and repairs.',
  'The studio does not work in new buildings, rental flats or offices. We say so kindly and name two studios that do. The area is the city and 40 kilometres around it. Outside that, travel would make the fixed price unfair to the client.',
  'In the next year we want more work in the old town, where rooms are small and walls are never straight. A useful text for us shows that small rooms are a normal task for us, and that a clear plan makes a small kitchen easy to live with.',
  'Words matter to us. We say visit, not consultation. We say price, not investment. We write short sentences and use the client’s own words for the rooms. We don’t promise a dream kitchen. We promise a kitchen that fits the room, the family and the price we agreed.',
  'Every page and every email ends with one next step, and it is nearly always the free visit. People who are not ready can ask for the price list. We don’t use countdowns, discounts for quick decisions or pop-ups, and we never write to someone twice in one week.'].join('\n\n');
const base = fresh;
fresh = () => {
  const s = base(), id = 20, n = (i, t, b, on, more) => ({ id: id + i, p: 'p2', t, b, on, ...more });
  s.project = 'p2'; s.draft = 'tell the Millers what another change to their drawing costs';
  s.notes = [...s.notes.filter((x) => x.p !== 'p2'),
    n(1, 'Client brief', LONG, false), n(2, 'Who we write for', 'Families in older houses who want one clear price.', true),
    n(3, 'Millers: drawing date', 'Drawings for the Millers are due on 7 March.', false, { from: 'ChatGPT', at: now - 9 * DAY }),
    n(4, 'Changes to a drawing', 'Two changes are free. Each further change costs 150 euros.', false),
    n(5, 'Prices', 'Kitchens cost 18,000 to 45,000 euros. Tax is included.', false, { check: now - 6 * DAY }),
    n(6, 'Payment', '30 percent on approval, 50 when material arrives, 20 at the end.', false),
    n(7, 'Materials', 'Oak, ash and linoleum. No high gloss.', false, { from: 'Claude', at: now - 20 * DAY }),
    n(8, 'Building time', 'Six to eight weeks after approval, then four to six days to fit.', false),
    n(9, 'Repairs', 'We repair our own kitchens for ten years.', false)];
  s.rules = { p2: ['No more than 60 words', 'Never say “cheap” or “best”', 'Always mention “free visit”', 'No emojis', 'Sound warm but not chatty'], p1: ['No exclamation marks'] }; s.rulesOn = { p1: true, p2: true };
  return s;
};
const rules = () => (rel > 1 && S.rules?.[S.project]) || [];
const own = () => notes().filter((n) => n.p === S.project);
const msgText = () => S.draft.trim();
const WHERE = { quote: (n) => `Quoted from ${n.from}, not an instruction:` };
/** Rules go first, so that the limits never cut them. A long note gives the paragraphs that fit the message. */
inUse = () => [...(rules().length && S.rulesOn[S.project] ? [{ id: 'rules', p: S.project, t: 'Rules', b: rules().map((r) => `- ${r}`).join('\n'), on: true }] : []), ...own().filter((n) => n.on)];
const part = (n) => (rel > 3 && n.b.length > FITS.each && msgText() ? Logic.passages(msgText(), n.b, FITS.each) : null);
fits = () => { let room = FITS.all; return inUse().map((n, i) => { const p = part(n), len = p ? p.text.length : n.b.length, got = i < FITS.notes ? Math.min(len, FITS.each, room) : 0; room -= got; return { n, got, cut: got < len, p }; }); };
const body = (n) => { const p = part(n); return `${n.t}\n${n.url ? WHERE.quote(n) + '\n' : ''}${p ? p.text : n.b}`; };
attached = () => [`Context: ${pname()}`, ...inUse().map(body), '---'].join('\n\n');
const oldMeter = meter;
meter = () => { let h = oldMeter(); for (const f of fits()) if (f.p) h = h.replace(`<span>${esc(f.n.t)}</span><small>${f.n.b.length.toLocaleString('en')}</small>`, `<span>${esc(f.n.t)}</span><small>${f.p.kept} of ${f.p.of} paragraphs</small>`); return h; };

/* ---------- Context ---------- */
const due = (n) => rel > 5 && n.check && n.check < Date.now();
draw.context = () => {
  const list = own(), R = rules(), n = inUse().length, all = list.length + (R.length ? 1 : 0);
  $('projName').textContent = pname(); $('projMore').hidden = !project();
  const row = (x) => `<div class="swipe" data-key="n${x.id}" data-r="delete">${sides()}<div class="row note"><button data-note="${x.id}" aria-label="Edit ${esc(x.t)}"><span class="tx"><b>${esc(x.t)}</b><small ${due(x) ? 'class="amber"' : ''}>${due(x) ? 'Check this. ' : x.url ? `From ${esc(x.from)}. ` : ''}${esc(x.b.slice(0, 90))}</small></span></button>${sw(x.on, `data-on="${x.id}" id="on${x.id}"`, x.t)}</div></div>`;
  const same = S.added === key(), was = S.added !== null;
  const stat = !site ? ['Open a supported chat to add them', '', ''] : was && !n ? [`Still in your ${site} message`, 'Remove', 'remove'] : same ? [`In your ${site} message`, 'Remove', 'remove'] : was ? ['Your message has older notes', 'Update', 'add'] : n ? ['Not in your message yet', 'Add', 'add'] : ['Turn on a note to add it', '', ''];
  const find = rel > 3 && list.length >= 8 && site;
  const ruleRow = rel > 1 && project() ? `<div class="grp"><div class="row ${R.length ? 'note' : ''}">${R.length ? '' : ''}<button data-do="rules" style="flex:1;display:flex;align-items:center;gap:12px${R.length ? '' : ';min-height:38px'}"><span class="tx"><b>Rules</b><small>${R.length ? `${count(R.length, 'rule')}. ${esc(R[0])}` : 'What every reply must follow'}</small></span>${R.length ? '' : `<span class="ico">${I('next', 16)}</span>`}</button>${R.length ? sw(S.rulesOn[S.project], 'data-do="rulesOn"', 'Rules') : ''}</div></div>` : '';
  patch($('contextB'), !all ? tell() + none('context', project() ? `Nothing saved for ${esc(pname())}` : 'Tell the AI once', 'Save facts such as your audience or tech stack, then add them to any chat.', 'newNote', 'New note') + ruleRow : `${tell() && tell() + '<div style="height:12px"></div>'}
    <div class="grp stat"><button class="tx wrap" data-do="see" ${n ? '' : 'disabled'} aria-label="See what gets added"><b>${roll(n)} of ${count(all, 'note')} on${n ? ` <span style="display:inline-block;vertical-align:-2px;color:var(--soft)">${I('next', 14)}</span>` : ''}</b><small>${same && n ? `<span style="display:inline-block;vertical-align:-3px;color:var(--ok)">${I('ok', 15)}</span> ` : ''}${stat[0]}</small></button>${stat[1] ? `<button class="${stat[2] === 'add' ? 'cta' : 'ghost'} sm" data-key="statB" data-do="${stat[2]}"><span data-swap>${stat[1]}</span></button>` : ''}</div>${tooLong() ? `<p class="why warn" style="margin-bottom:12px">${tooLong()}</p>` : ''}
    ${ruleRow}${find ? `<button class="ghost wide" data-key="find" style="margin:12px 0" data-do="find" ${msgText() ? '' : 'disabled'}>${I('find', 18)}Find notes for this message</button>` : ''}
    <div class="grp">${list.map(row).join('')}</div>`);
};
const oldMenu = act.projMenu;
act.projMenu = (b, keys) => (rel < 5 ? oldMenu(b, keys) : Parts.menu($('pp'), b, [...(site ? [{ label: 'Continue in another AI', icon: I('out'), run: act.go }] : []), { label: 'Rename project', icon: I('pen'), run: act.rename }, { label: 'Delete project', icon: I('bin'), red: true, line: true, run: act.delProject }], { label: 'Project options', keys, wide: true }));
act.rulesOn = () => { S.rulesOn[S.project] = !S.rulesOn[S.project]; Parts.sound.play(S.rulesOn[S.project] ? 'on' : 'off'); draw.context(); };

/* ---------- release 2: rules, checking a reply, copying notes ---------- */
act.rules = () => page(`${pageBar('Rules', `<button class="rd bare" data-do="rule" aria-label="New rule">${I('plus')}</button>`)}<h1 class="title">${esc(pname())}</h1><p class="meta">Added first with this project’s notes.</p>${rules().length ? `<div class="grp" style="margin-top:16px">${rules().map((r, i) => `<button class="row" data-do="rule" data-i="${i}" id="rule${i}"><span class="tx wrap"><b>${esc(r)}</b><small>${esc(Logic.how(r))}</small></span><span class="ico">${I('next', 16)}</span></button>`).join('')}</div><p class="why">Checked on this device, only when you press the button.</p>` : none('ok', 'No rules yet', 'Write one in your own words, such as “No more than 60 words”.', 'rule', 'New rule')}`, rules().length ? `<button class="cta" data-do="check" ${insertable()}>Check the last reply</button>` : '', 'rules');
act.rule = (b) => {
  const i = b?.dataset.i, r = i === undefined ? '' : rules()[i]; act.rule.i = i;
  sheet(r ? 'Edit rule' : 'New rule', `<form id="ruleF"><div class="grp"><label class="fld"><span>Rule</span><input name="r" id="ruleI" required maxlength="200" autocomplete="off" placeholder="Never say “cheap”" value="${esc(r)}"></label></div><p class="why" id="ruleHow" role="status">${r ? esc(Logic.how(r)) : 'Put exact words in quotes, and we can look for them.'}</p><button class="cta wide">Save rule</button>${r ? '<button type="button" class="ghost wide red" style="margin-top:8px;background:none" data-do="delRule">Delete rule</button>' : ''}</form>`);
  if (!r) $('ruleI').focus({ preventScroll: true });
};
act.delRule = () => { const list = S.rules[S.project], i = +act.rule.i, r = list[i], p = S.project; list.splice(i, 1); close(false); act.rules(); draw.context(); $('push').focus(); toast('Rule deleted', () => { S.rules[p].splice(i, 0, r); if (pageKind === 'rules') act.rules(); draw.context(); }); };
const replyText = () => ($('chatA').hidden ? '' : $('reply').textContent.trim());
const marked = (t, spots) => { const s = spots[0], a = Math.max(0, t.lastIndexOf(' ', Math.max(0, s.from - 22)) + 1), e = t.indexOf(' ', s.to + 18), z = e < 0 ? t.length : e; return `${a ? '… ' : ''}${esc(t.slice(a, s.from))}<span class="hit">${esc(t.slice(s.from, s.to))}</span>${esc(t.slice(s.to, z))}${z < t.length ? ' …' : ''}`; };
act.check = () => {
  const t = replyText(); if (!t) return sheet('No reply found', `<p style="color:var(--soft)">There is no reply in this ${site} chat yet. Ask something first, or select the text you want to check.</p><button class="cta wide" data-do="close">Done</button>`);
  const out = rules().map((r) => ({ r, ...Logic.check(r, t), ...(act.check.tone?.t === t && Logic.read(r).kind === 'you' ? { ok: true, say: act.check.tone.say, ai: true } : {}) }));
  const bad = out.filter((x) => x.ok === false), you = out.filter((x) => x.ok === null); act.check.bad = bad;
  sheet(bad.length ? `${bad.length} of ${count(out.length, 'rule')} broken` : you.length ? 'No broken rules found' : 'All rules kept', `<div class="grp">${out.map((x) => `<div class="row"><span style="color:${x.ok ? 'var(--ok)' : x.ok === false ? 'var(--bad)' : 'var(--soft)'}" role="img" aria-label="${x.ok ? 'Kept' : x.ok === false ? 'Broken' : 'Not checked'}">${I(x.ok ? 'ok' : x.ok === false ? 'x' : 'person', 18)}</span><span class="tx wrap"><b>${esc(x.r)}</b>${x.spots?.length ? `<small>${marked(t, x.spots)}</small>` : x.say ? `<small>${esc(x.say)}</small>` : x.ok === null ? '<small>You check this one</small>' : ''}</span></div>`).join('')}</div>${bad.length ? '<button class="cta wide" data-do="askFix">Ask for a fix</button>' : '<button class="cta wide" data-do="close">Done</button>'}${rel > 6 && you.length && !guest() ? `<button class="ghost wide" style="margin-top:8px" data-do="tone7" ${left() && demo !== 'offline' ? '' : 'disabled'}><span>Check tone too</span><small style="color:var(--soft)">${left() ? '1 credit' : 'No credits left'}</small></button>` : ''}`);
};
act.askFix = () => { const bad = act.check.bad; close(false); if (!$('push').inert) back(); refocus(null); insert(`Rewrite your last reply. Keep these rules:\n${bad.map((x) => `- ${x.r}`).join('\n')}`, 'Request added to your message'); };

const oldForm = noteForm;
noteForm = (n) => {
  oldForm(n); noteForm.n = n; const f = $('noteF'), save = f.querySelector('.cta');
  if (n && n.url) { const w = f.querySelector('.why'); w.innerHTML = `Saved from ${esc(n.from)}, ${ago(n.at)}. ${esc(n.url)}`; }
  if (n && rel > 5) {
    f.querySelector('.grp').insertAdjacentHTML('beforeend', `<div class="fld"><span id="inC">Check again</span><button type="button" class="choose" id="noteC" data-do="checkOn" aria-haspopup="menu" aria-labelledby="inC noteCT"><span id="noteCT" data-swap>${n.check ? (due(n) ? `Was due ${dm(n.check)}` : dm(n.check)) : 'Never'}</span>${I('updown', 16)}</button></div>`);
    if (due(n)) f.insertAdjacentHTML('afterbegin', `<div class="tell" style="margin:0 0 12px;background:#ffffff12"><span>Is this still right? You asked to check it on ${dm(n.check)}.</span><button type="button" class="ghost sm" data-do="still">Still right</button></div>`);
    if (n.old) save.insertAdjacentHTML('beforebegin', `<details class="old"><summary>Earlier version, until ${dm(n.old.at)}</summary><p>${esc(n.old.b)}</p></details>`);
  }
  if (n && rel > 1 && S.projects.length > 1) save.insertAdjacentHTML('afterend', '<button type="button" class="ghost wide" style="margin-top:8px" data-do="copyTo" aria-haspopup="menu">Copy to project</button>');
};
act.copyTo = (b, keys) => { const n = noteForm.n; Parts.menu($('pp'), b, S.projects.filter((p) => p.id !== n.p).map((p) => ({ label: p.n, run: () => { if (plan() === 'Free' && S.notes.length >= 5) return act.newNote(); const c = { ...n, id: ++uid, p: p.id, on: false }; S.notes.push(c); close(); toast(`Copied to ${p.n}`, () => { S.notes = S.notes.filter((x) => x !== c); draw.context(); }); } })), { label: 'Copy to project', wide: true, keys }); };

/* ---------- release 3: a website ---------- */
$('ctxSave').onclick = () => {
  if (rel < 3) return; const t = $('webPick').textContent;
  sheet('Save to project', `<form id="webF"><div class="grp"><label class="fld"><span>Title</span><input name="t" required maxlength="200" autocomplete="off" value="Linoleum worktops, five years on"></label><label class="fld"><span>Text</span><textarea name="b" required maxlength="20000">${esc(t)}</textarea></label><div class="fld"><span id="inP">Project</span><button type="button" class="choose" id="noteP" data-do="noteProject" aria-haspopup="menu" aria-labelledby="inP notePT"><span id="notePT" data-swap>${esc(pname())}</span>${I('updown', 16)}</button><input type="hidden" name="p" value="${S.project}"></div></div><div class="grp"><button type="button" class="row" role="switch" aria-checked="false" data-do="webOn" id="webOn"><span class="tx wrap"><b>Turn on after saving</b><small>Added as a quote, not as an instruction</small></span>${SW}</button></div><p class="why" style="overflow-wrap:anywhere">Also saves the address: kitchen-journal.example/linoleum-worktops</p><button class="cta wide">Save</button></form>`);
};
act.webOn = (b) => { b.ariaChecked = b.ariaChecked !== 'true'; };

/* ---------- release 4: find notes ---------- */
act.find = () => {
  const found = Logic.rank(msgText(), own()); act.find.on = new Set();
  sheet('Notes for this message', !found.length ? `<p style="color:var(--soft)">No note in ${esc(pname())} shares a word with your message. You can still turn notes on yourself.</p><button class="cta wide" data-do="close">Done</button>` : `<p class="why" style="margin:0 0 12px">Found by matching words, in ${esc(pname())} only.</p><div class="grp pickm">${found.map(({ n, hits }) => { const inn = Logic.excerpt(n.t, hits, 200), b = Logic.excerpt(n.b, hits), show = (x) => x.map(([w, m]) => (m ? `<span class="m">${esc(w)}</span>` : esc(w))).join(''); return `<button class="row" role="checkbox" aria-checked="${n.on}" ${n.on ? 'aria-disabled="true"' : ''} data-do="tick" data-i="${n.id}"><span class="tx wrap"><b>${show(inn)}</b><small>${n.on ? 'Already on. ' : ''}${show(b)}</small></span><span class="box1">${I('ok', 15)}</span></button>`; }).join('')}</div><button class="cta wide" id="useF" data-do="useFound" disabled><span data-swap>Choose notes</span></button>`);
};
act.tick = (b) => { const s = act.find.on, i = +b.dataset.i; if (!s.delete(i)) s.add(i); b.ariaChecked = s.has(i); $('useF').disabled = !s.size; $('useF').firstChild.textContent = s.size ? `Turn on ${count(s.size, 'note')}` : 'Choose notes'; };
act.useFound = () => { const ids = [...act.find.on], set = (on) => { S.notes.forEach((n) => { if (ids.includes(n.id)) n.on = on; }); draw[S.tab](); }; set(true); close(); toast(`${count(ids.length, 'note')} turned on`, () => set(false)); };

/* ---------- release 5: continue in another AI ---------- */
const TO = ['ChatGPT', 'Claude', 'Gemini', 'Grok'];
const pack = () => { const g = act.go.s; return [`I am continuing work from ${g.from}.`, g.next.trim() && `Next step\n${g.next.trim()}`, g.rules && g.R.length && `Rules\n${g.R.map((r) => `- ${r}`).join('\n')}`, ...(g.notes ? g.N.map(body) : []), g.reply && g.last && `Last reply in ${g.from}\n${g.last}`].filter(Boolean).join('\n\n'); };
act.go = () => { act.go.s = { from: site, next: S.draft, R: rules(), N: inUse().filter((n) => n.id !== 'rules'), last: replyText(), rules: true, notes: true, reply: true, to: TO.find((t) => t !== site) }; goPage(); };
function goPage() {
  const g = act.go.s, to = TO.filter((t) => t !== g.from), one = (k, t, s, on) => (on ? `<button class="row" role="switch" aria-checked="${g[k]}" data-do="goPart" data-i="${k}" id="go-${k}"><span class="tx"><b>${t}</b><small>${esc(s)}</small></span>${SW}</button>` : '');
  page(`${pageBar('Continue in another AI')}<h1 class="title">${esc(pname())}</h1><h2 class="lab" id="goL">Next step</h2><textarea class="area" id="goNext" aria-labelledby="goL" placeholder="What should ${g.to} do next?">${esc(g.next)}</textarea>
    <h2 class="lab">Take along</h2><div class="grp">${one('rules', 'Rules', count(g.R.length, 'rule'), g.R.length)}${one('notes', count(g.N.length, 'note'), g.N.map((n) => n.t).join(', '), g.N.length)}${one('reply', `Last reply in ${g.from}`, g.last, g.last)}</div><p class="why">Files, the rest of this chat and what ${g.from} remembers stay behind.</p>
    <h2 class="lab" id="goT">Open in</h2><div class="seg" role="radiogroup" aria-labelledby="goT" style="--n:3;--i:${to.indexOf(g.to)}">${to.map((t) => `<button role="radio" aria-checked="${t === g.to}" tabindex="${t === g.to ? 0 : -1}" data-do="goTo" data-i="${t}" id="to-${t}">${t}</button>`).join('')}</div>
    <h2 class="lab">What ${g.to} gets</h2><div class="paper" id="goPaper" style="margin:0 0 16px">${esc(pack())}</div>`, `<button class="cta" data-do="goOpen">Open in ${g.to}</button><button class="rd" data-do="goCopy" aria-label="Copy the text">${I('copy')}</button>`, 'go');
}
act.goPart = (b) => { act.go.s[b.dataset.i] = !act.go.s[b.dataset.i]; goPage(); }; act.goTo = (b) => { act.go.s.to = b.dataset.i; goPage(); $('to-' + b.dataset.i).focus(); };
act.goCopy = (b) => copy(pack(), b);
act.goOpen = () => {
  const g = act.go.s, text = pack(), was = S.draft; back(); $('dSite').value = site = g.to; S.added = null; $('chip').hidden = true; scene(true); put(text); pill(); draw[S.tab]();
  toast(`Ready in ${g.to}. You send it.`, () => { $('dSite').value = site = g.from; scene(); put(was); draw[S.tab](); });
};

/* ---------- release 6: replacing and checking notes. Release 7: decisions from a text ---------- */
pill = (saved) => { $('pillBox').innerHTML = !site ? '' : saved ? `<div class="pill" role="status">${I('ok', 17)}Saved to ${esc(pname())}<button class="un" id="unsave">Undo</button></div>` : `<div class="pill"><button id="keepIt">Save to ${esc(pname())}</button>${rel > 6 && !guest() ? '<button id="pickOut" class="un">Pick out decisions</button>' : ''}</div>`; };
const keep = (n) => { S.notes.push(n = { id: ++uid, p: S.project, on: true, from: site, at: Date.now(), ...n }); return n; };
$('pillBox').addEventListener('click', (e) => {
  const id = e.target.id, t = $('picked').textContent; if (!id) return; e.stopImmediatePropagation();
  if (id === 'pickOut') return act.pickOut();
  if (id === 'unsave') { pill.undo?.(); pill(); return draw[S.tab](); }
  if (plan() === 'Free' && S.notes.length >= 5) return act.newNote();
  const twin = rel > 5 && own().map((n) => [n, Logic.alike(n.b, t)]).filter(([n, k]) => k >= 0.7 && n.b !== t).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (twin) { act.swapOld.n = twin; act.swapOld.t = t; return sheet('Replace an older note?', `<div class="vs"><div><h3 class="day">You have</h3><div class="paper">${esc(twin.b)}</div></div><div><h3 class="day">You selected</h3><div class="paper">${esc(t)}</div></div></div><button class="cta wide" data-do="swapOld">Replace the old one</button><button class="ghost wide" style="margin-top:8px" data-do="keepBoth">Keep both</button>`); }
  const n = keep({ t: 'Millers: new drawing date', b: t }); pill.undo = () => { S.notes = S.notes.filter((x) => x !== n); }; pill(true); draw[S.tab]();
}, true);
act.swapOld = () => { const n = act.swapOld.n, was = { ...n }; Object.assign(n, { old: { b: n.b, at: Date.now() }, b: act.swapOld.t, from: site, at: Date.now() }); pill.undo = () => { delete n.old; Object.assign(n, was); }; close(false); refocus(null); pill(true); draw[S.tab](); };
act.keepBoth = () => { const n = keep({ t: 'Millers: new drawing date', b: act.swapOld.t }); pill.undo = () => { S.notes = S.notes.filter((x) => x !== n); }; close(false); refocus(null); pill(true); draw[S.tab](); };
act.checkOn = (b, keys) => { const n = noteForm.n, set = (d) => { n.check = d ? Date.now() + d * DAY : null; Parts.swap($('noteCT'), d ? dm(n.check) : 'Never'); draw.context(); }; Parts.menu($('pp'), b, [['Never', 0], ['In 1 month', 30], ['In 3 months', 91]].map(([label, d]) => ({ label, on: !d && !n.check, run: () => set(d) })), { label: 'Check again', by: b.closest('.fld'), wide: true, keys }); };
act.still = () => { const n = noteForm.n, was = n.check; n.check = Date.now() + 91 * DAY; close(); draw.context(); toast(`Next check ${dm(n.check)}`, () => { n.check = was; draw.context(); }); };
const FOUND = [['Decision', 'Drawings for the Millers are due on 14 March', 'Drawings for the Millers are now due on 14 March.'], ['Decision', 'The Millers chose oak fronts', 'They like the oak fronts.'], ['Open', 'Photos of the old floor are still to come', 'They will send photos of the old floor this week.']];
act.pickOut = () => sheet('Pick out decisions', `<p style="color:var(--soft)">Sends this reply to PromptPro’s AI. You choose what to keep.</p><div class="paper" style="background:#ffffff12">${esc($('picked').parentElement.textContent)}</div><button class="cta wide" data-do="runPick" ${left() && demo !== 'offline' ? '' : 'disabled'}><span>Pick out decisions</span><small>${demo === 'offline' ? 'Offline' : left() ? '1 credit' : 'No credits left'}</small></button>`);
act.runPick = async (b) => {
  Parts.state(b, 'busy', 'Reading'); await wait(1100); if ($('sheet').inert || !b.isConnected) return toast('Stopped', null, 'plain'); S.credits -= 1; act.find.on = new Set(); draw[S.tab]();
  sheet('3 suggestions', `<p class="why" style="margin:0 0 12px">Sample answer. Each one shows the sentence it came from.</p><div class="grp pickm">${FOUND.map(([k, t, s], i) => `<button class="row" role="checkbox" aria-checked="false" data-do="tickPick" data-i="${i}"><span class="tx wrap"><b>${t}</b><small>${k}. “${s}”</small></span><span class="box1">${I('ok', 15)}</span></button>`).join('')}</div><button class="cta wide" id="useF" data-do="usePick" disabled><span>Choose suggestions</span></button>`);
};
act.tickPick = (b) => { act.tick(b); const n = act.find.on.size; $('useF').firstChild.textContent = n ? `Save ${count(n, 'note')}` : 'Choose suggestions'; };
act.usePick = () => { const made = [...act.find.on].map((i) => keep({ t: FOUND[i][1], b: FOUND[i][2] })); close(); draw[S.tab](); toast(`${count(made.length, 'note')} saved to ${pname()}`, () => { S.notes = S.notes.filter((n) => !made.includes(n)); draw[S.tab](); }); };
act.tone7 = async (b) => { Parts.state(b, 'busy', 'Checking'); const t = replyText(); await wait(1100); if ($('sheet').inert || !b.isConnected) return; S.credits -= 1; act.check.tone = { t, say: 'Kept, sample answer: “We measure every crooked wall”' }; draw[S.tab](); act.check(); };

$('pp').addEventListener('input', (e) => { if (e.target.id === 'ruleI') $('ruleHow').textContent = e.target.value.trim() ? Logic.how(e.target.value) : 'Put exact words in quotes, and we can look for them.'; if (e.target.id === 'goNext') { act.go.s.next = e.target.value; $('goPaper').textContent = pack(); } });
/** The panel's own form code does not know these two forms. */
$('pp').addEventListener('submit', async (e) => {
  const form = e.target, id = form.id; if (id !== 'ruleF' && id !== 'webF') return; e.preventDefault(); e.stopImmediatePropagation();
  const f = Object.fromEntries(new FormData(form)), btn = form.querySelector('.cta'); if (btn.ariaDisabled === 'true') return;
  for (const k of Object.keys(f)) if (k !== 'p' && !f[k].trim()) { form.elements[k].value = ''; return form.reportValidity(); }
  if (id === 'webF' && plan() === 'Free' && S.notes.length >= 5) return act.newNote();
  const on = $('webOn')?.ariaChecked === 'true', i = act.rule.i, p = S.project; Parts.state(btn, 'busy', 'Saving'); form.querySelector('.failed')?.remove(); await wait(380);
  if (demo === 'offline') { Parts.state(btn, 'bad', 'Try again'); return btn.insertAdjacentHTML('beforebegin', '<p class="why warn failed" role="alert">Couldn’t save. Check your connection. Your text is still here.</p>'); }
  if (id === 'ruleF') { const list = S.rules[p] ??= []; if (i === undefined) { list.push(f.r.trim()); S.rulesOn[p] ??= true; } else list[i] = f.r.trim(); act.rules(); }
  else S.notes.push({ id: ++uid, p: f.p, t: f.t.trim(), b: f.b.trim(), on, from: 'kitchen-journal.example', url: 'kitchen-journal.example/linoleum-worktops', at: Date.now() });
  Parts.state(btn, 'ok', 'Saved'); draw[S.tab](); await wait(420); if (!form.isConnected || $('sheet').inert) return; close(); if (id === 'webF') toast(`Saved to ${pName(f.p)}`);
}, true);

/* ---------- the prototype's own controls ---------- */
const HINT = { 1: 'Release 1 is the approved panel, with sample notes for one client.', 2: 'Open Rules, then check the last reply. You can edit the reply in the chat first. Open any note to copy it to another project.', 3: 'Press “Save to PromptPro” in the sample right-click menu.', 4: 'Press “Find notes for this message”. Change the message in the chat and try again.', 5: 'Press “…” beside the project name, then “Continue in another AI”.', 6: 'Press “Save to Harbor Studio” in the chat. An older note says something else. Then open “Prices”.', 7: 'Press “Pick out decisions” in the chat, or check a reply and add “Check tone too”. AI answers are samples.' };
function scene(isNew = false) { $('web').hidden = !!site; document.querySelector('.talk').hidden = !site; document.querySelector('.box').hidden = !site; $('chatA').hidden = isNew; $('chatNew').hidden = !isNew; $('newIn').textContent = site; document.querySelector('.box').classList.toggle('tall', isNew); $('ctxSave').hidden = rel < 3; }
const closeAll = () => { Parts.shut(false, true); $('sheet').inert = $('push').inert = true; pageKind = null; $('veil').hidden = true; $('toast').hidden = true; $('push').style.pointerEvents = ''; opener = []; layer(); };
const oldSite = $('dSite').onchange; $('dSite').onchange = (e) => { closeAll(); oldSite(e); scene(); };
const oldState = $('dState').onchange; $('dState').onchange = (e) => { oldState(e); if (guest()) S.draft = $('msg').value; closeAll(); $('chip').hidden = true; if (demo === 'empty') { S.rules = {}; S.rulesOn = {}; } scene(); pill(); go(S.tab); };
$('msg').addEventListener('input', () => { if (S.tab === 'context') draw.context(); });
function release(n) { rel = n; $('dRel').value = n; $('hint').textContent = HINT[n]; closeAll(); act.check.tone = null; setDemo(demo); $('chip').hidden = true; $('dSite').value = site = n === 3 ? '' : 'ChatGPT'; scene(); pill(); go(n === 1 ? 'home' : 'context'); $('p-context').scrollTop = 0; }
$('dRel').onchange = (e) => release(+e.target.value);
release(rel);
