/** A stand-in for /api/extension/context and /api/extension/sync, for the service worker tests. */
const assert = require('assert');
const { jwt, PROD } = require('./boot-worker');

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const session = (id = 'user_1', token = jwt({ sub: id })) => ({ token, user: { id, email: `${id}@example.test` }, apiBase: PROD });

/** The sync route: an account's upgrades and saved prompts. Upgrades are deleted by their text, all with the same text at once. */
function sync(mine, a, id) {
  mine.history ??= []; mine.library ??= [];
  const add = ({ title, text }) => mine.library.push({ id: id(), title, text });
  if (!a) return { status: 200, body: { success: true, history: structuredClone(mine.history), library: structuredClone(mine.library), contextBlocks: [], ...(mine.activity ? { activity: mine.activity } : {}) } };
  // As in web/src/lib/validations/api.ts: with one that is too long, all are refused
  const long = (item, max) => item.text.length > max || (item.originalText || '').length > max || (item.title || '').length > 200;
  if (a.action === 'bulkMerge' && (a.history.some((h) => long(h, 10000)) || a.library.some((l) => long(l, 20000)))) return { status: 400, body: {} };
  if (a.action === 'saveLibrary' && long(a, 20000)) return { status: 400, body: {} };
  if (a.action === 'bulkMerge') {
    for (const l of a.library) if (!mine.library.some((m) => m.title === l.title && m.text === l.text)) add(l);
    for (const h of a.history) if (!mine.history.some((m) => m.text === h.text)) mine.history.push({ ...h, id: id(), createdAt: '2026-01-01T00:00:00Z' });
  } else if (a.action === 'saveLibrary') add(a);
  else if (a.action === 'clearHistory') mine.history = [];
  else if (a.action === 'deleteLibrary') { assert.match(a.id, UUID); mine.library = mine.library.filter((l) => l.id !== a.id); }
  else if (a.action === 'deleteHistory') { if (a.id) assert.match(a.id, UUID); mine.history = mine.history.filter((h) => h.id !== a.id && h.text !== a.text); }
  else return { status: 400, body: {} };
  return { status: 200, body: { success: true } };
}

/** The routes' rules in memory. `hook(call)` may answer first, wait, or throw to be offline. */
function cloud(accounts = {}) {
  const c = { accounts, complete: true, hook: null };
  c.of = (id) => accounts[id] ??= { projects: [], blocks: [] };
  c.server = async (call) => {
    const answer = await c.hook?.(call);
    if (answer) return answer;
    const isSync = call.url.endsWith('/api/extension/sync');
    if (!isSync && !call.url.endsWith('/api/extension/context')) return { status: 401, body: {} };
    const claims = JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url'));
    if (claims.exp * 1000 < Date.now()) return { status: 401, body: {} };
    const mine = c.of(claims.sub); const a = call.body;
    if (isSync) return sync(mine, a, () => uuid(5000 + (c.made = (c.made || 0) + 1)));
    if (!a) return { status: 200, body: { ...structuredClone(mine), complete: c.complete } };
    const put = (list, row) => { const i = list.findIndex((r) => r.id === row.id); if (i < 0) list.push({ createdAt: new Date().toISOString(), ...row }); else list[i] = { ...list[i], ...row }; };
    if (a.action === 'saveProject') {
      if (mine.projects.some((p) => p.id !== a.id && p.name.toLowerCase() === a.name.toLowerCase())) return { status: 409, body: { code: 'NAME_TAKEN' } };
      put(mine.projects, { id: a.id, name: a.name });
    }
    if (a.action === 'saveBlock') {
      if (a.projectId && !mine.projects.some((p) => p.id === a.projectId)) return { status: 409, body: { code: 'PROJECT_GONE' } };
      assert.match(a.id, UUID); assert(a.title && a.content);
      const old = mine.blocks.find((b) => b.id === a.id); // the source and the kind are written on create only
      if (a.kind && !a.projectId) return { status: 400, body: {} };
      if (!old && a.kind === 'rules' && mine.blocks.some((b) => b.kind === 'rules' && b.projectId === a.projectId)) return { status: 409, body: { code: 'RULES_EXIST' } };
      const kind = !old ? a.kind ?? null : old.projectId === a.projectId ? old.kind ?? null : null; // a moved rules note becomes a normal one
      put(mine.blocks, { id: a.id, title: a.title, content: a.content, projectId: a.projectId, kind, ...(old ? {} : { source: a.source ?? null }) });
    }
    if (a.action === 'deleteProject') { mine.projects = mine.projects.filter((p) => p.id !== a.id); mine.blocks = mine.blocks.filter((b) => b.projectId !== a.id); }
    if (a.action === 'deleteBlock') mine.blocks = mine.blocks.filter((b) => b.id !== a.id);
    return { status: 200, body: { success: true } };
  };
  return c;
}

module.exports = { cloud, session, uuid, UUID };
