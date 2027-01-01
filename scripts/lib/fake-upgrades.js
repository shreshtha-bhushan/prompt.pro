/** A stand-in for the upgrade and credit routes: it keeps results by request ID, as reserve_credits does. */
const COST = { quick: 1, advanced: 5, max: 10 };

/**
 * The server. `answer(call)` may answer an upgrade in place of the model; `before(call)` runs before anything else and
 * may throw to be offline; `after(call)` runs once the work is done, and may throw: the answer got lost.
 * `extension(call)` answers the routes for history, prompts and notes, and `plan` is added to the account's credits.
 */
function makeServer({ status = true, plan = {}, extension = null } = {}) {
  const s = { requests: new Map(), charges: [], balance: { user_1: 100, user_2: 50 }, before: null, answer: null, after: null, status, refused: new Set() };
  s.server = async (call) => {
    await s.before?.(call);
    const path = new URL(call.url).pathname;
    if (path === '/api/extension/token') return { status: 401, body: {} };
    if (path.startsWith('/api/extension/')) return extension ? extension(call) : { status: 200, body: path.endsWith('context') ? { projects: [], blocks: [], next: null } : { success: true, history: [], library: [], next: null } };
    if (s.refused.has(call.auth) || !call.auth) return { status: 401, body: { code: 'AUTH_REQUIRED', message: 'Sign in required to optimize prompts.' } };
    const user = JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url')).sub;
    if (path === '/api/entitlement') return { status: 200, body: { tier: 'plus', ...plan, creditsBalance: s.balance[user] } };
    if (path !== '/api/upgrade') return { status: 404, body: {} };
    const key = `${user} ${call.id || new URL(call.url).searchParams.get('requestId')}`;
    const known = s.requests.get(key);
    if (call.method === 'GET') {
      if (!s.status) return { status: 405, body: {} };
      return { status: 200, body: { state: known ? known.state : 'unknown', ...(known?.result ? { result: known.result } : {}), creditsBalance: s.balance[user] } };
    }
    if (known && known.body !== JSON.stringify(call.body)) return { status: 409, body: { code: 'REQUEST_ID_REUSED', message: 'x' } };
    if (known?.state === 'running') return { status: 429, body: { code: 'REQUEST_IN_PROGRESS', message: 'This upgrade is still running.' } };
    if (known) return known.result ? { status: 200, body: { success: true, ...known.result, creditsBalance: s.balance[user] } } : { status: 409, body: { code: 'REQUEST_ALREADY_COMPLETED', message: 'x' } };
    const refusal = await s.answer?.(call);
    if (refusal) return refusal;
    const request = { state: 'running', body: JSON.stringify(call.body) };
    s.requests.set(key, request);
    s.balance[user] -= COST[call.body.mode]; s.charges.push(COST[call.body.mode]);
    const left = s.balance[user]; // as it was when this one was charged
    await s.running?.(call);
    Object.assign(request, { state: 'done', result: { rewritten: `better: ${call.body.text}`, path: 'v4' } });
    await s.after?.(call);
    return { status: 200, body: { success: true, ...request.result, creditsBalance: left } };
  };
  return s;
}

module.exports = { makeServer, COST };
