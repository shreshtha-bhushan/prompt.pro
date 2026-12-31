/**
 * The real website, built for production, in real Chrome, signed in to the stand-in of dashboard-cloud.js.
 * Nothing leaves this computer: a request to any other address fails and is listed in page.outside.
 */
const fs = require('fs'); const net = require('net'); const path = require('path');
const { execFileSync, spawn, spawnSync } = require('child_process');
const { startCloud, sign, env, SUPABASE, CLERK_FRONT, ROOT } = require('./dashboard-cloud');
const { launch } = require('./open-site');

const WEB = path.join(ROOT, 'web');
const NEXT = path.join(WEB, 'node_modules/next/dist/bin/next');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Clerk's script in the browser: only what our pages use */
function clerkScript(who) {
  const user = { id: who.id, firstName: who.first_name, lastName: who.last_name, fullName: [who.first_name, who.last_name].filter(Boolean).join(' ') || null, username: null, imageUrl: '', hasImage: false,
    primaryEmailAddress: who.email_addresses[0] ? { emailAddress: who.email_addresses[0].email_address } : null, emailAddresses: [], externalAccounts: [], publicMetadata: who.public_metadata, unsafeMetadata: {}, createdAt: new Date(1) };
  const session = { id: `sess_${who.id}`, status: 'active', user, currentTask: undefined, getToken: () => window.__clerkToken(), lastActiveToken: { jwt: { claims: { sub: who.id, sid: `sess_${who.id}` } }, getRawString: () => '' }, checkAuthorization: () => false };
  const listeners = new Set(); const calls = []; window.__clerkCalls = calls;
  const client = { id: 'client_1', sessions: [session], signedInSessions: [session], activeSessions: [session], lastActiveSessionId: session.id };
  const clerk = {
    loaded: false, version: '6.0.0', instanceType: 'development', isStandardBrowser: true, client, session, user, organization: null, status: 'ready',
    async load() { this.loaded = true; }, on(_, run, o) { if (o?.notify) run('ready'); }, off() {},
    addListener(run) { listeners.add(run); run({ client, session: clerk.session, user: clerk.user, organization: null }); return () => listeners.delete(run); },
    async signOut(o) { calls.push(['signOut', o]); clerk.session = null; clerk.user = null; const to = o?.redirectUrl; if (to) window.location.href = to; },
    openUserProfile(o) { calls.push(['openUserProfile', Boolean(o)]); }, buildSignInUrl: () => '/login', buildSignUpUrl: () => '/sign-up', buildAfterSignOutUrl: () => '/', buildUrlWithAuth: (u) => u,
    mountUserButton(node) { node.innerHTML = '<button aria-label="Open user menu" style="width:28px;height:28px;border-radius:14px">A</button>'; }, unmountUserButton() {},
    __internal_updateProps() {}, __unstable__updateProps() {}, telemetry: undefined
  };
  Object.defineProperty(clerk, '__internal_lastEmittedResources', { get: () => (clerk.last?.user === clerk.user ? clerk.last : (clerk.last = { client, session: clerk.session, user: clerk.user, organization: null })) });
  window.Clerk = clerk;
}

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

/** Builds the website for the stand-in, unless `web/.next` already holds such a build and SKIP_BUILD is set */
function build() {
  if (process.env.SKIP_BUILD && fs.existsSync(path.join(WEB, '.next/BUILD_ID'))) return;
  const r = spawnSync(process.execPath, [NEXT, 'build'], { cwd: WEB, env: env(), encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status) { console.error((r.stdout + r.stderr).slice(-6000)); throw new Error('The website did not build'); }
}

/** One server with its own data. `open(userId)` gives a signed-in page. */
async function openDashboard({ browser: given, gpu = false } = {}) {
  const cloud = await startCloud(); const port = await freePort(); const base = `http://localhost:${port}`;
  const server = spawn(process.execPath, [NEXT, 'start', '-p', String(port)], { cwd: WEB, env: { ...env(cloud.url), NEXT_PUBLIC_APP_URL: base, ...(process.env.FIXED_AHEAD && { NODE_OPTIONS: `${env(cloud.url).NODE_OPTIONS ?? ''} --require "${path.join(__dirname, 'fixed-day.js').replace(/\\/g, '/')}"` }) } });
  const log = []; for (const s of [server.stdout, server.stderr]) s.on('data', (d) => log.push(String(d)));
  for (let i = 0; i < 200 && !/Ready|started/i.test(log.join('')); i++) await wait(100);
  const browser = given || await launch(gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] : []);

  /** `size` = [width, height]; `options` go to Playwright's newContext */
  async function open(userId, { size = [1280, 800], ...options } = {}) {
    const at = { user: userId }; const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, baseURL: base, ...options });
    const now = Math.floor(Date.now() / 1000);
    const signIn = (id) => { at.user = id; return context.addCookies([['__session', sign(id)], ['__client_uat', String(now - 60 - Math.abs(Math.round(Number(process.env.FIXED_AHEAD ?? 0) / 1000)))], ['__clerk_db_jwt', 'stand-in']].map(([name, value]) => ({ name, value, url: base }))); };
    if (userId) await signIn(userId);
    const outside = [];
    await context.route((url) => url.origin !== base, async (route) => {
      const r = route.request(); const url = new URL(r.url());
      if (url.host === CLERK_FRONT) {
        const body = url.pathname.includes('/ui') ? 'window.__internal_ClerkUICtor = class {};' : `(${clerkScript})(${JSON.stringify(cloud.users.get(at.user) ?? null)})`;
        return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: at.user ? body : '' });
      }
      if (url.origin === SUPABASE) {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, range', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
        if (r.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        const a = await cloud.ask({ method: r.method(), url: r.url(), headers: r.headers(), body: r.postData() });
        return route.fulfill({ status: a.status, headers: { ...cors, ...a.headers }, body: a.body }).catch(() => {}); // the page may have closed
      }
      if (!url.protocol.startsWith('http')) return route.continue();
      outside.push(r.url()); return route.abort();
    });
    await context.routeWebSocket(/stand-in\.supabase\.co/, () => {});
    await context.exposeFunction('__clerkToken', () => sign(at.user, { seconds: 60 }));
    await context.addInitScript(() => { try { localStorage.setItem('promptpro_cookie_consent', 'declined'); } catch { /* a page without storage */ } }); // or the question covers the page
    const page = await context.newPage(); page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(45_000);
    const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    return Object.assign(page, { errors, outside, signIn, end: () => context.close() });
  }
  async function close() {
    if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* it had stopped */ } } else server.kill();
    await cloud.close();
  }
  /** The next person signs in, in the same browser */
  const become = (page, id) => page.signIn(id);
  return { cloud, base, browser, open, become, close, log };
}

module.exports = { build, openDashboard, wait };
