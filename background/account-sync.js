/**
 * PromptPro — history and saved prompts, shared with the account.
 * Loaded by service-worker.js and uses its functions. The panel only sends messages and reads storage.
 *
 * Storage: pendingDeletes [{ key, owner, kind, items, removed, dueAt, tries, state }]
 *            what was deleted and has not left the account yet. `owner` is the account, null when signed out.
 *            `kind` is 'prompt', 'upgrade' or 'note'. `removed` holds the items as they were, for Undo.
 *            `state` is 'waiting', 'sending', or 'refused': the server said no and the item is back.
 *          activity { owner, times: number[] }: when the account's upgrades of the last 91 days were, newest first
 *          syncStatus { state: 'synced' | 'syncing' | 'error' | 'offline', at }
 */

const DELETE_AFTER_MS = 7 * 1000; // Undo is offered for 6 seconds
const DELETE_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/** A merge, a delete and a sign-out each read the account and then change it, so they take turns. */
const inAccountQueue = createQueue();

const callSyncApi = (userId, action = null) => callAccountApi('/api/extension/sync', userId, action);
const readAccount = (userId) => readAllParts('/api/extension/sync', userId, 'library');
const setSyncStatus = (state) => chrome.storage.local.set({ syncStatus: { state, at: Date.now() } });

const promptKey = (item) => `${item.title}||${item.text}`;
/** Read from the account, or sent there and confirmed. If the account doesn't have it now, it was deleted there. */
const wasInAccount = (item) => item.synced === true || isUuid(item.id);
const isOwnedBy = (userId) => (item) => item.owner == null || item.owner === userId;

/** The account refuses longer ones, and everything that is sent along with one (web/src/lib/validations/api.ts). They stay here. */
const LONGEST_UPGRADE = 10000;
const LONGEST_PROMPT = 20000;
const upgradeFits = (h) => typeof h.text === 'string' && h.text.length <= LONGEST_UPGRADE;
const promptFits = (l) => typeof l.text === 'string' && l.text.length <= LONGEST_PROMPT && String(l.title || '').length <= 200;

/** Upgrades made on the dashboard have no scores, and some old items hold objects. */
function toCloudHistory(h) {
  const number = (v) => (typeof v === 'number' ? v : typeof v?.total === 'number' ? v.total : undefined);
  return {
    text: h.text,
    score: number(h.score),
    originalText: h.originalText?.length <= LONGEST_UPGRADE ? h.originalText || undefined : undefined,
    scoreBefore: number(h.scoreBefore),
    site: h.site || undefined,
    strategy: h.strategy || undefined
  };
}

// ── Deletes that wait ───────────────────────────────────────────

/** Where each kind is kept, and which stored items a deleted one stands for. The account deletes prompts and upgrades by their words. */
const DELETE_KINDS = {
  prompt: { list: 'library', same: (item, stored) => stored.id === item.id || promptKey(stored) === promptKey(item) },
  upgrade: { list: 'history', same: (item, stored) => stored.text === item.text },
  note: {
    list: 'contextBlocks',
    same: (item, stored) => stored.id === item.id || stored.oldId === item.id
      || (!isUuid(item.id) && stored.title === item.title && stored.content === item.text)
  }
};

/** What the account sent, without the items that wait to be deleted there. */
function withoutDeleted(s, kind, items) {
  const waiting = (s.pendingDeletes || [])
    .filter((p) => p.kind === kind && p.owner === s.contextMeta.ownerId && p.state !== 'refused')
    .flatMap((p) => p.items);
  return items.filter((stored) => !waiting.some((item) => DELETE_KINDS[kind].same(item, stored)));
}

/** Takes the items that `gone` picks out of their list, and remembers where they stood. */
function takeOut(list, gone) {
  const removed = [];
  list.forEach((item, index) => { if (gone(item)) removed.push({ index, item }); });
  for (const { item } of removed) list.splice(list.indexOf(item), 1);
  return removed;
}

function putBack(list, removed) {
  for (const { index, item } of removed) {
    if (!list.some((stored) => stored.id === item.id)) list.splice(Math.min(index, list.length), 0, item);
  }
}

async function deleteLater({ kind, items, forAccount }) {
  const rules = Object.hasOwn(DELETE_KINDS, kind) ? DELETE_KINDS[kind] : null;
  if (!rules || !Array.isArray(items)) return contextError('REFUSED');
  const key = crypto.randomUUID();
  const res = await withContext((s) => {
    if (forAccount !== s.contextMeta.ownerId) return contextError('ACCOUNT_CHANGED');
    // Two upgrades with the same words are one on the server
    const wanted = items.filter((item, i) => kind !== 'upgrade' || items.findIndex((other) => other.text === item.text) === i)
      .map(({ id, title, text }) => ({ id, title, text }));
    if (!wanted.length) return;
    const list = s.promptDb[rules.list] ??= [];
    const removed = takeOut(list, (stored) => wanted.some((item) => rules.same(item, stored)));
    s.pendingDeletes.push({ key, owner: forAccount, kind, items: wanted, removed, dueAt: Date.now() + DELETE_AFTER_MS, tries: 0, state: 'waiting' });
  });
  if (!res.ok) return res;
  resumeDeletes();
  return { ok: true, key };
}

async function undoDelete({ key, forAccount }) {
  const res = await withContext((s) => {
    if (forAccount !== s.contextMeta.ownerId) return contextError('ACCOUNT_CHANGED');
    const pending = s.pendingDeletes.find((p) => p.key === key);
    if (pending && pending.owner !== forAccount) return contextError('ACCOUNT_CHANGED');
    const inTime = pending?.state === 'waiting' && !pending.tries && Date.now() < pending.dueAt;
    if (!inTime && pending?.state !== 'refused') return contextError('TOO_LATE');
    // A refused one is back already, and the message about it can go
    if (inTime) putBack(s.promptDb[DELETE_KINDS[pending.kind].list], pending.removed);
    s.pendingDeletes = s.pendingDeletes.filter((p) => p !== pending);
  });
  return res.ok ? { ok: true } : res;
}

let nextDelete = null;

/** Sends the deletes that are due, and sets a timer for the rest. */
async function resumeDeletes() {
  const now = Date.now();
  const { pendingDeletes: pending = [] } = await chrome.storage.local.get(['pendingDeletes']);
  if (!pending.length) return;
  await withContext((s) => {
    const { ownerId } = s.contextMeta;
    s.pendingDeletes = s.pendingDeletes.filter((p) => now - p.dueAt < DELETE_KEPT_MS || (p.owner === ownerId && p.state !== 'refused'));
  });
  if (pending.some((p) => p.dueAt <= now && p.state !== 'refused')) await inAccountQueue(() => sendDeletes());
  const { pendingDeletes: left = [] } = await chrome.storage.local.get(['pendingDeletes']);
  const ahead = left.filter((p) => p.dueAt > Date.now()).map((p) => p.dueAt);
  clearTimeout(nextDelete);
  if (ahead.length) nextDelete = setTimeout(resumeDeletes, Math.min(...ahead) - Date.now());
}

/** Call inside inAccountQueue. With `all`, also those whose Undo time is not over. False when one did not get through. */
async function sendDeletes({ all = false } = {}) {
  const { pendingDeletes: pending = [] } = await chrome.storage.local.get(['pendingDeletes']);
  let allSent = true;
  for (const { key } of pending) {
    let job = null;
    await withContext((s) => {
      const p = s.pendingDeletes.find((d) => d.key === key);
      if (!p || p.state === 'refused' || !(all || p.dueAt <= Date.now())) return;
      const drop = () => { s.pendingDeletes = s.pendingDeletes.filter((d) => d !== p); };
      if (p.owner === null) return drop(); // only this device had it
      if (p.owner !== s.contextMeta.ownerId) return;
      // Saved or made again meanwhile: the account would lose the new one too
      const list = s.promptDb[DELETE_KINDS[p.kind].list] || [];
      p.items = p.items.filter((item) => !list.some((stored) => DELETE_KINDS[p.kind].same(item, stored)));
      if (!p.items.length) return drop();
      p.state = 'sending';
      job = structuredClone(p);
    });
    if (!job) continue;
    const settle = (code, refused = []) => withContext((s) => {
      const p = s.pendingDeletes.find((d) => d.key === key);
      if (!p) return;
      if (code) {
        p.state = 'waiting';
        p.tries += 1;
      } else if (refused.length) {
        const { list, same } = DELETE_KINDS[p.kind];
        p.state = 'refused';
        p.items = refused;
        if (p.owner === s.contextMeta.ownerId) putBack(s.promptDb[list], p.removed.filter((r) => refused.some((item) => same(item, r.item))));
        p.removed = [];
      } else s.pendingDeletes = s.pendingDeletes.filter((d) => d !== p);
    });
    const send = async () => {
      const refused = [];
      for (const item of job.items) {
        const code = await deleteFromAccount(job.kind, item, job.owner);
        if (code === 'REFUSED') refused.push(item);
        else if (code) return settle(code).then(() => code);
      }
      await settle(null, refused);
      return refused.length ? 'REFUSED' : null;
    };
    // A refresh of the context may have read the account before this, so it must not finish after it
    const failed = await (job.kind === 'note' ? inContextQueue(send) : send());
    if (failed) allSent = false;
    if (failed === 'OFFLINE' || failed === 'BUSY') break; // the next one would wait just as long
  }
  return allSent;
}

/** Resolves to an error code, or null when the account no longer has the item. */
async function deleteFromAccount(kind, item, owner) {
  if (kind === 'upgrade') {
    const { code } = await callSyncApi(owner, { action: 'deleteHistory', ...(isUuid(item.id) ? { id: item.id } : {}), text: item.text });
    return code || null;
  }
  // By its words too: this device may hold an id of its own
  const { data, code } = kind === 'prompt' ? await readAccount(owner)
    : isUuid(item.id) ? { data: { blocks: [] } } : await readAccountContext(owner);
  if (!data) return code;
  const ids = new Set((data.library || data.blocks).filter((stored) => DELETE_KINDS[kind].same(item, stored)).map((stored) => stored.id));
  if (isUuid(item.id)) ids.add(item.id);
  for (const id of ids) {
    const res = await (kind === 'prompt' ? callSyncApi(owner, { action: 'deleteLibrary', id }) : callContextApi(owner, { action: 'deleteBlock', id }));
    if (res.code) return res.code;
  }
  return null;
}

// ── Saving a prompt ─────────────────────────────────────────────

async function savePrompt({ title, text, tags, forAccount }) {
  const words = { title: String(title || '').trim().slice(0, 200) || 'Untitled', text: String(text || '') };
  if (!words.text.trim()) return contextError('INVALID', 'Add some text first.');
  if (!promptFits(words)) return contextError('TOO_LONG', 'This prompt is too long. Keep it under 20,000 characters.');
  const id = `lib_${crypto.randomUUID()}`;
  const res = await withContext((s) => {
    if (forAccount !== s.contextMeta.ownerId) return contextError('ACCOUNT_CHANGED');
    // Deleted a moment ago: the account still has it, so nothing needs to be sent
    for (const p of s.pendingDeletes) {
      if (p.kind !== 'prompt' || p.owner !== forAccount || p.state !== 'waiting') continue;
      const back = p.removed.find((r) => promptKey(r.item) === promptKey(words));
      if (!back) continue;
      s.promptDb.library.unshift(back.item);
      p.items = p.items.filter((item) => promptKey(item) !== promptKey(words));
      p.removed = p.removed.filter((r) => promptKey(r.item) !== promptKey(words));
      if (!p.items.length) s.pendingDeletes = s.pendingDeletes.filter((d) => d !== p);
      return;
    }
    s.promptDb.library.unshift({ id, ...words, tags: Array.isArray(tags) ? tags : [], owner: forAccount });
  });
  if (!res.ok) return res;
  if (forAccount) inAccountQueue(() => sendSavedPrompt(id, forAccount));
  return { ok: true };
}

/** When this fails, or the plan has no room, the next merge tries again. A merge may also have sent it already. */
async function sendSavedPrompt(id, userId) {
  const prompt = (await PromptDatabase.getDB()).library.find((l) => l.id === id);
  if (!prompt || wasInAccount(prompt)) return;
  const { data } = await callSyncApi(userId, { action: 'saveLibrary', title: prompt.title, text: prompt.text });
  if (data) await PromptDatabase.markLibrarySynced({ id, forAccount: userId });
}

// ── The merge ───────────────────────────────────────────────────

let mergeInFlight = null;

/** One merge at a time: two would each add the same items to the account. */
function syncAccount() {
  mergeInFlight ??= inAccountQueue(async () => {
    for (;;) { // again when another account signed in meanwhile
      const { userId } = await withContext();
      const { authSession } = await chrome.storage.local.get(['authSession']);
      if (!userId || !authSession?.token) return contextError('SIGNED_OUT');
      const result = await mergeAccount(userId).catch(() => ({ code: 'OFFLINE' }));
      const { userId: now } = await withContext();
      if (now !== userId) continue;
      await setSyncStatus(!result.code ? 'synced' : result.noConnection ? 'offline' : 'error');
      return result.code ? contextError(result.code === 'SIGNED_OUT' ? 'SIGNED_OUT' : 'OFFLINE') : { ok: true };
    }
  }).finally(() => {
    mergeInFlight = null;
    resumeDeletes();
  });
  return mergeInFlight;
}

/** Resolves to { code } when something did not get through. */
async function mergeAccount(userId) {
  await setSyncStatus('syncing');
  ContextStore.refresh(userId);
  const isOurs = isOwnedBy(userId);

  // As it is before the account answers: what is saved and sent meanwhile is missing from that answer too
  const before = await PromptDatabase.getDB();
  const sentBefore = new Set([...(before.history || []), ...(before.library || [])].filter(wasInAccount).map((item) => item.id));
  const { data, code, noConnection } = await readAccount(userId);
  if (!data?.success) return { code: code || 'OFFLINE', noConnection };
  const cloudHistory = data.history || [];
  // The parts come in the order of their ids
  const cloudLibrary = [...(data.library || [])].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

  let library; let history;
  const read = await withContext((s) => {
    if (s.contextMeta.ownerId !== userId) return contextError('ACCOUNT_CHANGED');
    // Another account used this device last. Items from old versions have no owner and may be its.
    if (s.lastUserId && s.lastUserId !== userId) {
      for (const key of ['history', 'library']) s.promptDb[key] = s.promptDb[key].filter((item) => item.owner !== undefined);
    }
    s.lastUserId = userId;
    ({ library, history } = structuredClone(s.promptDb));
  });
  if (!read.ok) return { code: 'ACCOUNT_CHANGED' };

  // Items to keep though the account's answer doesn't have them. One it had before was deleted there.
  const isGone = (item) => wasInAccount(item) && sentBefore.has(item.id);
  const cloudTexts = new Set(cloudHistory.map((h) => h.text));
  // The account sends only its newest history. An older item is still there, so it may go from here too.
  const isLocalUpgrade = (h) => isOurs(h) && !cloudTexts.has(h.text) && !isGone(h);
  const cloudKeys = new Set(cloudLibrary.map(promptKey));
  // When the answer may not be the whole list, a missing prompt may just be older than the rest
  const isLocalPrompt = (l) => isOurs(l) && !cloudKeys.has(promptKey(l)) && (!data.complete || !isGone(l));

  // With the upgrades the account already has, so that the server can correct their site
  const historyToSend = history.filter((h) => isOurs(h) && upgradeFits(h) && (cloudTexts.has(h.text) || !wasInAccount(h)));
  const libraryToSend = library.filter((l) => isLocalPrompt(l) && promptFits(l) && !wasInAccount(l));
  const { sentTexts, sentKeys, ...pushed } = await pushToAccount(userId, historyToSend, libraryToSend);
  const mark = (item, isSent) => (isSent ? { ...item, synced: true } : item);

  const saved = await withContext((s) => {
    if (s.contextMeta.ownerId !== userId) return contextError('ACCOUNT_CHANGED');
    const db = s.promptDb; // as it is now: a chat may have added an upgrade meanwhile
    db.history = [
      ...withoutDeleted(s, 'upgrade', cloudHistory).map((h) => ({
        id: h.id,
        text: h.text,
        score: h.score,
        originalText: h.originalText,
        scoreBefore: h.scoreBefore,
        site: h.site,
        strategy: h.strategy,
        timestamp: new Date(h.createdAt).getTime(),
        owner: userId
      })),
      ...db.history.filter(isLocalUpgrade).map((h) => ({ ...mark(h, sentTexts.has(h.text)), owner: userId }))
    ].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    db.library = [
      ...withoutDeleted(s, 'prompt', cloudLibrary).map((l) => ({ id: l.id, title: l.title, text: l.text, tags: l.tags || [], owner: userId })),
      ...db.library.filter(isLocalPrompt).map((l) => ({ ...mark(l, sentKeys.has(promptKey(l))), owner: userId }))
    ];
  });
  if (!saved.ok) return { code: 'ACCOUNT_CHANGED' };
  // An older server sends none, and one that could not read them neither
  if (data.activity) await chrome.storage.local.set({ activity: { owner: userId, times: data.activity } });
  return pushed;
}

/** What one request may hold: the route takes 500 upgrades and 1,000 prompts, and the host about 4 MB. */
const PUSH_ITEMS = 500;
const PUSH_LENGTH = 1200000;

/**
 * Sends any number of upgrades and prompts, in as many requests as they need. The service worker sends context notes itself.
 * Resolves to what the account has now, `sentTexts` and `sentKeys`, how many prompts the plan had no room for, and
 * { code } when a request did not get through.
 */
async function pushToAccount(userId, history, library) {
  const done = { sentTexts: new Set(), sentKeys: new Set(), noRoom: 0 };
  const waiting = [
    ...history.map((h) => ({ list: 'history', key: h.text, item: toCloudHistory(h) })),
    ...library.map((l) => ({ list: 'library', key: promptKey(l), item: { title: l.title, text: l.text } }))
  ];
  while (waiting.length) {
    const part = [];
    for (let length = 0; waiting.length && part.length < PUSH_ITEMS;) {
      length += JSON.stringify(waiting[0].item).length;
      if (part.length && length > PUSH_LENGTH) break;
      part.push(waiting.shift());
    }
    const of = (list) => part.filter((p) => p.list === list);
    const { data, code, noConnection } = await callSyncApi(userId, {
      action: 'bulkMerge', history: of('history').map((p) => p.item), library: of('library').map((p) => p.item), contextBlocks: []
    });
    if (!data) return { ...done, code, noConnection };
    const left = new Set(data.notSaved?.library); // an older server has room for all
    of('history').forEach((p) => done.sentTexts.add(p.key));
    of('library').forEach((p, place) => { if (!left.has(place)) done.sentKeys.add(p.key); });
    done.noRoom += left.size;
  }
  return done;
}

// ── Clearing and signing out ────────────────────────────────────

/** The account first: history removed only here would come back with the next merge. */
function clearAllHistory({ forAccount }) {
  return inAccountQueue(async () => {
    const { userId, ok } = await withContext();
    if (!ok || forAccount !== userId) return contextError('ACCOUNT_CHANGED');
    const seen = new Set((await PromptDatabase.getDB()).history.map((h) => h.id));
    if (userId) {
      const { code } = await callSyncApi(userId, { action: 'clearHistory' });
      if (code) return contextError(code === 'SIGNED_OUT' ? 'SIGNED_OUT' : 'OFFLINE');
    }
    const res = await withContext((s) => {
      if (s.contextMeta.ownerId !== userId) return contextError('ACCOUNT_CHANGED');
      s.promptDb.history = s.promptDb.history.filter((h) => !seen.has(h.id)); // not one made meanwhile
      s.pendingDeletes = s.pendingDeletes.filter((p) => p.kind !== 'upgrade' || p.owner !== userId);
    });
    if (res.ok && userId) await chrome.storage.local.set({ activity: { owner: userId, times: [] } });
    return res.ok ? { ok: true } : res;
  });
}

/** Sends everything that is only on this device. False when something did not get through, or an upgrade still runs. */
async function sendUnsaved(userId) {
  const deleted = await sendDeletes({ all: true });
  const { upgrades = [] } = await chrome.storage.local.get(['upgrades']);
  const running = upgrades.some((u) => u.owner === userId && (u.state === 'ready' || u.state === 'sent'));
  const db = await PromptDatabase.getDB();
  const unsent = (items = []) => items.filter((item) => isOwnedBy(userId)(item) && !wasInAccount(item));
  const [history, library] = [unsent(db.history), unsent(db.library)];
  const fit = [history.filter(upgradeFits), library.filter(promptFits)];
  const allFit = fit[0].length === history.length && fit[1].length === library.length;
  const { sentTexts, sentKeys, ...pushed } = await pushToAccount(userId, ...fit);
  if (sentTexts.size || sentKeys.size) {
    await withContext((s) => {
      if (s.contextMeta.ownerId !== userId) return;
      const ours = isOwnedBy(userId);
      for (const h of s.promptDb.history || []) if (ours(h) && sentTexts.has(h.text)) h.synced = true;
      for (const l of s.promptDb.library || []) if (ours(l) && sentKeys.has(promptKey(l))) l.synced = true;
    });
  }
  const notes = await ContextStore.flush();
  return deleted && allFit && !pushed.code && !pushed.noRoom && notes.ok && !running;
}

async function signOut({ discard = false } = {}) {
  const { authSession } = await chrome.storage.local.get(['authSession']);
  const userId = authSession?.user?.id || null;
  const res = await inAccountQueue(async () => {
    if (userId && !discard && !(await sendUnsaved(userId).catch(() => false))) return contextError('UNSAVED');
    // The open dashboard sends its session every few seconds, until it is signed out below
    await chrome.storage.local.set({ ignoreSyncUntil: Date.now() + 5000 });
    await chrome.storage.local.remove(['authSession', 'skipLogin', 'lastUserId', 'entitlementSnapshot', 'authExpired', 'syncStatus', 'activity']);
    // Last, so a refresh that was still running can't bring anything back
    await withContext((s) => {
      s.promptDb.history = [];
      s.promptDb.library = [];
      s.pendingDeletes = s.pendingDeletes.filter((p) => p.owner !== userId);
      s.upgrades = s.upgrades.filter((u) => u.owner !== userId);
    });
    await ContextStore.clear(userId);
    return { ok: true };
  });
  if (res.ok) await signOutOnWebsite(authSession);
  return res;
}

/** In the dashboard's open tabs, otherwise in a tab that closes again. */
async function signOutOnWebsite(session) {
  const tabs = await chrome.tabs.query({ url: ['*://app.promptpro.one/*', '*://localhost/*'] });
  const base = safeApiBase(session?.apiBase); // on localhost other programs may have tabs open too
  const dashboards = tabs.filter((tab) => [PROD_API_BASE, base].includes(new URL(tab.url).origin));
  for (const tab of dashboards) chrome.tabs.update(tab.id, { url: `${new URL(tab.url).origin}/signout` });
  if (dashboards.length) return;
  const tab = await chrome.tabs.create({ url: `${base}/signout`, active: false });
  setTimeout(() => chrome.tabs.remove(tab.id).catch(() => {}), 3000);
}

// ── Messages ────────────────────────────────────────────────────

const ACCOUNT_MESSAGES = {
  SYNC_ACCOUNT: syncAccount,
  SAVE_PROMPT: savePrompt,
  DELETE_LATER: deleteLater,
  UNDO_DELETE: undoDelete,
  CLEAR_ALL_HISTORY: clearAllHistory,
  SIGN_OUT: signOut
};

/** Our own pages only. Content scripts run inside other sites and have no use for these. */
const isOwnPage = (sender) => !sender.tab || String(sender.url || '').startsWith(chrome.runtime.getURL(''));

chrome.runtime.onStartup.addListener(() => { resumeDeletes(); });
addEventListener('online', () => { resumeDeletes(); });
resumeDeletes();
