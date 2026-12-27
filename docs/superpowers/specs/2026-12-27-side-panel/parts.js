/*
 * The moving parts of the side panel, in plain JavaScript so that they can be tried in the prototype.
 * Each one starts from a beUI component (beui.dev, MIT, (c) 2026 Saurabh Chauhan) and is changed to look and behave
 * like PromptPro. What was kept and what was changed: "The shortlisted components" in ../2026-12-27-side-panel-design.md.
 */
const Parts = (() => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const OUT = 'cubic-bezier(.23,1,.32,1)', DRAWER = 'cubic-bezier(.32,.72,0,1)';
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  /** A finger starts out captured by what it touched. Taking it over reports a loss there, which is not the end of the gesture. */
  const handover = (e, el) => e.type === 'lostpointercapture' && e.target !== el;
  const move = (el, frames, ms, easing = OUT) => (calm.matches ? null : el.animate(frames, { duration: ms, easing }));

  /* ---------- redraw ---------- */
  /** Changes only what differs, so focus, sliding parts and unfinished motion survive a redraw, as they do in React. */
  const keyOf = (n) => (n.nodeType === 1 && (n.dataset.key || n.id)) || '';
  function patch(el, html) { if (el.html === html) return; el.html = html; const t = document.createElement('template'); t.innerHTML = html; kids(el, t.content); }
  function kids(a, b) {
    const named = new Map(); for (const n of a.childNodes) if (keyOf(n)) named.set(keyOf(n), n);
    let at = a.firstChild;
    for (const n of [...b.childNodes]) {
      const k = keyOf(n); let o = k ? named.get(k) : at;
      while (!k && o && keyOf(o)) o = o.nextSibling;
      if (!o || o.nodeName !== n.nodeName) { a.insertBefore(n, at); continue; }
      if (o === at) at = at.nextSibling; else (a.moveBefore || a.insertBefore).call(a, o, at);
      node(o, n);
    }
    while (at) { const x = at.nextSibling; at.remove(); at = x; }
  }
  function node(a, b) {
    if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
    if (a.own) return;
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    if (a.dataset.swap !== undefined) swap(a, b.textContent); else kids(a, b);
  }

  /* ---------- words and numbers ---------- */
  const letters = (t) => [...t].map((c, i, all) => `<i style="--n:${(i / all.length).toFixed(2)}">${c === ' ' ? '&nbsp;' : esc(c)}</i>`).join('');
  /** action-swap-cascade: a label whose letters roll over one after another. Long or short, it is done in 200 ms. */
  function swap(el, text) {
    const old = el.text ?? el.textContent; if (old === text) return;
    const w = el.offsetWidth; clearTimeout(el.done); el.text = text;
    if (calm.matches || !w) { el.textContent = text; return; }
    el.innerHTML = `<span class="sr">${esc(text)}</span><span class="cin" aria-hidden="true">${letters(text)}</span><span class="cout" aria-hidden="true">${letters(old)}</span>`;
    el.animate([{ width: `${w}px` }, { width: `${el.offsetWidth}px` }], { duration: 200, easing: OUT });
    el.done = setTimeout(() => { el.textContent = text; }, 240);
  }
  /** number-ticker: the digits that change roll to their new value. Redraw with patch() to see it. */
  const roll = (v) => {
    const s = Number(v).toLocaleString('en');
    return `<span class="roll"><span class="sr">${s}</span><span aria-hidden="true">${[...s].map((c, i) => (/\d/.test(c) ? `<i data-key="r${s.length - i}" style="--d:${c}"></i>` : `<b data-key="r${s.length - i}">${c}</b>`)).join('')}</span></span>`;
  };
  /** text-reveal: words rise into place. For the first look at a screen only. */
  const rise = (t, from = 0) => t.split(' ').map((w, i) => `<span class="rise" style="--n:${from + i}">${esc(w)}</span>`).join(' ');

  /* ---------- status ---------- */
  /** status-icon: a turning arc that closes into a ring, then draws its mark. */
  const ring = (s, size = 18) => `<svg class="st" data-s="${s}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.500" pathLength="1"/><path class="k" pathLength="1" d="m7.600 12.400 3 3 5.800-6.200"/><path class="b" pathLength="1" d="M12 7.200v6.200"/><path class="b" pathLength="1" d="M12 16.700v.01"/></svg>`;
  /** button-stateful: one button says what is going on: '' | 'busy' | 'ok' | 'bad'. */
  function state(btn, s, label) {
    if (!btn.querySelector('.slot')) btn.innerHTML = `<span class="slot">${ring('busy')}</span><span data-swap>${esc(btn.textContent)}</span>`;
    btn.dataset.s = s; btn.ariaBusy = s === 'busy'; btn.ariaDisabled = s === 'busy' || s === 'ok';
    if (s) btn.querySelector('.st').dataset.s = s;
    swap(btn.lastElementChild, label);
  }
  /** Says once that it worked, then turns back into the button it was. An icon button shows only the tick. */
  function flash(btn, label, ms = 1500) {
    const was = btn.innerHTML, word = btn.textContent.trim();
    if (word) state(btn, 'ok', label); else { btn.innerHTML = ring('busy', 20); btn.offsetWidth; btn.firstChild.dataset.s = 'ok'; btn.ariaDisabled = true; }
    setTimeout(() => {
      if (!btn.isConnected) return; const w = btn.offsetWidth; btn.innerHTML = was; delete btn.dataset.s; btn.ariaBusy = btn.ariaDisabled = null;
      if (word && !btn.matches('.cta')) move(btn, [{ width: `${w}px` }, { width: `${btn.offsetWidth}px` }], 200);
      for (const c of btn.children) move(c, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], 160);
    }, ms);
  }

  /* ---------- sound ---------- */
  /** sound-kit: made with Web Audio at the moment they are needed. Off until someone turns them on in Profile. */
  const sound = (() => {
    const RINGS = { metal: [[[1, 1], [2.76, 0.5], [5.4, 0.26]], 0.4], plastic: [[[1, 1], [2.43, 0.4], [4.86, 0.14]], 0.9], wood: [[[1, 1], [2.76, 0.3]], 1.3], mallet: [[[1, 1], [3.99, 0.2], [9.14, 0.05]], 0.8] };
    const NOTES = {
      tick: (v) => { v.click(5000, 3, 0, 0.0025, 0.4); v.strike(3400, 'metal', 0, 0.01, 0.32); },
      on: (v) => { v.click(2000, 1.5, 0, 0.004, 0.22); v.click(3800, 2, 0.024, 0.005, 0.5); v.strike(980, 'plastic', 0.024, 0.045, 0.5); v.strike(190, 'wood', 0.024, 0.03, 0.35); },
      off: (v) => { v.click(3800, 2, 0, 0.004, 0.22); v.click(2000, 1.5, 0.024, 0.005, 0.5); v.strike(640, 'plastic', 0.024, 0.045, 0.5); v.strike(160, 'wood', 0.024, 0.03, 0.35); },
      done: (v) => { v.click(2500, 1, 0, 0.004, 0.18); v.strike(1047, 'mallet', 0, 0.28, 0.5); v.click(2500, 1, 0.085, 0.004, 0.18); v.strike(1568, 'mallet', 0.085, 0.38, 0.5); }
    };
    let ctx, hiss, last = 0;
    const me = { on: false, played: [], play(name, pitch = 1) {
      if (!me.on) return; const t = performance.now(); if (name === 'tick' && t - last < 35) return; last = t; me.played.push(name);
      ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume();
      if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const out = ctx.createGain(), start = ctx.currentTime + 0.005; out.gain.value = 0.16; out.connect(ctx.destination);
      const fade = (at, attack, decay, gain) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay); g.connect(out); return g; };
      NOTES[name]({
        click(freq, q, at, decay, gain) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = start + at; s.buffer = hiss; f.type = 'bandpass'; f.Q.value = q; f.frequency.value = freq * pitch; s.connect(f).connect(fade(a, 0.0005, decay, gain)); s.start(a, Math.random() * 0.3); s.stop(a + decay + 0.02); },
        strike(freq, body, at, decay, gain) { const [parts, damp] = RINGS[body], a = start + at; for (const [ratio, level] of parts) { const o = ctx.createOscillator(), d = decay / ratio ** damp; o.frequency.value = freq * ratio * pitch; o.connect(fade(a, 0.001, d, gain * level)); o.start(a); o.stop(a + d + 0.02); } }
      });
    } };
    return me;
  })();

  /* ---------- the AI mode ---------- */
  /**
   * range-slider and range-slider-fluid in one: press or drag anywhere on the track, arrow keys, a focus ring for the
   * keyboard only, and light that uncovers the track. Ours: the knob follows the finger and lets go to the nearest stop,
   * carries that stop's emoji, and pulls back from a mode the plan does not have.
   */
  function slider(el, { stops, now, last, change, show, locked, hint }) {
    const end = stops.length - 1, face = el.querySelector('.knob>span'); let g = null, seen = now(), waits = [];
    el.own = true;
    const put = (x) => el.style.setProperty('--x', x), top = () => last() / end, travel = () => el.clientWidth - el.clientHeight;
    const near = (x) => clamp(Math.round(x * end), 0, end), give = (over, most) => most * (1 - Math.exp(-over / (most * 1.6)));
    const look = (i, tick) => {
      if (i === seen) return; seen = i; show(i);
      face.textContent = i > last() ? '🔒' : stops[i]; move(face, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 160);
      if (tick) sound.play('tick', 0.85 + 0.35 * i / end);
    };
    const choose = (i, tick) => { look(i, tick); if (i <= last() && i !== now()) change(i); };
    const settle = () => { waits.forEach(clearTimeout); waits = []; look(now()); put(now() / end); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button || g) return;
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left - r.height / 2) / (r.width - r.height), mine = Math.abs(x - now() / end) * travel() < r.height / 2;
      settle(); g = { id: e.pointerId, x: e.clientX, i: mine ? now() : near(x), v: 0, lx: e.clientX, lt: e.timeStamp };
      el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); el.classList.remove('key'); el.classList.add('held');
      if (!mine) { choose(g.i, true); put(g.i > last() ? top() + 0.05 : g.i / end); }
    });
    el.addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x;
      if (!g.on) { if (Math.abs(dx) < 4) return; g.on = true; g.from = parseFloat(getComputedStyle(el).getPropertyValue('--x')); el.classList.add('drag'); }
      const x = g.from + dx / travel(), over = x - top(), dt = e.timeStamp - g.lt;
      if (dt > 0) { g.v = (e.clientX - g.lx) / dt; g.lx = e.clientX; g.lt = e.timeStamp; }
      put(over > 0 ? top() + give(over, last() < end ? 0.2 : 0.025) : x < 0 ? -give(-x, 0.025) : x);
      g.at = x; g.i = near(x); choose(g.i, true);
    });
    const drop = (e) => {
      if (!g || e.pointerId !== g.id || handover(e, el)) return; let { i } = g;
      if (g.on && i <= last() && e.timeStamp - g.lt < 60 && Math.abs(g.v) > 0.5) i = clamp(g.v > 0 ? Math.ceil(g.at * end) : Math.floor(g.at * end), 0, last());
      g = null; el.classList.remove('held', 'drag');
      if (i > last()) { settle(); if (e.type === 'pointerup') locked(i); } else { choose(i); settle(); }
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, drop);
    el.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1, Home: -end, End: end }[e.key]; if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault(); e.stopPropagation(); el.classList.add('key'); settle();
      const i = clamp(now() + by, 0, e.key === 'End' ? last() : end);
      if (i <= last()) { choose(i, true); return settle(); }
      look(i); put(top() + 0.04); hint(i); waits = [setTimeout(() => put(top()), 110), setTimeout(settle, 1600)];
    });
    el.addEventListener('focus', () => el.classList.toggle('key', !g && el.matches(':focus-visible')));
    el.addEventListener('blur', () => { el.classList.remove('key'); if (waits.length) settle(); });
    return { sync() { if (!g && !waits.length) settle(); } };
  }

  /* ---------- menus ---------- */
  const TICK = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>';
  let open = null;
  function shut(back = true, still = false) {
    if (!open) return; const { box, net, from, off } = open; open = null; off(); net.remove(); box.inert = true;
    if (from.ariaExpanded) from.ariaExpanded = false;
    if (back) from.focus({ preventScroll: true });
    const a = !still && move(box, [{}, { opacity: 0, transform: `translateY(${box.dy / 2}px) scale(.97)` }], 110); if (a) a.finished.then(() => box.remove(), () => box.remove()); else box.remove();
  }
  /**
   * dropdown-menu: grows out of the button that opened it, stays inside the panel, takes arrow keys and typing, and does
   * not move for the keyboard. Ours: one still highlight, a tick for the choice you have, and our sizes and colours.
   */
  function menu(host, from, rows, { label = '', at, by, keys = false, wide = false } = {}) {
    if (open) { const same = open.from === from; shut(true, !same); if (same) return; }
    const box = document.createElement('div'), net = document.createElement('div'), picks = rows.some((r) => 'on' in r);
    net.className = 'net'; box.className = 'menu'; box.tabIndex = -1; box.setAttribute('role', 'menu'); box.ariaLabel = label;
    box.innerHTML = rows.map((r, i) => `${r.line ? '<hr>' : ''}<button tabindex="-1" data-i="${i}" ${'on' in r ? `role="menuitemradio" aria-checked="${!!r.on}"` : 'role="menuitem"'} class="${r.red ? 'red' : ''}">${picks ? `<span class="pk">${!('on' in r) ? r.icon : r.on ? TICK : ''}</span>` : ''}${picks && !('on' in r) ? '' : r.icon || ''}<span class="mt"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.hint ? `<span class="mh2">${esc(r.hint)}</span>` : ''}</button>`).join('');
    const room = wide && (by || from).getBoundingClientRect().width; if (room) box.style.cssText = `width:${room}px;max-width:none`;
    host.append(net, box);
    const h = host.getBoundingClientRect(), t = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : (by || from).getBoundingClientRect(), W = box.offsetWidth, full = box.offsetHeight, gap = at ? 2 : 6;
    const under = h.bottom - 8 - t.bottom - gap, over = t.top - gap - h.top - 8, down = full <= under || under >= over, end = !at && t.left + t.right > h.left + h.right;
    const mid = !at && Math.abs(t.left + t.right - h.left - h.right) < 40;
    const x = clamp(mid ? (t.left + t.right - W) / 2 : end ? t.right - W : t.left, h.left + 8, h.right - 8 - W), oy = down ? 0 : Math.min(full, over);
    box.dy = down ? -6 : 6; box.style.cssText += `;left:${x - h.left}px;top:${(down ? t.bottom + gap : t.top - gap - oy) - h.top}px;max-height:${Math.floor(down ? under : over)}px;transform-origin:${clamp((mid ? (t.left + t.right) / 2 : end ? t.right : t.left) - x, 0, W)}px ${oy}px`;
    if (!keys) move(box, [{ opacity: 0, transform: `translateY(${box.dy}px) scale(.94)` }, { opacity: 1, transform: 'none' }], 200);
    const all = [...box.querySelectorAll('button')], away = (e) => { if (!box.contains(e.target)) { if (host.contains(e.target)) e.preventDefault(); shut(false); from.focus({ preventScroll: true }); } };
    let typed = '', timer;
    box.addEventListener('keydown', (e) => {
      e.stopPropagation(); const i = all.indexOf(document.activeElement), n = all.length;
      const to = { ArrowDown: i < 0 ? 0 : (i + 1) % n, ArrowUp: i < 0 ? n - 1 : (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); return all[to].focus(); }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); return shut(true, true); }
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || (e.key === ' ' && !typed)) return;
      typed += e.key.toLowerCase(); clearTimeout(timer); timer = setTimeout(() => { typed = ''; }, 500);
      const hit = [...all.slice(typed.length > 1 ? Math.max(i, 0) : i + 1), ...all].find((b) => rows[b.dataset.i].label.toLowerCase().startsWith(typed)); if (hit) { e.preventDefault(); hit.focus(); }
    });
    box.addEventListener('pointermove', (e) => e.target.closest('button')?.focus({ preventScroll: true }));
    box.addEventListener('pointerleave', () => { if (box.contains(document.activeElement)) box.focus({ preventScroll: true }); });
    box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; shut(true, e.detail === 0); rows[b.dataset.i].run(); });
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerdown', away, true); from.ariaExpanded = from.ariaHasPopup ? true : null;
    open = { box, net, from, off: () => document.removeEventListener('pointerdown', away, true) };
    (keys ? all.find((b) => b.ariaChecked === 'true') || all[0] : box).focus({ preventScroll: true });
  }

  /* ---------- rows that slide aside ---------- */
  /**
   * swipeable-list: its distances and release speeds. Ours: one long swipe does the action at once, as in Mail, and two
   * fingers on a touchpad work as well as a finger or the mouse. `act(key, kind)` does the work.
   */
  function swipe(pane, act) {
    const ROOM = 84; let g = null, cur = null, wheel = 0, moved = false;
    const has = (el, x) => (x > 0 ? el.dataset.l : el.dataset.r);
    const set = (el, x) => { el.x = x; if (x) el.classList.toggle('left', x > 0); el.style.setProperty('--sx', `${x}px`); };
    const rest = (el, x) => { el.classList.remove('drag', 'armed'); el.classList.toggle('out', !!x); set(el, x); el.querySelector('.sides').inert = !x; if (x) { if (cur && cur !== el) rest(cur, 0); cur = el; } else if (cur === el) cur = null; };
    const run = async (el, kind) => {
      if (kind !== 'delete') { act(el.dataset.key, kind); if (!calm.matches) { el.classList.add('sent'); await new Promise((r) => { setTimeout(r, 180); }); el.classList.remove('sent'); } return rest(el, 0); }
      el.classList.remove('drag'); el.classList.add('out', 'armed', 'gone'); set(el, -el.clientWidth); cur = null;
      const a = move(el, [{ height: `${el.offsetHeight}px` }, { height: `${el.offsetHeight}px`, offset: 0.4 }, { height: '0px' }], 320, DRAWER); if (a) { await a.finished.catch(() => {}); }
      act(el.dataset.key, kind);
    };
    pane.addEventListener('pointerdown', (e) => {
      moved = false; const el = e.target.closest('.swipe'); if (cur && el !== cur) { rest(cur, 0); }
      if (!el || e.button || e.target.closest('[role=switch]')) return; g = { el, id: e.pointerId, x: e.clientX, y: e.clientY, from: el.x || 0, lx: e.clientX, lt: e.timeStamp, v: 0 };
    });
    pane.addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.on) { if (pane.pulling || (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx))) { g = null; return; } if (Math.abs(dx) < 8) return; g.on = moved = true; g.x = e.clientX; pane.setPointerCapture(e.pointerId); g.el.classList.add('drag', 'out'); return; }
      let x = g.from + dx; const dt = e.timeStamp - g.lt; if (dt > 0) { g.v = (e.clientX - g.lx) / dt; g.lx = e.clientX; g.lt = e.timeStamp; }
      if (!has(g.el, x)) x *= 0.06; set(g.el, x);
      const armed = Math.abs(x) > g.el.clientWidth * 0.55; if (armed !== g.el.classList.contains('armed')) { g.el.classList.toggle('armed', armed); sound.play('tick', armed ? 1.1 : 0.85); }
    });
    const drop = (e) => {
      if (!g || e.pointerId !== g.id || handover(e, pane)) return; const { el, on, from, v } = g; g = null; if (!on) return;
      const x = el.x, far = Math.abs(x), dir = Math.sign(x), way = v * dir;
      if (e.type === 'pointerup' && el.classList.contains('armed')) return void run(el, has(el, x));
      const stay = has(el, x) && (from ? far > ROOM * 0.72 && way > -0.32 : far > ROOM * 0.46 || (way > 0.72 && far > 14)); rest(el, stay ? dir * ROOM : 0);
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pane.addEventListener(t, drop);
    pane.addEventListener('wheel', (e) => {
      const el = e.target.closest('.swipe'); if (!el || g || e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault();
      if (cur && cur !== el) rest(cur, 0); el.classList.add('drag', 'out'); const x = clamp((el.x || 0) - e.deltaX, el.dataset.r ? -ROOM : 0, el.dataset.l ? ROOM : 0); set(el, x);
      clearTimeout(wheel); wheel = setTimeout(() => rest(el, Math.abs(el.x) > ROOM * 0.46 ? Math.sign(el.x) * ROOM : 0), 110);
    }, { passive: false });
    pane.addEventListener('scroll', () => { if (cur) rest(cur, 0); }, { passive: true });
    pane.addEventListener('click', (e) => {
      const b = e.target.closest('.sact'), el = e.target.closest('.swipe');
      if (b && !moved) { e.stopPropagation(); run(el, b.dataset.kind); } else if (moved || (cur && cur === el)) { e.stopPropagation(); if (cur && !moved) rest(cur, 0); moved = false; }
    }, true);
  }

  /* ---------- pull to sync ---------- */
  /**
   * pull-to-refresh: its resistance and threshold. Ours: our star fills as you pull, works with a finger, a touchpad or
   * the mouse, and ends with a tick. `run()` answers true when everything is up to date.
   */
  function pull(pane, { can, run, fail }) {
    const MARK = 64; let g = null, busy = false, y = 0, sum = 0, lastWheel = 0, timer = 0;
    const box = pane.querySelector('.ptr');
    const set = (d) => { y = 120 * (1 - Math.exp(-Math.max(0, d) / 120)); const was = box.classList.contains('ready'), is = y >= MARK; if (is !== was) { box.classList.toggle('ready', is); if (is) sound.play('tick'); } pane.style.setProperty('--y', `${y}px`); pane.style.setProperty('--p', Math.min(1, y / MARK)); };
    const start = () => { pane.pulling = true; pane.classList.add('pull', 'drag'); };
    const rest = (to) => { pane.classList.remove('drag'); pane.style.setProperty('--y', `${to}px`); if (!to) { pane.pulling = false; box.classList.remove('ready'); pane.style.setProperty('--p', 0); } };
    const drop = async () => {
      if (!pane.pulling || busy) return; if (y < MARK) return rest(0);
      busy = true; rest(52); box.dataset.s = 'busy'; const ok = await run(); box.dataset.s = ok ? 'ok' : ''; if (!ok) fail(); setTimeout(() => { busy = false; rest(0); setTimeout(() => { if (!busy) box.dataset.s = ''; }, 300); }, ok ? 620 : 0);
    };
    const free = () => can() && !busy && pane.scrollTop <= 0;
    pane.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' && !e.button && free() && !e.target.closest('input,[role=switch],.sact')) g = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    pane.addEventListener('pointermove', (e) => { if (!g || e.pointerId !== g.id) return; const dy = e.clientY - g.y; if (!g.on) { if (Math.abs(e.clientX - g.x) > 8 || dy < -4) { g = null; return; } if (dy < 10) return; g.on = true; g.y += 10; pane.setPointerCapture(e.pointerId); start(); } set(e.clientY - g.y); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pane.addEventListener(t, (e) => { if (g && e.pointerId === g.id && !handover(e, pane)) { const on = g.on; g = null; if (on) drop(); } });
    pane.addEventListener('touchstart', (e) => { g = e.touches.length === 1 && free() ? { touch: true, x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
    pane.addEventListener('touchmove', (e) => { if (!g?.touch) return; const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y; if (!g.on) { if (dy < 0 || Math.abs(dx) > dy) { if (Math.abs(dx) + Math.abs(dy) > 6) g = null; return; } g.on = true; start(); } e.preventDefault(); set(dy); }, { passive: false });
    for (const t of ['touchend', 'touchcancel']) pane.addEventListener(t, () => { if (g?.touch) { const on = g.on; g = null; if (on) drop(); } });
    // A touchpad sends many small steps. A mouse wheel sends few large ones, and people roll it to the top all the time.
    pane.addEventListener('wheel', (e) => {
      const fresh = e.timeStamp - lastWheel > 160; lastWheel = e.timeStamp; if (g || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (!sum && (!fresh || e.deltaY >= 0 || e.deltaY <= -60 || !free())) return;
      sum = Math.max(0, sum - e.deltaY * 0.7); if (!pane.pulling && sum) start(); set(sum); clearTimeout(timer); timer = setTimeout(() => { sum = 0; drop(); }, 120);
    }, { passive: true });
  }

  /* ---------- sending ---------- */
  /** send-button: in place of a paper plane, our star leaves for the chat. The message has already been written by then. */
  function fly(btn, host, then) {
    const s = btn.querySelector('.go'); if (calm.matches || !s) return then();
    const r = s.getBoundingClientRect(), h = host.getBoundingClientRect(), c = document.createElement('span'), far = r.left - h.left + 40;
    c.className = 'comet'; c.style.cssText = `left:${r.left - h.left}px;top:${r.top - h.top}px;--far:${far}px`; c.append(s.cloneNode(true)); host.append(c); s.style.opacity = 0;
    c.animate([{ transform: 'none' }, { transform: 'translateX(7px)', offset: 0.28, easing: 'cubic-bezier(.6,0,.9,.4)' }, { transform: `translateX(${-far - 70}px)` }], { duration: 420, easing: OUT }).finished.then(() => c.remove());
    setTimeout(() => { s.style.opacity = ''; then(); }, 300);
  }

  return { patch, swap, roll, rise, ring, state, flash, sound, slider, menu, shut, swipe, pull, fly, move, calm };
})();
