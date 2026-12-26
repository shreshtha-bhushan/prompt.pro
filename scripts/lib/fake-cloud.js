/** A stand-in for /api/extension/context, for the service worker tests. */
const assert = require('assert');
const { jwt, PROD } = require('./boot-worker');

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const session = (id = 'user_1', token = jwt({ sub: id })) => ({ token, user: { id, email: `${id}@example.test` }, apiBase: PROD });

/** The context route's rules in memory. `hook(call)` may answer first, wait, or throw to be offline. */
function cloud(accounts = {}) {
  const c = { accounts, complete: true, hook: null };
  c.of = (id) => accounts[id] ??= { projects: [], blocks: [] };
  c.server = async (call) => {
    const answer = await c.hook?.(call);
    if (answer) return answer;
    if (!call.url.endsWith('/api/extension/context')) return { status: 401, body: {} };
    const claims = JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url'));
    if (claims.exp * 1000 < Date.now()) return { status: 401, body: {} };
    const mine = c.of(claims.sub); const a = call.body;
    if (!a) return { status: 200, body: { ...structuredClone(mine), complete: c.complete } };
    const put = (list, row) => { const i = list.findIndex((r) => r.id === row.id); if (i < 0) list.push({ createdAt: new Date().toISOString(), ...row }); else list[i] = { ...list[i], ...row }; };
    if (a.action === 'saveProject') {
      if (mine.projects.some((p) => p.id !== a.id && p.name.toLowerCase() === a.name.toLowerCase())) return { status: 409, body: { code: 'NAME_TAKEN' } };
      put(mine.projects, { id: a.id, name: a.name });
    }
    if (a.action === 'saveBlock') {
      if (a.projectId && !mine.projects.some((p) => p.id === a.projectId)) return { status: 409, body: { code: 'PROJECT_GONE' } };
      assert.match(a.id, UUID); assert(a.title && a.content);
      const isNew = !mine.blocks.some((b) => b.id === a.id); // the source is written on create only
      put(mine.blocks, { id: a.id, title: a.title, content: a.content, projectId: a.projectId, ...(isNew ? { source: a.source ?? null } : {}) });
    }
    if (a.action === 'deleteProject') { mine.projects = mine.projects.filter((p) => p.id !== a.id); mine.blocks = mine.blocks.filter((b) => b.projectId !== a.id); }
    if (a.action === 'deleteBlock') mine.blocks = mine.blocks.filter((b) => b.id !== a.id);
    return { status: 200, body: { success: true } };
  };
  return c;
}

module.exports = { cloud, session, uuid, UUID };
