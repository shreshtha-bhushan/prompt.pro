/**
 * A stand-in for everything the website talks to, on this computer only: Supabase (a real Postgres in this process, with
 * the repository's own migrations and row-level rules), Clerk's server and the AI provider. No account, key or database
 * of ours is used, and the website's own code runs unchanged.
 *
 *   const cloud = await startCloud(); ... cloud.db, cloud.failing, cloud.waiting ... await cloud.close()
 */
const crypto = require('crypto'); const fs = require('fs'); const http = require('http'); const path = require('path');

const ROOT = path.join(__dirname, '../..');
const SUPABASE = 'https://stand-in.supabase.co';
/** Clerk reads its address from the key */
const CLERK_FRONT = 'stand-in.clerk.accounts.dev';
const PUBLISHABLE = `pk_test_${Buffer.from(`${CLERK_FRONT}$`).toString('base64')}`;
const MOST_ROWS = 1000;

const BASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; grant usage on schema auth to authenticated, service_role;
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create table profiles (id uuid primary key, full_name text, email text, created_at timestamptz default now());
  create table optimization_logs (id uuid primary key default gen_random_uuid(), user_id text, site text, strategy text, tone text,
    original_prompt text, upgraded_prompt text, score_before int, score_after int, created_at timestamptz default now());
  create table snippets (id uuid primary key default gen_random_uuid(), user_id text, title text, content text, type text default 'snippet', created_at timestamptz default now());`;
/** Without the scheduled jobs, which need an extension of the database that PGlite does not have */
const MIGRATIONS = ['20260813_paywall_schema', '20260818120000_function_security', '20260818130000_rls_hardening', '20260824_credit_ledger_reasons', '20261104_history_retention_180d',
  '20261225162332_credit_reservations', '20261225162350_whop_events_atomic', '20261225162354_history_user_indexes', '20261225_profiles_lockdown', '20261227074240_projects',
  '20261227074245_snippet_source', '20261228081753_history_retention_by_plan', '20261228085552_usage_summary',
  '20261230130524_snippet_kind', '20261230130533_snippet_web_source', '20270101120000_plan_item_limits'];

async function openDb() {
  const { PGlite } = await import(require('url').pathToFileURL(path.join(ROOT, 'web/node_modules/@electric-sql/pglite/dist/index.js')).href);
  // Times as Supabase writes them, with their microseconds. A Date would cut them off.
  const db = new PGlite({ parsers: { 1184: (v) => `${v.replace(' ', 'T')}${/[+-]\d\d$/.test(v) ? ':00' : ''}` } });
  await db.exec(BASE);
  for (const name of MIGRATIONS) await db.exec(fs.readFileSync(path.join(ROOT, `supabase/migrations/${name}.sql`), 'utf8').replace(/\r\n/g, '\n'));
  await db.exec('grant all on all tables in schema public to service_role; grant execute on all functions in schema public to service_role;');
  return db;
}

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
/** A session of our stand-in Clerk */
function sign(userId, { seconds = 36000 } = {}) {
  const moved = Math.abs(Math.round(Number(process.env.FIXED_AHEAD ?? 0) / 1000)); // with fixed-day.js: the sign-in check of the website keeps the real time
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'stand-in', cat: 'cl_B7d4PD111AAA' });
  const body = b64({ iss: `https://${CLERK_FRONT}`, azp: 'http://localhost', sub: userId, sid: `sess_${userId}`, iat: now - moved - 10, nbf: now - moved - 10, exp: now + moved + seconds, role: 'authenticated', v: 2, sts: 'active' });
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

const name = (s) => { if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw Object.assign(new Error(`bad name ${s}`), { status: 400 }); return `"${s}"`; };
/** Splits at commas outside brackets and quotes */
function parts(text) {
  const out = []; let depth = 0; let quoted = false; let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && quoted) i++;
    else if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === '(') depth++;
    else if (!quoted && text[i] === ')') depth--;
    else if (!quoted && !depth && text[i] === ',') { out.push(text.slice(from, i)); from = i + 1; }
  }
  return [...out, text.slice(from)].filter(Boolean);
}
const plain = (v) => (v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v);
const COMPARE = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
/** One filter of PostgREST, such as created_at=gte.2026-01-01 */
function filter(column, text, bind) {
  const [op, ...rest] = text.split('.'); const value = rest.join('.');
  if (op === 'not') return `not (${filter(column, value, bind)})`;
  if (COMPARE[op]) return `${name(column)} ${COMPARE[op]} ${bind(plain(value))}`;
  if (op === 'is') return `${name(column)} is ${{ null: 'null', true: 'true', false: 'false' }[value]}`;
  if (op === 'in') return `${name(column)}::text in (${parts(value.slice(1, -1)).map((v) => bind(plain(v))).join(',') || 'null'})`;
  if (op === 'like' || op === 'ilike') return `${name(column)} ${op} ${bind(value.replaceAll('*', '%'))}`; // PostgREST reads * as %
  throw Object.assign(new Error(`filter ${op}`), { status: 400 });
}
function group(text, join, bind) {
  return `(${parts(text.slice(1, -1)).map((p) => {
    const nested = /^(and|or)(\(.*\))$/s.exec(p);
    if (nested) return group(nested[2], nested[1], bind);
    const dot = p.indexOf('.'); return filter(p.slice(0, dot), p.slice(dot + 1), bind);
  }).join(` ${join} `)})`;
}

async function startCloud({ port = 0 } = {}) {
  const db = await openDb();
  const cloud = {
    db, users: new Map(), requests: [], mostRows: MOST_ROWS,
    /** Tests change these: what fails, as (request) => status, and how long an answer takes, as (request) => ms */
    failing: () => 0, waiting: () => 0,
    /** What the AI answers, or a number for an error. It gets the request's body. */
    model: () => 'Write a clear, friendly post about our summer menu.\n\n**Context**\n- A small restaurant\n- The new menu starts on Friday',
    addUser(id, { first = 'Asha', last = 'Rao', email = `${id}@example.test`, plan = 'plus', credits = 342, role } = {}) {
      this.users.set(id, { id, object: 'user', username: null, first_name: first, last_name: last, image_url: '', has_image: false, primary_email_address_id: email ? 'idn_1' : null,
        email_addresses: email ? [{ id: 'idn_1', object: 'email_address', email_address: email, linked_to: [], verification: null }] : [], phone_numbers: [], web3_wallets: [], external_accounts: [], enterprise_accounts: [],
        public_metadata: role ? { role } : {}, private_metadata: {}, unsafe_metadata: {}, created_at: 1, updated_at: 1 });
      return db.query(`insert into profiles (id, clerk_id, email, plan_tier, plan_status, credits_balance, credits_reset_at) values ($1,$2,$3,$4,$5,$6, now() + interval '12 days')
        on conflict (clerk_id) do update set plan_tier = excluded.plan_tier, plan_status = excluded.plan_status, credits_balance = excluded.credits_balance`, [crypto.randomUUID(), id, email, plan, plan === 'free' ? 'none' : 'active', credits]);
    },
    balance: async (id) => (await db.query('select credits_balance from profiles where clerk_id = $1', [id])).rows[0]?.credits_balance
  };

  async function rest(req, url, body) {
    const table = url.pathname.split('/')[3];
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const claims = token === 'service' ? null : JSON.parse(Buffer.from(token.split('.')[1] || 'e30', 'base64url'));
    const params = []; const bind = (v) => `$${params.push(v)}`;
    const prefer = req.headers.prefer || '';
    const run = (sql, values = params) => db.transaction(async (tx) => {
      if (claims) await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await tx.exec(`set local role ${claims ? (claims.sub ? 'authenticated' : 'anon') : 'service_role'}`);
      return (await tx.query(sql, values)).rows;
    });
    if (table === 'rpc') {
      const args = body || {}; const fn = url.pathname.split('/')[4];
      const rows = await run(`select to_jsonb(r) as v from (select ${name(fn)}(${Object.entries(args).map(([k, v]) => `${name(k)} => ${bind(v !== null && typeof v === 'object' ? JSON.stringify(v) : v)}`).join(', ')}) as r) q`);
      const inner = rows[0]?.v; const value = inner && typeof inner === 'object' && 'r' in inner ? inner.r : inner;
      return { status: 200, body: value === undefined ? null : value };
    }
    const where = []; let order = ''; let columns = '*'; let limit = cloud.mostRows; let offset = 0;
    for (const [key, value] of url.searchParams) {
      if (key === 'select') columns = value === '*' || !value ? '*' : value.split(',').map(name).join(', ');
      else if (key === 'order') order = ` order by ${value.split(',').map((o) => { const [c, ...how] = o.split('.'); return `${name(c)}${how.includes('desc') ? ' desc' : ''}${how.includes('nullslast') ? ' nulls last' : how.includes('nullsfirst') ? ' nulls first' : ''}`; }).join(', ')}`;
      else if (key === 'limit') limit = Math.min(limit, Number(value));
      else if (key === 'offset') offset = Number(value);
      else if (key === 'or' || key === 'and') where.push(group(value, key, bind));
      else if (key !== 'on_conflict' && key !== 'columns') where.push(filter(key, value, bind));
    }
    const only = where.length ? ` where ${where.join(' and ')}` : '';
    const wantsRows = prefer.includes('return=representation');
    if (req.method === 'GET' || req.method === 'HEAD') {
      const total = prefer.includes('count=exact') ? Number((await run(`select count(*) as n from ${name(table)}${only}`))[0].n) : null;
      const rows = req.method === 'HEAD' ? [] : await run(`select ${columns} from ${name(table)}${only}${order} limit ${limit} offset ${offset}`);
      return { status: 200, body: rows, headers: { 'content-range': `${rows.length ? `${offset}-${offset + rows.length - 1}` : '*'}/${total ?? '*'}` } };
    }
    if (req.method === 'POST') {
      const list = [body].flat(); const keys = [...new Set(list.flatMap(Object.keys))];
      const cell = (row, k) => (k in row ? bind(row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k]) : 'default');
      const on = url.searchParams.get('on_conflict') || 'id';
      const merge = prefer.includes('merge-duplicates') ? ` on conflict (${name(on)}) do update set ${keys.map((k) => `${name(k)} = excluded.${name(k)}`).join(', ')}` : prefer.includes('ignore-duplicates') ? ` on conflict (${name(on)}) do nothing` : '';
      const rows = await run(`insert into ${name(table)} (${keys.map(name).join(', ')}) values ${list.map((row) => `(${keys.map((k) => cell(row, k)).join(', ')})`).join(', ')}${merge}${wantsRows ? ` returning ${columns}` : ''}`);
      return { status: 201, body: wantsRows ? rows : null };
    }
    if (req.method === 'PATCH') {
      const set = Object.entries(body).map(([k, v]) => `${name(k)} = ${bind(v)}`).join(', ');
      const rows = await run(`update ${name(table)} set ${set}${only}${wantsRows ? ` returning ${columns}` : ''}`);
      return { status: wantsRows ? 200 : 204, body: wantsRows ? rows : null };
    }
    const rows = await run(`delete from ${name(table)}${only}${wantsRows ? ` returning ${columns}` : ''}`);
    return { status: wantsRows ? 200 : 204, body: wantsRows ? rows : null };
  }

  async function answer(req, host, url, body) {
    if (host === 'openrouter.ai') {
      const said = await cloud.model(body);
      if (typeof said === 'number') return { status: said, body: { error: { message: 'stand-in failure' } } };
      return { status: 200, body: { id: 'gen-1', model: body.model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: said } }], usage: { prompt_tokens: 50, completion_tokens: 80 } } };
    }
    if (host === 'api.clerk.com') {
      const [, , what, id, , template] = url.pathname.split('/');
      if (what === 'jwks') return { status: 200, body: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'stand-in', use: 'sig', alg: 'RS256' }] } };
      if (what === 'users') return cloud.users.has(id) ? { status: 200, body: cloud.users.get(id) } : { status: 404, body: { errors: [{ code: 'resource_not_found', message: 'not found' }] } };
      if (what === 'sessions') return { status: 200, body: { object: 'token', jwt: sign(id.replace('sess_', '')), template } };
    }
    if (url.pathname.startsWith('/rest/v1/')) return rest(req, url, body);
    if (url.pathname.startsWith('/auth/v1/admin/users')) return { status: 200, body: { id: crypto.randomUUID(), email: body?.email } };
    return { status: 404, body: { message: `the stand-in has no ${host}${url.pathname}` } };
  }

  /** `request` = { method, url (the real address), headers, body } */
  cloud.ask = async ({ method, url: address, headers = {}, body }) => {
    const url = new URL(address); const req = { method, headers };
    const seen = { method, host: url.host, path: url.pathname, search: decodeURIComponent(url.search), body: body ? JSON.parse(body) : null, at: Date.now() };
    cloud.requests.push(seen);
    const ms = await cloud.waiting(seen); if (ms) await new Promise((r) => { setTimeout(r, ms); });
    const failed = await cloud.failing(seen);
    try {
      const { status, body: out, headers: more } = failed ? { status: failed, body: { message: 'stand-in failure' } } : await answer(req, url.host, url, seen.body);
      const one = (headers.accept || '').includes('vnd.pgrst.object');
      if (one && Array.isArray(out) && out.length !== 1) return { status: 406, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'PGRST116', message: 'no single row', details: `The result contains ${out.length} rows` }) };
      return { status, headers: { 'content-type': 'application/json', ...more }, body: status === 204 || method === 'HEAD' ? '' : JSON.stringify(one && Array.isArray(out) ? out[0] : out) };
    } catch (e) {
      if (e.code === '42883' && url.pathname.includes('/rpc/')) e = { status: 404, code: 'PGRST202', message: e.message }; // as PostgREST says it
      return { status: e.status || (e.code === '23505' ? 409 : 400), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: e.code, message: e.message }) };
    }
  };

  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const piece of req) body += piece;
    const a = await cloud.ask({ method: req.method, url: req.headers['x-stand-in-url'], headers: req.headers, body });
    res.writeHead(a.status, a.headers); res.end(a.body);
  });
  await new Promise((r) => { server.listen(port, '127.0.0.1', r); });
  cloud.url = `http://127.0.0.1:${server.address().port}`;
  cloud.close = async () => { server.closeAllConnections(); server.close(); await db.close(); };
  return cloud;
}

/** What the website needs to run or to be built against the stand-in */
const env = (cloudUrl) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/CLERK|SUPABASE|OPENROUTER|WHOP|POSTHOG|UPSTASH|KV_REST/i.test(k))),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PUBLISHABLE, CLERK_SECRET_KEY: 'sk_test_standin', NEXT_PUBLIC_CLERK_SIGN_IN_URL: '/login', NEXT_PUBLIC_CLERK_SIGN_UP_URL: '/sign-up',
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', OPENROUTER_API_KEY: 'stand-in',
  NEXT_TELEMETRY_DISABLED: '1', CLERK_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED: '1',
  ...(cloudUrl ? { STAND_IN_URL: cloudUrl, NODE_OPTIONS: `--require "${path.join(__dirname, 'only-stand-in.js').replaceAll('\\', '/')}"` } : {})
});

module.exports = { startCloud, sign, env, SUPABASE, CLERK_FRONT, ROOT };
