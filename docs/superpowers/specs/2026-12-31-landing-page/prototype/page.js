gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin);
const $ = (id) => document.getElementById(id);
const all = (q, el = document) => [...el.querySelectorAll(q)];
if (new URLSearchParams(location.search).has('still')) document.documentElement.classList.add('still');
const still = document.documentElement.classList.contains('still');
const hue = (name, el = document.documentElement) => getComputedStyle(el).getPropertyValue(name).trim();

const part = (p, from, to) => Math.min(1, Math.max(0, (p - from) / (to - from)));
const both = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t) => 1 - (1 - t) ** 3;
/* A held screen may be drawn smaller (CSS zoom), so what is measured on the glass is divided by that */
const zoomed = (el) => el.currentCSSZoom || 1;
/* A button inside a held scene moves the scroll, so the button and the scroll never disagree */
const goTo = (st, part) => { const y = st.start + (st.end - st.start) * part; if (lenis) lenis.scrollTo(y, { duration: 1.2 }); else scrollTo({ top: y, behavior: 'smooth' }); };

/* Continue: what goes is a copy. Each gap is shorter than the one before. */
const GOES = [['Next step', 'Write the code for the login page.'], ['Rules', 'TypeScript only. No new packages.'], ['Sign in', 'Email first, then a six digit code.'], ['Last reply in ChatGPT', 'Email field, code field, resend link.']];
const START = [0.05, 0.21, 0.33, 0.42], LONG = 0.34;
const inside = ([a, b]) => `<b>${a}</b><span>${b}</span>`;
$('from').innerHTML = GOES.map((g) => `<div class="slot"><div class="ghost">${inside(g)}</div><div class="card"><i></i>${inside(g)}</div></div>`).join('');
$('into').innerHTML = GOES.map(() => '<div class="slot"></div>').join('');
const cards = [...document.querySelectorAll('.card')], covers = cards.map((c) => c.firstChild), goal = [...$('into').children];
const dx = [0, 0, 0, 0], dy = [0, 0, 0, 0];
const trails = $('trails'), move = $('move');
trails.innerHTML = GOES.map(() => '<path pathLength="1" fill="none"/>').join('');
const trail = [...trails.children];
const stays = $('stays'), glow = $('glow'), hint = $('hint'), line = $('line'), toast = $('toast');
let wide = true;
function drawMove(p) {
  for (let i = 0; i < 4; i++) {
    const from = START[wide ? i : 3 - i], t = part(p, from, from + LONG), across = both(t), lift = Math.sin(Math.PI * across);
    const x = dx[i] * across + (wide ? 0 : lift * 14), y = dy[i] * (wide ? out(t) : across) - (wide ? lift * 26 : 0);
    cards[i].style.transform = `translate3d(${x}px,${y}px,0) scale(${1 + 0.03 * lift})`;
    if (wide) { trail[i].style.strokeDasharray = `0 ${Math.max(0, across - 0.55)} ${Math.min(across, 0.55)} 2`; trail[i].style.opacity = lift; }
    covers[i].style.opacity = 1 - part(t, 0.78, 1);
  }
  const first = part(p, 0.29, 0.38);
  hint.style.opacity = 1 - part(p, 0.2, 0.28);
  line.style.opacity = first;
  glow.style.opacity = part(p, 0.3, 0.85);
  stays.style.opacity = 1 - 0.55 * part(p, 0.1, 0.76);
  const last = out(part(p, 0.77, 0.86));
  toast.style.opacity = last;
  toast.style.transform = `translate3d(0,${(1 - last) * 12}px,0)`;
}

/* Check: one reading, from the first word to the last. Each rule falls at the word that breaks it. */
const text = $('text'), count = $('count'), counter = count.parentNode, rule = [...document.querySelectorAll('.rule')];
const heat = $('heat'), ask = $('ask'), sum = $('sum'), long = rule[0].querySelector('small');
text.innerHTML = text.textContent.split(' ').map((w) => `<span class="w${/leverage|🎉/.test(w) ? ' hit' : ''}">${w}</span>`).join(' ');
const w = [...text.children], LAST = w.length, WORDS = LAST - 1, LEVERAGE = w.findIndex((el) => el.textContent === 'leverage') + 1;
let read = -1;
heat.style.transition = 'opacity .5s';
function drawCheck(p) {
  const n = Math.round(part(p, 0.06, 0.74) * LAST), end = p > 0.8;
  if (n !== read) {
    for (let i = Math.min(n, Math.max(read, 0)); i < Math.max(n, read, 0); i++) w[i].classList.toggle('on', i < n);
    read = n;
    count.textContent = Math.min(n, WORDS);
    counter.classList.toggle('over', n > 60);
    rule[2].classList.toggle('on', n >= LEVERAGE);
    rule[0].classList.toggle('on', n > 60);
    long.textContent = `${Math.min(Math.max(n, 61), WORDS)} words`;
    rule[1].classList.toggle('on', n >= LAST);
    heat.style.opacity = 0.3 * ((n >= LEVERAGE) + (n > 60) + (n >= LAST));
  }
  rule[3].classList.toggle('on', end);
  ask.style.opacity = end ? 0 : 1;
  sum.style.opacity = end ? 1 : 0;
}

function measure() {
  wide = innerWidth > 767;
  const box = move.getBoundingClientRect(), z = zoomed(move);
  for (let i = 0; i < 4; i++) {
    const a = cards[i].parentNode.getBoundingClientRect(), b = goal[i].getBoundingClientRect();
    dx[i] = (b.left - a.left) / z; dy[i] = (b.top - a.top) / z;
    if (!wide) continue;
    const x = (a.left - box.left) / z + 24, y = (a.top - box.top + a.height / 2) / z;
    let d = '';
    for (let k = 0; k <= 30; k++) {
      const t = k / 30, across = both(t);
      d += `${k ? 'L' : 'M'}${(x + dx[i] * across).toFixed(1)} ${(y + dy[i] * out(t) - 26 * Math.sin(Math.PI * across)).toFixed(1)}`;
    }
    trail[i].setAttribute('d', d);
  }
}

/* Our star in three dimensions, as a wire frame */
const a = 0.2, corner = [], tips = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], edges = [];
for (const x of [-a, a]) for (const y of [-a, a]) for (const z of [-a, a]) corner.push([x, y, z]);
for (const tip of tips) for (const c of corner) if (tip[0] * c[0] + tip[1] * c[1] + tip[2] * c[2] > 0) edges.push([tip, c]);
for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (corner[i].filter((v, k) => v !== corner[j][k]).length === 1) edges.push([corner[i], corner[j]]);
$('spark').innerHTML = edges.map(() => '<line/>').join('');
const wire = [...$('spark').children], turn = { x: -0.35, y: 0.5 };
function drawSpark() {
  const cx = Math.cos(turn.x), sx = Math.sin(turn.x), cy = Math.cos(turn.y), sy = Math.sin(turn.y);
  const at = ([x, y, z]) => { const u = x * cy + z * sy, w = z * cy - x * sy; return [u * 104, (y * cx - w * sx) * 104, y * sx + w * cx]; };
  edges.forEach(([p, q], i) => {
    const [x1, y1, z1] = at(p), [x2, y2, z2] = at(q), el = wire[i];
    el.setAttribute('x1', x1); el.setAttribute('y1', y1); el.setAttribute('x2', x2); el.setAttribute('y2', y2);
    el.setAttribute('opacity', (0.62 + (z1 + z2) * 0.34).toFixed(2));
  });
}
drawSpark();

/* Uses: scrolling walks through the list, and pointing at a name shows it at once */
const names = all('#names li'), views = all('.view'), flood = $('flood');
let use = -1, moves = false, walk;
function pick(i) {
  if (i === use) return;
  use = i;
  names.forEach((n, k) => { n.classList.toggle('on', k === i); n.style.setProperty('--d', Math.abs(k - i)); n.firstElementChild.setAttribute('aria-pressed', k === i); });
  views.forEach((v, k) => v.classList.toggle('on', k === i));
  if (!moves) return;
  gsap.fromTo(all('li,.v', views[i]), { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out', stagger: 0.04, overwrite: true });
  gsap.to(turn, { x: -0.35 + (i % 2) * 0.7, y: 0.5 + i * 1.05, duration: 1.1, ease: 'power3.out', overwrite: true, onUpdate: drawSpark });
  gsap.to(flood, { yPercent: (i - 2.5) * 9, duration: 1.1, ease: 'power3.out', overwrite: true });
}
names.forEach((n, i) => {
  const b = n.firstElementChild;
  b.addEventListener('click', () => { pick(i); if (walk) goTo(walk, (i + 0.5) / 6); });
  n.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) pick(i); });
  b.addEventListener('focus', () => { if (b.matches(':focus-visible')) pick(i); });
});
pick(0);

/* Notes: three steps, one project */
const device = $('device'), steps = [...$('steps').children];
const step = (i) => { device.dataset.step = i; steps.forEach((s, k) => s.classList.toggle('on', k === i)); };

/* Projects: the same message, wiped from one project to the other */
/* Each part of a room moves by its own share, in vw: the message is nearest, so it moves most */
const SHARE = { topic: 0.1, answer: 0.2, own: 0.05 };
const wipe = { x: 100 }, rooms = [$('bakery'), $('lawfirm')], edge = $('edge'), tabs = all('#wipe button');
let wiping;
function drawWipe() {
  const { x } = wipe, law = x < 50 ? 1 : 0;
  rooms[1].style.clipPath = `inset(0 0 0 ${x}%)`;
  edge.style.transform = `translate3d(${x}%,0,0)`;
  rooms.forEach((r, k) => { for (const el of r.children) el.style.transform = `translate3d(${(k ? x : x - 100) * SHARE[el.className]}vw,0,0)`; });
  edge.style.opacity = x > 0.5 && x < 99.5 ? 1 : 0;
  tabs.forEach((t, k) => t.setAttribute('aria-pressed', k === law));
  rooms.forEach((r, k) => r.setAttribute('aria-hidden', k !== law));
}
tabs.forEach((t, i) => t.addEventListener('click', () => {
  if (wiping?.scrollTrigger) return goTo(wiping.scrollTrigger, i ? 0.92 : 0.03);
  if (moves) gsap.to(rooms[1], { '--in': i, duration: 0.7, overwrite: true });
  gsap.to(wipe, { x: i ? 0 : 100, duration: moves ? 0.7 : 0, ease: 'power3.inOut', overwrite: true, onUpdate: drawWipe, onComplete: drawWipe });
}));
drawWipe();

/* Save: a sentence is picked up from the page and lands in the project */
const clip = $('clip'), pickup = $('pickup'), menu = $('menu'), item = $('item'), hand = $('hand'), kept = $('kept');
const spot = {};
function place() {
  const z = zoomed(clip), box = clip.getBoundingClientRect(), rows = pickup.getClientRects(), a = rows[0], b = rows[rows.length - 1];
  const w = box.width / z, h = box.height / z;
  spot.x = (a.left - box.left) / z; spot.y = (a.top - box.top) / z; spot.foot = (a.bottom - box.top) / z;
  spot.endX = (b.right - box.left) / z - 4; spot.endY = (b.bottom - box.top) / z - 8;
  spot.top = Math.min(spot.endY + 10, h - 150); spot.left = Math.min(spot.endX, w - 240);
  gsap.set(menu, { left: spot.left, top: spot.top });
}
function save(vars) {
  const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' }, onUpdate: () => item.classList.toggle('on', tl.time() > 2.35), ...vars });
  return tl.fromTo(hand, { x: () => spot.x - 60, y: () => spot.foot + 50 }, { x: () => spot.x, y: () => spot.y + 6, duration: 0.5 }, 0)
    .fromTo(hand, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, 0)
    .to(hand, { x: () => spot.endX, y: () => spot.endY, duration: 0.9 }, 0.6)
    .fromTo(pickup, { backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%', duration: 0.9 }, 0.6)
    .fromTo(menu, { scale: 0.95, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.18, ease: 'power3.out' }, 1.75)
    .to(hand, { x: () => spot.left + 120, y: () => spot.top + 92, duration: 0.5 }, 1.95)
    .to(menu, { autoAlpha: 0, duration: 0.14 }, 2.75)
    .to(hand, { autoAlpha: 0, duration: 0.2 }, 2.75)
    .fromTo(kept, { x: () => spot.x - kept.offsetLeft, y: () => spot.y - kept.offsetTop, scale: 0.94 }, { x: 0, y: 0, scale: 1, duration: 0.8, ease: 'power3.inOut' }, 2.8)
    .fromTo(kept, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, 2.8)
    .fromTo('#kept .rise', { opacity: 0 }, { opacity: 0.7, duration: 0.6 }, 3.3)
    .to({}, { duration: 1 });
}

/* Find: a thread from each word to the note that shares it */
const shelf = $('shelf'), threads = [...$('threads').children];
function thread() {
  const box = shelf.getBoundingClientRect(), z = zoomed(shelf);
  threads.forEach((t, i) => {
    const a = $(`q-${i}`).getBoundingClientRect(), b = $(`n-${i}`).getBoundingClientRect();
    const x1 = (a.left + a.width / 2 - box.left) / z, y1 = (a.bottom - box.top) / z + 1, x2 = (b.left + b.width / 2 - box.left) / z, y2 = (b.top - box.top) / z + 1, bend = (y2 - y1) / 2;
    t.setAttribute('d', `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`);
  });
}
thread();
addEventListener('resize', thread);
function find(vars) {
  const tl = gsap.timeline({ defaults: { ease: 'none' }, ...vars }).fromTo('#query', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 0);
  threads.forEach((t, i) => {
    const at = 0.7 + i * 1.25, note = $(`n-${i}`);
    tl.fromTo(`#q-${i}`, { backgroundColor: 'rgba(10,132,255,0)' }, { backgroundColor: 'rgba(10,132,255,.55)', duration: 0.2 }, at)
      .fromTo(t, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.75, ease: 'power1.inOut' }, at + 0.15)
      .fromTo(note, { color: '#76767c', backgroundColor: '#0e0e10' }, { color: '#ffffff', backgroundColor: '#1c1c1e', duration: 0.25 }, at + 0.85)
      .fromTo(note.firstElementChild, { opacity: 0, yPercent: 30 }, { opacity: 1, yPercent: 0, duration: 0.45, ease: 'power2.out' }, at + 0.85);
  });
  return tl.to({}, { duration: 1 });
}

/* Upgrade: typed badly, read, written again. Both versions stay one press apart. */
const versus = $('versus'), now = $('now'), kinds = all('#versus button');
let upgrading;
function version(i, score = i ? 89 : 21) {
  versus.classList.toggle('mine', !i);
  kinds.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  now.textContent = score;
}
function upgrade(chars, vars) {
  const tl = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: () => { const s = tl.time(); version(+(s >= 1.7), Math.round(21 + 68 * out(part(s, 1.7, 2.7)))); }, ...vars });
  return tl.fromTo(chars, { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: 0.05 }, 0.1)
    .fromTo('#rough', { opacity: 1, y: 0 }, { opacity: 0, y: -24, duration: 0.25, ease: 'power2.in' }, 1.45)
    .fromTo('#clean > p, #clean li', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', stagger: 0.12 }, 1.72)
    .fromTo('#beam', { opacity: 0 }, { opacity: 1, duration: 1 }, 1.7)
    .to({}, { duration: 1 });
}
kinds.forEach((b, i) => b.addEventListener('click', () => {
  if (upgrading?.scrollTrigger?.vars.scrub) return goTo(upgrading.scrollTrigger, i ? 0.9 : 0.36);
  if (upgrading) { gsap.killTweensOf(upgrading); return upgrading.tweenTo(i ? upgrading.duration() : 1.4, { duration: 0.7, ease: 'none' }); }
  version(i);
}));

/* Dashboard: 13 weeks of one example account. Every number on it is counted from these days. */
const DAYS = [...'21302101322000321410022313104322200314321024331005324210345230043352105443310' + '45342015647'].map(Number), MOST = Math.max(...DAYS);
$('days').innerHTML = Array.from({ length: 91 }, (_, i) => `<i style="--a:${i >= DAYS.length ? 0 : [0.07, 0.26, 0.48, 0.72, 0.95][Math.ceil((DAYS[i] / MOST) * 4)]}"></i>`).join('');
const bars = (list, top, width, gap) => list.map((v, i) => { const h = Math.max(3, (v / top) * 44); return `<rect x="${i * (width + gap)}" y="${44 - h}" width="${width}" height="${h}" rx="3"/>`; }).join('');
const area = (list, top) => { const d = list.map((v, i) => `${i ? 'L' : 'M'}${((i / (list.length - 1)) * 202).toFixed(1)} ${(42 - (v / top) * 38).toFixed(1)}`).join(''); return `<path class="area" d="${d}L202 44L0 44Z"/><path class="run" d="${d}"/>`; };
$('m-bars').innerHTML = bars(DAYS.slice(-14), MOST, 11, 4);
$('m-score').innerHTML = area([84, 86, 83, 88, 87, 90, 88, 91, 89, 88, 91, 91], 100);
$('m-days').innerHTML = area(DAYS.slice(-30), MOST);
$('m-shelf').innerHTML = bars(Array.from({ length: 12 }, (_, i) => 58 + ((i * 37) % 42)), 100, 9, 5);
const dash = $('dash'), sums = all('[data-n]', dash);
const fit = () => { dash.style.setProperty('--z', Math.max(0.6, innerWidth / 1180)); dash.style.setProperty('--w', document.documentElement.clientWidth / 1280); };
fit();
addEventListener('resize', fit);
/* It is filled once it lies flat: people first, then numbers, then what the numbers are made of */
function fillDash(vars) {
  const tl = gsap.timeline({ ...vars, defaults: { ease: 'power3.out', duration: 0.6 } })
    .from('.clients li', { x: -16, opacity: 0, stagger: 0.045 }, 0.1)
    .from('.stat', { y: 44, opacity: 0, stagger: 0.07, duration: 0.8 }, 0.15)
    .from('#m-bars rect, #m-shelf rect', { scaleY: 0, transformOrigin: '50% 100%', stagger: 0.02 }, 0.6)
    .from('.mini .run', { drawSVG: '0%', duration: 1.2, ease: 'power2.inOut' }, 0.6)
    .from('.mini .area', { opacity: 0, duration: 0.8 }, 1.3)
    .from('.dl li, .dj li', { y: 14, opacity: 0, stagger: 0.04 }, 0.5)
    .from('#days i', { scale: 0.4, opacity: 0, duration: 0.4, stagger: { grid: [13, 7], axis: 'x', from: 'start', each: 0.035 } }, 0.5)
    .from('#meter', { scaleX: 0, duration: 1.1 }, 0.4);
  for (const el of sums) {
    const n = { v: 0 }, goal = +el.dataset.n;
    tl.to(n, { v: goal, duration: 1.1, onUpdate: () => { el.textContent = Math.round(n.v).toLocaleString('en'); } }, 0.35);
  }
  return tl;
}

/* Pricing */
const periods = all('#period button'), prices = all('.price b[data-month]');
periods.forEach((b, i) => b.addEventListener('click', () => {
  periods.forEach((x, k) => x.setAttribute('aria-pressed', k === i));
  prices.forEach((p) => {
    const goal = +p.dataset[i ? 'year' : 'month'], n = { v: +p.textContent.slice(1) };
    p.nextElementSibling.textContent = i ? `a year, $${(p.dataset.year / 12).toFixed(2)} a month` : 'a month';
    gsap.to(n, { v: goal, duration: moves ? 0.5 : 0, ease: 'power3.out', onUpdate: () => { p.textContent = `$${Math.round(n.v)}`; }, onComplete: () => { p.textContent = `$${goal}`; } });
  });
}));

/* Lenis: the wheel glides, and the scenes read the glided position. Touch, keys and reduced motion stay native. */
let lenis;
const fine = matchMedia('(pointer: fine)').matches;
const tick = (t) => lenis.raf(t * 1000);
function glide(on) {
  if (on === !!lenis) return;
  if (!on) { gsap.ticker.remove(tick); lenis.destroy(); lenis = undefined; return; }
  lenis = new Lenis({ lerp: 0.1, anchors: true, stopInertiaOnNavigate: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
}

/* The hero film. One clock: shoot(t) paints any second of it, so it can be paused, pushed on by the scroll, and checked. */
const set = $('set'), app = $('app'), entry = $('entry'), tip = $('tip'), LINE = 'Write a cover letter for this advert', FULL = $('draft').textContent;
/* END is the finished picture. Then the message is sent, everything goes back to its start, and LOOP looks the same as 0. */
const END = 15, SEND = 15.4, CLEAR = 15.7, LOOP = 17.6, CLICKS = [1.3, 4.3, 6.6, 8.1, 11, SEND], GRAB = 8.1, DROP = 9.75, PRESS = 11, LAND = 11.42;
const MODES = [['Quick', '1 credit', '⚡'], ['Advanced', '5 credits', '🚀'], ['Max', '10 credits', '👑']];
const ABOUT = ['Clearer, with better structure.', 'Adds detail, steps and examples.', 'Says the same in fewer words.'];
const mix = (a, b, p) => a + (b - a) * p;
const chips = [...$('chips').children], lines = [...$('fresh').children], ways = [...$('strat').children], pill = ways.shift();
const M = {};
/* Where something is on the set, without the camera or any movement */
function where(el) { let x = 0, y = 0; const w = el.offsetWidth, h = el.offsetHeight; for (let e = el; e && e !== set; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }; }
function stage() {
  M.W = app.clientWidth; M.H = app.clientHeight; M.wide = M.W >= 1000;
  const near = Math.min(1.08, (M.W - 20) / (entry.offsetWidth + 20));
  set.style.setProperty('--set', `${Math.ceil(Math.max(900, M.H / near))}px`);
  M.SW = set.offsetWidth; M.SH = set.offsetHeight;
  entry.style.height = ''; entry.dataset.s = 'new'; M.h3 = entry.offsetHeight; M.top = chips.map(where);
  entry.dataset.s = ''; M.h2 = entry.offsetHeight; M.h1 = M.h2 - $('chips').offsetHeight - 12;
  M.slot = chips.map(where); M.box = where(entry); M.box.foot = M.box.y + M.box.h;
  for (const id of ['plus', 'cta', 'rail', 'card', 'ai', 'strat']) M[id] = where($(id));
  M.tab = where(ways[0]); M.run = $('rail').clientWidth - 44;
  /* The panel is taller than a low screen, so it scrolls until the slider clears the tabs */
  M.scroll = Math.max(0, M.rail.y + 64 - ($('panel').offsetTop + $('panel').offsetHeight - 92));
  const mid = (a, b) => (a + b) / 2, panel = Math.min(1.02, (M.W - 12) / 372), top = M.cta.y - M.scroll, foot = M.rail.y + 60 - M.scroll;
  const boxed = { x: M.box.cx, y: M.box.foot - 120, s: M.wide ? 1.16 : near };
  const set1 = { x: M.SW / 2, y: M.SH / 2, s: 1 };
  M.shots = {
    all: M.wide ? set1 : boxed, box: boxed,
    card: M.wide ? { x: mid(M.box.cx, M.card.cx) + 140, y: M.SH / 2, s: 1.06 } : { x: M.card.cx, y: M.card.cy + 60, s: panel },
    fly: M.wide ? set1 : boxed,
    panel: { x: M.card.cx, y: mid(top, foot), s: M.wide ? Math.min(1.42, (M.H - 24) / (foot - top + 60)) : panel },
    land: M.wide ? set1 : boxed,
    rest: M.wide ? { x: M.SW, y: M.SH, s: 1.05 } : boxed,
  };
}
const CAMERA = [['all', 0, 0], ['box', 0.8, 1.9], ['card', 3.1, 4.1], ['fly', 4.36, 4.9], ['panel', 5.5, 6.5], ['land', 11.02, 11.6], ['rest', 11.8, 15], ['all', 15.9, 17.4]];
function lens(t) {
  let v = M.shots.all;
  for (const [name, a, b] of CAMERA) { if (t < a) break; const to = M.shots[name], p = both(part(t, a, b || 0.001)); v = { x: mix(v.x, to.x, p), y: mix(v.y, to.y, p), s: mix(v.s, to.s, p) }; }
  const keep = (at, view, size) => Math.min(0, Math.max(view - size * v.s, view / 2 - at * v.s));
  return { s: v.s, x: keep(v.x, M.W, M.SW), y: keep(v.y, M.H, M.SH) };
}
const HAND = [[0, 0, () => [M.box.cx + 220, M.SH + 40]], [0.3, 1.15, () => [M.box.x + 150, M.box.foot - 24]], [3.3, 4.15, () => [M.plus.cx, M.plus.cy]], [5.6, 6.45, (up) => [M.tab.cx, M.tab.cy + 8 - up]],
  [7.2, 7.95, (up) => [M.rail.x + 22, M.rail.cy - up]], [8.2, 8.75, (up) => [M.rail.x + 22 + M.run / 2, M.rail.cy - up]], [8.95, 9.6, (up) => [M.rail.x + 22 + M.run, M.rail.cy - up]],
  [10, 10.85, (up) => [M.cta.cx + 50, M.cta.cy + 4 - up]], [12, 13, () => [M.box.x + M.box.w - 24, M.box.foot - 22]], [16, 17, () => [M.box.cx + 220, M.SH + 40]]];
const dip = (t, at) => Math.max(0, 1 - Math.abs(t - at) / 0.13);
const say = (id, text) => { const el = typeof id === 'string' ? $(id) : id; if (el.textContent !== text) el.textContent = text; };
function shoot(t) {
  const back = (a, b) => 1 - both(part(t, a, b)), sent = part(t, SEND + 0.05, CLEAR), up = M.scroll * both(part(t, 5.5, 6.4)) * back(15.9, 16.9), cam = lens(t);
  set.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
  $('pane').style.transform = `translateY(${-up}px)`;

  /* the message */
  const empty = t < 1.3 || t >= CLEAR, n = empty ? 0 : Math.floor(LINE.length * part(t, 1.5, 3)), done = t >= LAND && t < CLEAR, typed = $('typed');
  typed.parentNode.classList.toggle('no', empty); typed.style.opacity = t < CLEAR ? 1 : part(t, CLEAR, CLEAR + 0.3); say(typed, empty ? 'Message ChatGPT' : LINE.slice(0, n));
  $('caret').style.opacity = empty || (t > 3.1 || t < 1.5 ? (t * 1.8) % 1 > 0.5 : false) ? 0 : 1;
  entry.dataset.s = done ? 'new' : '';
  const grown = both(part(t, 4.36, 4.8)), h = mix(M.h1, mix(mix(M.h1, M.h2, grown), M.h3, out(part(t, 11.1, LAND))), back(CLEAR, 16.3));
  entry.style.height = `${h}px`;
  $('talk').classList.toggle('over', t > 4.2 && t < CLEAR);
  chips.forEach((el, i) => {
    const p = part(t, 4.34 + i * 0.07, 5.02 + i * 0.07), to = M.slot[i];
    const x = (M.plus.cx - to.cx) * (1 - out(p)), y = (M.plus.cy - to.cy) * (1 - both(p)) + (done ? M.h3 - h : 0) - 28 * sent;
    el.style.transform = `translate(${x}px,${y}px) scale(${mix(0.5, 1, out(p))})`; el.style.opacity = part(p, 0, 0.12) * (1 - sent);
  });
  lines.forEach((el, i) => { const p = out(part(t, LAND + i * 0.06, LAND + 0.32 + i * 0.06)); el.style.opacity = p * (1 - sent); el.style.transform = `translateY(${10 * (1 - p) - 28 * sent}px)`; el.style.filter = p < 1 ? `blur(${6 * (1 - p)}px)` : ''; });
  const lit = part(t, LAND - 0.1, LAND + 0.1) * mix(1, 0.42, both(part(t, LAND + 0.3, 13))) + (t > 13 ? 0.08 * Math.sin((t - 13) * 3) : 0);
  entry.style.setProperty('--g', lit * (1 - part(t, SEND, SEND + 0.6)));

  /* the panel */
  say('draft', done ? FULL : n ? LINE.slice(0, n) : 'Write in ChatGPT and your message shows here.');
  $('plus').classList.toggle('in', t >= 4.3 && t < CLEAR);
  $('cta').classList.toggle('off', !n);
  const at = 2 * (1 - out(part(t, 6.62, 7.05)) * back(16, 16.5)), near = t < 6.6 ? 2 : Math.round(at);
  pill.style.transform = `translateX(${at * 100}%)`; ways.forEach((el, i) => el.classList.toggle('on', i === near)); say('why', ABOUT[near]);
  const m = (both(part(t, 8.2, 8.75)) + both(part(t, 8.95, 9.6))) / 2 * back(16.1, 16.9), [name, cost, face] = MODES[Math.round(m * 2)], x = m * M.run;
  const held = part(t, GRAB - 0.05, GRAB + 0.1) * (1 - part(t, DROP, DROP + 0.2));
  $('knob').style.transform = `translateX(${x}px) scale(${1 + 0.1 * held})`; $('fill').style.width = `${x + 44}px`; $('fill').style.opacity = part(m, 0, 0.12);
  say('mode', name); say('price', cost); say('cost', cost); say('face', face); $('ai').style.setProperty('--m', part(t, 9.35, 9.8) * back(16, 16.6));
  $('cta').style.transform = `scale(${1 - 0.05 * dip(t, PRESS)})`;
  const spent = t < 16.3 ? 10 * out(part(t, PRESS + 0.1, PRESS + 0.7)) : 0; $('spent').closest('.cred').style.opacity = back(CLEAR, 16.3) + part(t, 16.3, 16.9); say('credits', Math.round(2000 - spent).toLocaleString('en')); $('spent').style.transform = `scaleX(${1 - spent / 2000})`;

  /* the light that leaves the button and becomes the message */
  const p = both(part(t, PRESS + 0.05, LAND)), f = $('flare').style, y0 = M.cta.y - up;
  const w = mix(M.cta.w, M.box.w, p), fh = mix(M.cta.h, M.h3, part(p, 0.6, 1));
  f.width = `${w}px`; f.height = `${fh}px`; f.borderRadius = '24px';
  f.transform = `translate(${mix(M.cta.x, M.box.x, p)}px,${mix(y0, M.box.foot - fh, p)}px)`;
  f.opacity = part(t, PRESS + 0.05, PRESS + 0.12) * (1 - part(t, LAND, LAND + 0.3));

  /* the hand, on the glass and not on the set, so it keeps its size */
  let hx = 0, hy = 0;
  for (const [a, b, to] of HAND) { if (t < a) break; const q = both(part(t, a, b || 0.001)), [tx, ty] = to(up), bow = Math.sin(Math.PI * q) * 0.07; const ddx = tx - hx, ddy = ty - hy; hx += ddx * q - ddy * bow; hy += ddy * q + ddx * bow; }
  let press = held * 0.6, ring = 0;
  for (const c of CLICKS) { press = Math.max(press, dip(t, c)); if (t >= c && t < c + 0.55) ring = part(t, c, c + 0.55); }
  tip.style.transform = `translate(${cam.x + hx * cam.s}px,${cam.y + hy * cam.s}px)`; tip.style.opacity = part(t, 0.3, 0.55) * (1 - part(t, 16.6, 17));
  tip.lastElementChild.style.transform = `scale(${1 - 0.16 * press})`;
  $('ring').style.opacity = ring ? 1 - ring : 0; $('ring').style.transform = `scale(${mix(0.35, 1.25, out(ring))})`;
}
const clock = { t: 0 };
let film, stopped = false;
const again = $('again');
const label = () => { again.textContent = stopped ? 'Play' : 'Pause'; };
/* It loops while it is on the screen. The first time round, it speeds up if the scroll is ahead of it, so the finished message is always seen before the page moves on. */
let seen = false;
const run = () => { if (film) film.paused(!film.on || !seen || stopped || document.hidden); };
function follows(on, p) {
  if (!on) { if (clock.t || film.free) { film.pause(0); shoot(0); stopped = false; label(); } film.on = film.free = false; film.timeScale(1); return; }
  film.want = p * END;
  if (!film.on) { film.on = true; run(); }
}
const pace = () => { const late = film.free ? 0 : film.want - clock.t, by = late > 0.4 ? Math.min(10, 1 + late * 2) : 1; if (Math.abs(by - film.timeScale()) > 0.05) film.timeScale(by); };
document.addEventListener('visibilitychange', run);
new IntersectionObserver((all) => { seen = all[all.length - 1].isIntersecting; run(); }).observe(app);
again.addEventListener('click', () => { stopped = !stopped; run(); label(); });

const calm = '(prefers-reduced-motion: no-preference)', big = '(min-width: 1000px) and (min-height: 560px)';
const shrink = () => document.documentElement.style.setProperty('--s', Math.min(1, innerHeight / 720));
shrink();
function scenes() {
  ScrollTrigger.addEventListener('refreshInit', () => { shrink(); measure(); place(); thread(); stage(); shoot(still || !moves ? END : clock.t); });
  gsap.matchMedia().add({ hold: `${calm} and ${big}`, flow: `${calm} and (not (${big}))`, still: '(prefers-reduced-motion: reduce)', phone: '(max-width: 767px)' }, (ctx) => {
    const c = ctx.conditions;
    shrink(); measure();
    stage();
    if (still || c.still) { moves = false; shoot(END); tip.style.opacity = 0; again.hidden = true; glide(false); drawMove(1); drawCheck(1); step(2); return; }
    moves = true;
    glide(true);
    const follow = fine ? true : 0.6;
    const hold = c.hold;
    clock.t = 0; stopped = false; shoot(0); again.hidden = false;
    film = gsap.to(clock, { t: LOOP, duration: LOOP, ease: 'none', paused: true, repeat: -1, onUpdate: () => { shoot(clock.t); if (film) pace(); }, onRepeat: () => { film.free = true; } }); film.want = 0; label();

    /* The sun rises once the opening is over */
    const veiled = document.documentElement.matches('.opening:not(.off)'), rise = gsap.from('#sun', { yPercent: 14, opacity: 0, duration: 1.6, ease: 'power3.out', paused: veiled });
    if (veiled) addEventListener('opened', () => rise.play(), { once: true });

    if (hold) {
      const top = () => $('lift').offsetTop;
      gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom bottom', scrub: follow, invalidateOnRefresh: true } })
        .fromTo('#say', { y: 0, scale: 1, autoAlpha: 1 }, { y: -160, scale: 0.94, autoAlpha: 0, duration: 0.26 }, 0)
        .to('#sun', { y: () => -(innerHeight - 170 - top() + 30), duration: 0.52, ease: 'power2.inOut' }, 0)
        .fromTo('#lift', { y: () => innerHeight - top() + 60 }, { y: 0, duration: 0.5, ease: 'power2.inOut' }, 0.06)
        .fromTo('#panel', { xPercent: 106 }, { xPercent: 0, duration: 0.24, ease: 'power2.inOut' }, 0.58)
        .fromTo('#talk', { x: 184 }, { x: 0, duration: 0.24, ease: 'power2.inOut' }, 0.58)
        .to({}, { duration: 0.8 }, 0.82)
        .eventCallback('onUpdate', function () { const t = this.time(); follows(t > 0.76, part(t, 0.84, 1.52)); });
    } else {
      ScrollTrigger.create({ trigger: '#lift', start: 'top 55%', end: 'bottom bottom', onUpdate: (st) => follows(true, part(st.progress, 0.4, 0.95)), onEnter: () => follows(true, 0), onLeaveBack: () => follows(false, 0) });
    }

    const said = SplitText.create('#words', { type: 'words' });
    const pinned = innerHeight >= 560;
    gsap.timeline({ scrollTrigger: pinned ? { trigger: '#problem', start: 'top 45%', end: 'bottom bottom', scrub: follow } : { trigger: '#words', start: 'top 82%', end: 'bottom 48%', scrub: follow } })
      .fromTo(said.words, { '--a': 0, '--b': 0 }, { keyframes: [{ '--a': 1, duration: 0.4 }, { '--b': 1, duration: 0.6 }], ease: 'none', stagger: 0.25 })
      /* The sentence lies back like a road and stands up as it is read. After Skiper UI 28, by @gurvinder-singh02 */
      .fromTo('#words', { rotationX: 52, yPercent: 44, transformOrigin: '50% 100%' }, { rotationX: 0, yPercent: 0, ease: 'sine.inOut', duration: 3.6 }, 0)
      .to({}, { duration: 0.7 });

    for (const [id, stage, draw, seconds] of [['continue', '#to', drawMove, 3.2], ['check', '#reply', drawCheck, 4.5]]) {
      const at = { p: 0 };
      draw(0);
      gsap.to(at, { p: 1, ease: 'none', duration: seconds, onUpdate: () => draw(at.p), scrollTrigger: hold ? { trigger: `#${id}`, start: 'top top', end: 'bottom bottom', scrub: follow } : { trigger: stage, start: 'top 55%' } });
    }

    let at = -1;
    const steer = (s) => { const i = Math.min(5, Math.floor(s.progress * 6)); if (i !== at) pick(at = i); };
    const names6 = ScrollTrigger.create({ ...(hold ? { trigger: '#uses', start: 'top top', end: 'bottom bottom' } : { trigger: '#names', start: 'top 70%', end: 'bottom 55%' }), onUpdate: steer });
    walk = hold ? names6 : undefined;

    /* Headlines rise line by line, once. The same everywhere, so it reads as one voice. */
    for (const h of all('.lead h2, .pair h2, .look h2, .better h2, .room h2, .pricing h2, .faq h2')) {
      SplitText.create(h, { type: 'lines', mask: 'lines', linesClass: 'ln', autoSplit: true, onSplit: (s) => gsap.from(s.lines, { yPercent: 115, duration: 0.9, ease: 'power3.out', stagger: 0.09, scrollTrigger: { trigger: h, start: 'top 86%' } }) });
    }
    /* No trigger removes itself (once: true): on a resize GSAP then loses its place in its own list */
    const once = (trigger, start, run) => { let done = false; ScrollTrigger.create({ trigger, start, onEnter: () => { if (!done) { done = true; ctx.add(run); } } }); };

    step(0);
    gsap.from('.list li', { opacity: 0, y: 14, duration: 0.5, ease: 'power3.out', stagger: 0.08, scrollTrigger: { trigger: device, start: 'top 75%' } });
    if (hold) {
      $('steps').classList.add('live');
      steps.forEach((s, i) => ScrollTrigger.create({ trigger: s, start: 'top 56%', end: 'bottom 56%', onEnter: () => step(i), onEnterBack: () => step(i) }));
    } else once(device, 'top 45%', () => { gsap.delayedCall(0.9, step, [1]); gsap.delayedCall(2.6, step, [2]); });

    /* The screen stays until the second project is all in, its light has come, and a moment longer */
    wiping = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: drawWipe, scrollTrigger: pinned ? { trigger: '#projects', start: 'top top', end: 'bottom bottom', scrub: follow } : { trigger: '#wipe', start: 'top 20%' } })
      .set(wipe, { x: 100 }, 0).to(wipe, { x: 0, duration: 0.5, ease: 'power1.inOut' }, 0.1)
      .fromTo(rooms[1], { '--in': 0 }, { '--in': 1, duration: 0.2, ease: 'power2.out' }, 0.6).to({}, { duration: 0.2 }, 0.8);

    /* Save, Find and Upgrade hold the screen the same way. On small screens they play once by themselves. */
    const held = (id, start) => ({ scrollTrigger: { trigger: id, start, end: 'bottom bottom', scrub: follow, invalidateOnRefresh: true } });
    const played = (id, start) => ({ scrollTrigger: { trigger: id, start } });
    place();
    item.classList.remove('on');
    save(hold ? held('#save', 'top 25%') : played(clip, 'top 45%'));
    find(hold ? held('#find', 'top 40%') : played(shelf, 'top 45%'));
    const typed = SplitText.create('#rough', { type: 'words,chars' });
    version(0);
    upgrading = upgrade(typed.chars, hold ? held('#upgrade', 'top 40%') : played(versus, 'top 50%'));

    /* It fills while the screen holds */
    const handheld = c.phone && pinned;
    const fill = (start, end) => fillDash(hold || handheld ? { scrollTrigger: { trigger: '#desk', start, end, scrub: follow } } : played('#desk', 'top 55%'));
    fill('top 72%', () => `top+=${innerHeight * (handheld ? 0.25 : 0.75)} top`);
    if (hold) {
      gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: '#desk', start: 'top 90%', end: 'top top', scrub: follow } })
        .fromTo(dash, { rotateX: 38, scale: 0.78, transformPerspective: 1600, transformOrigin: '50% 0%' }, { rotateX: 0, scale: 1 });
      gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: '#desk', start: 'top 95%', end: 'top top', scrub: follow } }).fromTo('#aura', { opacity: 0.55, scaleX: 0.8 }, { opacity: 1, scaleX: 1, duration: 0.7 }).to('#aura', { opacity: 0.22, duration: 0.3 });
      /* On a low screen the held page moves up, so its last rows are seen too */
      gsap.fromTo(dash, { y: 0 }, { y: () => Math.min(0, (innerHeight - 76) / zoomed(dash) - dash.offsetHeight), ease: 'none', immediateRender: false, scrollTrigger: { trigger: '#desk', start: () => `top+=${innerHeight} top`, end: 'bottom bottom', scrub: follow, invalidateOnRefresh: true } });
    } else if (handheld) {
      /* The phone in the picture stands still, and its page scrolls to the last row */
      gsap.fromTo(dash, { rotateX: 24, scale: 0.9, transformPerspective: 1400, transformOrigin: '50% 0%' }, { rotateX: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: '#desk', start: 'top 95%', end: 'top top', scrub: follow } });
      gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: '#desk', start: () => `top+=${innerHeight * 0.3} top`, end: 'bottom bottom', scrub: follow, invalidateOnRefresh: true } })
        .fromTo('#page', { y: 0 }, { y: () => Math.min(0, dash.clientHeight - $('page').offsetHeight), duration: 0.88 }).to({}, { duration: 0.12 });
    } else {
      gsap.fromTo(dash, { rotateX: 24, transformPerspective: 1400, transformOrigin: '50% 0%' }, { rotateX: 0, ease: 'none', scrollTrigger: { trigger: '#desk', start: 'top 95%', end: 'top 45%', scrub: follow } });
    }

    gsap.from('.plus > .rise', { opacity: 0, duration: 1.2, ease: 'power2.out', scrollTrigger: { trigger: '#plans', start: 'top 65%' } });

    gsap.fromTo('#rays', { yPercent: 40, opacity: 0.2 }, { yPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: '#start', start: 'top 80%', end: 'bottom bottom', scrub: follow } });
    gsap.from('.final .xl span', { y: 60, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.12, scrollTrigger: { trigger: '.call', start: 'top 55%' } });

    const mark = SplitText.create('#wordmark', { type: 'chars', mask: 'chars', aria: 'none' });
    gsap.from(mark.chars, { yPercent: 100, ease: 'power2.out', stagger: 0.06, scrollTrigger: { trigger: '#wordmark', start: 'top bottom', end: 'bottom bottom', scrub: follow } });

    /* Parallax: light and pictures lie behind and move less than the page, objects lie in front and move more. Words you read stay with the page. */
    const drift = (el, from, to, trigger, start = 'top bottom', end = 'bottom top') => gsap.fromTo(el, from, { ...to, ease: 'none', scrollTrigger: { trigger, start, end, scrub: follow, invalidateOnRefresh: true } });
    const deep = c.phone ? 0.5 : 1;
    drift('.mist, .haze', { y: 0 }, { y: 90 * deep }, '#hero', 'top top');
    if (!hold) drift('#sun', { y: 0 }, { y: () => innerHeight * 0.22 }, '.sky', 'top top');
    drift('.stand', { '--far': 110 * deep }, { '--far': 0 }, '#notes', 'top bottom', 'bottom bottom');
    drift(device, { y: 34 * deep }, { y: -34 * deep }, hold ? '#notes' : device);
    drift(heat, { yPercent: 30 }, { yPercent: 0 }, '#check', 'top bottom', 'bottom bottom');
    drift('#beam', { yPercent: 30 }, { yPercent: 0 }, '#upgrade', 'top bottom', 'bottom bottom');
    drift(flood, { y: 70 * deep }, { y: -70 * deep }, '#uses');
    drift('.spark', { y: 120 * deep, rotation: -30 }, { y: -120 * deep, rotation: 0 }, '#uses');
    drift('#star', { y: -34 }, { y: 34 }, '#desk');
    drift('.plus > .rise', { yPercent: -26 }, { yPercent: 0 }, '#plans', 'top bottom', 'top 20%');
    drift('.call', { y: 90 * deep }, { y: 0 }, '#start', 'top bottom', 'bottom bottom');
    drift('#heatmap', { yPercent: -6 }, { yPercent: 6 }, '.brand');
    if (hold) {
      drift('#dashboard .head', { y: 0 }, { y: -110 }, '#desk', 'top 85%', 'top top');
      /* A held screen sinks and darkens while the next one slides over it */
      for (const q of ['#hero .scene', '#problem .hold', '#projects .wipe', '#continue .hold', '#check .hold', '#save .hold', '#find .hold', '#upgrade .hold', '#uses .hold']) {
        const el = document.querySelector(q);
        drift(el, { y: 0, opacity: 1 }, { y: () => innerHeight * 0.3 / zoomed(el), opacity: 0.4 }, el.closest('section'), 'bottom bottom');
      }
      drift('.foot', { y: -140 }, { y: 0 }, 'footer', 'top bottom', 'top 15%');
    }

    return () => { film = undefined; said.revert(); mark.revert(); typed.revert(); upgrading = wiping = walk = undefined; $('steps').classList.remove('live'); version(1); item.classList.add('on'); };
  });
}
document.fonts.ready.then(scenes);

/* Paper's shaders share one file. Each picture loads when it is near, and moves only while it is seen. */
const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
let paper, heatmap, rays;
const shaders = () => (paper ??= script('heat.js'));
const tints = (names) => names.map((x) => Heat.getShaderColorFromString(x.startsWith('--') ? hue(x) : x));
const calmly = matchMedia('(prefers-reduced-motion: reduce)');
const PLACE = () => ({ u_fit: Heat.ShaderFitOptions.contain, u_offsetX: 0, u_offsetY: 0, u_originX: 0.5, u_originY: 0.5, u_rotation: 0, u_scale: 1, u_worldHeight: 0, u_worldWidth: 0 });
function pacing(el, go) {
  let seen = false;
  const pace = () => go(!still && !calmly.matches && seen && !document.hidden);
  new IntersectionObserver((e) => { seen = e.at(-1).isIntersecting; pace(); }).observe(el);
  document.addEventListener('visibilitychange', pace);
  calmly.addEventListener('change', pace);
}
const nearby = (el, run) => { const o = new IntersectionObserver((e) => { if (e.at(-1).isIntersecting) { o.disconnect(); run().catch((x) => console.warn('No picture:', x.message)); } }, { rootMargin: '700px' }); o.observe(el); };
const layer = (el) => { const box = document.createElement('div'); el.append(box); return box; };
const picture = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };

/* Footer: the heatmap of the live site */
const palette = () => tints(['--h1', '--h2', '--h3', '#ffffff']);
nearby($('heatmap'), async () => {
  await shaders();
  const { blob } = await Heat.toProcessedHeatmap('icon.svg'), img = await picture(URL.createObjectURL(blob));
  heatmap = new Heat.ShaderMount(layer($('heatmap')), Heat.heatmapFragmentShader, { ...PLACE(), u_image: img, u_contour: 1, u_angle: 90, u_noise: 0.5, u_innerGlow: 0.45, u_outerGlow: 0.45, u_colorBack: Heat.getShaderColorFromString('#111111'), u_colors: palette(), u_colorsCount: 4, u_scale: 1.72 }, undefined, 0, 3500, 1, 1.5e6, ['u_image']);
  pacing($('heatmap'), (on) => heatmap.setSpeed(on ? 0.5 : 0));
});

/* Dashboard: the logo with the settings of the real one */
nearby($('star'), async () => {
  await shaders();
  const img = await picture('star-open.webp'), white = Heat.getShaderColorFromString('#ffffff'), black = Heat.getShaderColorFromString('#000000');
  const logo = new Heat.ShaderMount(layer($('star')), Heat.starFragmentShader, { ...PLACE(), u_image: img, u_contour: 2, u_angle: 90, u_noise: 1, u_innerGlow: 0.75, u_outerGlow: 0.25, u_open: 1, u_colorBack: black, u_colors: [white, black], u_colorsCount: 2, u_scale: 1.25, u_offsetY: -0.08, u_offsetX: 0.08 }, undefined, 0, 3500, 1, 2.5e6, ['u_image']);
  $('star').classList.add('live');
  pacing($('dash'), (on) => logo.setSpeed(on ? 0.1 : 0));
});

/* The end: white rays from one point, and the page tints them blue */
const beams = () => tints(['#ffffff', '#c8c8c8', '#ffffff', '#969696', '#e6e6e6']);
nearby($('start'), async () => {
  await shaders();
  const noise = Heat.getShaderNoiseTexture();
  await noise.decode();
  rays = new Heat.ShaderMount(layer($('rays')), Heat.godRaysFragmentShader, { ...PLACE(), u_fit: Heat.ShaderFitOptions.cover, u_offsetY: 0.6, u_colorBack: Heat.getShaderColorFromString('#080808'), u_colorBloom: Heat.getShaderColorFromString('#ffffff'), u_colors: beams(), u_colorsCount: 5, u_bloom: 0.3, u_intensity: 0.85, u_density: 0.28, u_spotty: 0.3, u_midSize: 0.3, u_midIntensity: 0.6, u_noiseTexture: noise }, undefined, 0, 9000, 1, 1.5e6);
  $('rays').classList.add('live');
  pacing($('start'), (on) => rays.setSpeed(on ? 0.6 : 0));
});

/* Uses: ShaderGradient over the plain glow, loaded only when it is near and only on wide screens */
let fluid;
const flows = () => [hue('--fill', $('uses')), hue('--deep', $('uses')), '#080808'];
async function mountFluid() {
  await script('gradient.js');
  const box = document.createElement('div');
  box.className = 'fluid';
  flood.append(box);
  fluid = Gradient.mount(box, { colors: flows(), run: false, look: { type: 'plane', cDistance: 2.2, cPolarAngle: 90, rotationZ: 50, uStrength: 3.2, uDensity: 1.5, brightness: 1 } });
  pacing($('uses'), (on) => fluid.set({ run: on }));
  setTimeout(() => flood.classList.add('live'), 400);
}
if (innerWidth > 767 && !navigator.connection?.saveData) nearby($('uses'), mountFluid);
