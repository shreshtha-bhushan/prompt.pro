/**
 * PromptPro — upgrades started in the panel. They go on when the panel closes, when the user leaves them,
 * and when Chrome stops this worker. Loaded by service-worker.js and uses its functions.
 *
 * Storage: upgrades [{ id, owner, tabId, url, siteId, projectId, projectName, blocks, text, strategy, tone, mode,
 *                      change, original, attached, body, basic, cost, state, left, startedAt, result?, error? }]
 *            `id` is also the request ID: the server charges once for it and keeps the result for 10 minutes.
 *            `body` is exactly what is sent, so that sending it again is the same request.
 *            `state` is 'ready' (stored, not sent), 'sent', 'done', 'failed', or 'lost' (paid for or not, we can't get it back).
 *            `change` names a quick change of an earlier result. Its text is that result with a directive below it, as the chat
 *            sends it, and `original` is the message it all began with.
 *            `attached` is true when the notes are in the message already, above the user's words.
 *            `left` is true once the user stopped waiting. The result still goes to History.
 */

const UPGRADE_ASK_MS = 2 * 1000;
const UPGRADE_WAIT_MS = 60 * 1000;
/** The server keeps a result this long. After that, sending the request again would be a surprise and a second charge. */
const UPGRADE_FRESH_MS = 10 * 60 * 1000;
const UPGRADE_KEPT_MS = 24 * 60 * 60 * 1000;
const UPGRADE_AWAY_MS = 30 * 24 * 60 * 60 * 1000;
const UPGRADE_COSTS = { quick: 1, advanced: 5, max: 10 };
const UPGRADE_CHOICES = ['tabId', 'url', 'siteId', 'projectId', 'projectName', 'strategy', 'tone', 'mode', 'change', 'original'];
/** Quick changes without AI. The directives are requests to a model, so here is what to write instead. */
const BASIC_CHANGES = {
  steps: (text) => `${text}\n\nWork through it step by step.`,
  format: (text) => `${text}\n\nAnswer with a short heading for each part, then three main points.`,
  expert: (text) => `Act as an expert in this field.\n\n${text}`
};

// ── The request, for the button in the chat as well ─────────────

const UPGRADE_REFUSALS = {
  401: 'Please sign in to PromptPro to optimize prompts.',
  402: 'You are out of credits for this billing period.',
  403: 'This optimization mode requires a higher plan tier.',
  413: 'This prompt is too long for this mode on your plan.',
  429: 'Rate limit reached. Please wait a moment and try again.'
};

/**
 * Asks the server for one upgrade. Takes everything it needs and reads no choices from storage.
 * `beforeSend(token)` runs once there is a token, and stops the request by returning false.
 * Resolves to { data }, { status, payload } when the server refused, { noConnection } or { stopped }.
 */
async function requestUpgrade({ session, apiBase, requestId, body, beforeSend = () => true }) {
  let token = await resolveFreshToken(session, apiBase);
  if (!token) token = await getCookieToken(apiBase);
  if ((await beforeSend(token)) === false) return { stopped: true };

  const post = (base) => fetch(`${base}/api/upgrade`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Request-Id': requestId,
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  try {
    let response;
    try {
      response = await post(apiBase);
    } catch (error) {
      if (apiBase === PROD_API_BASE) throw error;
      response = await post(PROD_API_BASE);
    }
    if (response.status === 401) { // the session may have ended just now
      const renewed = await getNewToken(session, apiBase, token);
      if (renewed) {
        token = renewed;
        response = await post(apiBase);
      }
    }
    if (!response.ok) return { status: response.status, payload: (await response.json().catch(() => null)) || {} };
    const data = await response.json();
    return data?.rewritten ? { data } : { status: response.status, payload: data || {} };
  } catch (_e) {
    return { noConnection: true };
  }
}

// ── The stored list ─────────────────────────────────────────────

/** Changes one stored upgrade in place, when it is still there. `change` also gets the rest of the storage. */
async function changeUpgrade(id, change) {
  let found = null;
  await withContext((s) => {
    const upgrade = s.upgrades.find((u) => u.id === id);
    if (!upgrade) return;
    change(upgrade, s);
    found = structuredClone(upgrade);
  });
  return found;
}

const dropUpgrade = (s, id) => { s.upgrades = s.upgrades.filter((u) => u.id !== id); };

// ── Starting, leaving, closing ──────────────────────────────────

async function startUpgrade(payload) {
  const { text, blocks, forAccount } = payload;
  if (typeof text !== 'string' || !text.trim()) return contextError('EMPTY', 'Please type a prompt first');
  if (text.length > 10000) return contextError('TOO_LONG', 'Prompt too long (max 10,000 characters)');
  const { settings = {} } = await chrome.storage.local.get(['settings']);
  const mode = Object.hasOwn(UPGRADE_COSTS, payload.mode) ? payload.mode : 'quick';
  const basic = !!payload.basic || settings.openrouterEnabled === false;
  const used = fitContextBlocks(blocks, text).blocks;
  const strategy = payload.strategy || 'enhance';
  const tone = payload.tone || null;
  const body = {
    text, strategy, tone, style: null, site: payload.siteId || null, contextBlocks: used,
    lowTokenEnabled: !!settings.lowTokenEnabled, noFluff: settings.noFluff !== false, mode
  };
  let id = crypto.randomUUID();
  let run = runUpgrade;
  const res = await withContext((s) => {
    if (forAccount !== s.contextMeta.ownerId) return contextError('ACCOUNT_CHANGED');
    const same = s.upgrades.find((u) => u.owner === forAccount && u.url === payload.url && u.basic === basic
      && ['ready', 'sent', 'lost'].includes(u.state) && JSON.stringify(u.body) === JSON.stringify(body));
    if (same && same.state !== 'lost') { // it runs already
      same.left = false;
      id = same.id;
      run = null;
      return;
    }
    if (same) {
      if (same.error?.code !== 'RESULT_GONE' && Date.now() - same.startedAt < UPGRADE_FRESH_MS) {
        // The server may have the result, paid for
        Object.assign(same, { state: 'sent', left: false });
        delete same.error;
        id = same.id;
        run = recoverUpgrade;
        return;
      }
      dropUpgrade(s, same.id);
    }
    s.upgrades.push({
      id, owner: forAccount,
      ...Object.fromEntries(UPGRADE_CHOICES.map((key) => [key, payload[key] ?? null])),
      projectName: payload.projectName || '', attached: !!payload.attached, blocks: used, text, strategy, tone, mode, body, basic,
      cost: basic ? 0 : UPGRADE_COSTS[mode], state: 'ready', left: false, startedAt: Date.now()
    });
  });
  if (!res.ok) return res;
  if (run) run(id);
  return { ok: true, id };
}

/** The user stopped waiting. Before it was sent that costs nothing; after it, the result goes to History. */
async function leaveUpgrade({ id, forAccount }) {
  let answer = { ok: true, sent: false, cost: 0 };
  const res = await withContext((s) => {
    if (forAccount !== s.contextMeta.ownerId) return contextError('ACCOUNT_CHANGED');
    const upgrade = s.upgrades.find((u) => u.id === id && u.owner === forAccount);
    if (!upgrade) return;
    answer = { ok: true, sent: upgrade.state !== 'ready', cost: upgrade.cost };
    if (upgrade.state === 'sent') upgrade.left = true;
    else dropUpgrade(s, id);
  });
  return res.ok ? answer : res;
}

/** The user has seen how it ended. */
async function closeUpgrade({ id, forAccount }) {
  const res = await withContext((s) => {
    if (forAccount !== s.contextMeta.ownerId) return contextError('ACCOUNT_CHANGED');
    s.upgrades = s.upgrades.filter((u) => u.id !== id || u.owner !== forAccount || ['ready', 'sent'].includes(u.state));
  });
  return res.ok ? { ok: true } : res;
}

// ── Running ─────────────────────────────────────────────────────

const upgradesInWork = new Set();

/** One worker per upgrade: the panel, a restart and a sign-in may each ask for it. */
async function workOn(id, job) {
  if (upgradesInWork.has(id)) return;
  upgradesInWork.add(id);
  try {
    await job();
  } finally {
    upgradesInWork.delete(id);
  }
}

const runUpgrade = (id) => workOn(id, () => sendStoredUpgrade(id));
const recoverUpgrade = (id) => workOn(id, () => askForUpgrade(id));

async function sendStoredUpgrade(id) {
  const { upgrades = [], authSession: session } = await chrome.storage.local.get(['upgrades', 'authSession']);
  const upgrade = upgrades.find((u) => u.id === id);
  if (!upgrade || !['ready', 'sent'].includes(upgrade.state)) return;
  if (upgrade.basic) return finishUpgrade(id, basicResult(upgrade));
  if ((session?.user?.id || null) !== upgrade.owner) return; // it waits for its own account
  if (!upgrade.owner) return failUpgrade(id, 'SIGNED_OUT');

  const answer = await requestUpgrade({
    session, apiBase: safeApiBase(session.apiBase), requestId: id, body: upgrade.body,
    beforeSend: async (token) => {
      // The user may have left, or another account may have signed in, while the token was renewed
      let go = false;
      await changeUpgrade(id, (u, s) => {
        go = s.contextMeta.ownerId === u.owner && !!token && decodeJWTPayload(token)?.sub === u.owner;
        if (go) u.state = 'sent';
      });
      return go;
    }
  });
  if (answer.stopped) {
    const { authSession: now } = await chrome.storage.local.get(['authSession']);
    return (now?.user?.id || null) === upgrade.owner ? failUpgrade(id, 'SIGNED_OUT') : undefined;
  }
  if (answer.data) return finishUpgrade(id, answer.data);
  if (answer.noConnection || answer.payload.code === 'REQUEST_IN_PROGRESS') return askForUpgrade(id, { waitFirst: true });
  if (answer.payload.code === 'REQUEST_ALREADY_COMPLETED') return loseUpgrade(id, 'RESULT_GONE');
  if (answer.status === 401) return failUpgrade(id, 'SIGNED_OUT');
  const refused = [answer.payload.code || `HTTP_${answer.status}`,
    answer.payload.message || UPGRADE_REFUSALS[answer.status] || "The upgrade didn't work. Please try again.", answer.status];
  // Not our server's words but an error page on the way: the upgrade may be done and paid for
  if (answer.status >= 500 && !answer.payload.code) return askForUpgrade(id, { waitFirst: true, refused });
  return failUpgrade(id, ...refused);
}

/** For an upgrade that was sent and whose answer did not arrive. `refused` is how it failed, in case the server never had it. */
async function askForUpgrade(id, { waitFirst = false, refused = null } = {}) {
  const until = Date.now() + UPGRADE_WAIT_MS;
  for (let first = !waitFirst; ; first = false) {
    if (!first) await new Promise((resolve) => setTimeout(resolve, UPGRADE_ASK_MS));
    const { upgrades = [] } = await chrome.storage.local.get(['upgrades']);
    const upgrade = upgrades.find((u) => u.id === id);
    if (!upgrade || upgrade.state !== 'sent') return;

    const { data, code, status } = await callAccountApi(`/api/upgrade?requestId=${encodeURIComponent(id)}`, upgrade.owner);
    if (data?.state === 'done') return data.result?.rewritten ? finishUpgrade(id, data.result) : loseUpgrade(id, 'RESULT_GONE');
    if (code === 'SIGNED_OUT') {
      const { authSession } = await chrome.storage.local.get(['authSession']);
      return authSession?.user?.id === upgrade.owner ? failUpgrade(id, 'SIGNED_OUT') : undefined;
    }
    if (refused && data?.state === 'unknown') return failUpgrade(id, ...refused);
    if (refused && (status === 404 || status === 405)) return loseUpgrade(id, 'NO_ANSWER');
    // Never arrived, failed and refunded, or a server that can't say: the same request under the same ID is safe while it is fresh
    if (data?.state === 'unknown' || status === 404 || status === 405) {
      const now = await changeUpgrade(id, () => {});
      const again = now && !now.left && Date.now() - now.startedAt < UPGRADE_FRESH_MS;
      return again ? sendStoredUpgrade(id) : loseUpgrade(id, 'NO_ANSWER');
    }
    if (Date.now() + UPGRADE_ASK_MS > until) return loseUpgrade(id, 'NO_ANSWER');
  }
}

// ── How it ends ─────────────────────────────────────────────────

const basicResult = (u) => ({ rewritten: Object.hasOwn(BASIC_CHANGES, u.change || '') ? BASIC_CHANGES[u.change](u.text.replace(/\n\n\[Refinement Directive: [^\]]*\]$/, ''))
  : fallbackLocal(u.attached ? u.text : PromptProContext.withNotes(u.text, u.blocks), u.strategy, u.tone, u.body.lowTokenEnabled) });

/** Adds the result to its own account's History, once, and lets it go when nobody waits for it. */
function handOver(u, s) {
  if (u.owner !== s.contextMeta.ownerId) {
    u.left = true; // its account finds it in History
    return;
  }
  if (!u.saved) {
    u.saved = true;
    s.promptDb.history.unshift({
      id: `h_${u.id}`, text: u.result.rewritten, score: u.result.score.after, originalText: u.original || u.text, scoreBefore: u.result.score.before,
      site: u.siteId || 'unknown', strategy: u.strategy, timestamp: Date.now(), owner: u.owner
    });
    s.promptDb.history.splice(s.promptDb.historyLimit || 50);
  }
  if (u.left) dropUpgrade(s, u.id);
}

async function finishUpgrade(id, { rewritten }) {
  const ended = await changeUpgrade(id, (u, s) => {
    u.state = 'done';
    u.result = {
      rewritten,
      score: { before: scorePrompt(u.original || u.text).total, after: scorePrompt(rewritten).total },
      contextUsed: u.blocks.map((b) => b.title)
    };
    handOver(u, s);
  });
  if (!ended) return;
  await noteUpgrade();
  const { before, after } = ended.result.score;
  swTrack('optimization_run', {
    mode: ended.mode, source: 'panel', site: ended.siteId || null, is_local: ended.basic, strategy: ended.strategy, tone: ended.tone,
    notes: ended.blocks.length, score_before: before, score_after: after
  });
  if (!ended.basic) await refreshEntitlement(ended.owner);
}

const failUpgrade = (id, code, message = code === 'SIGNED_OUT' ? 'Sign in to upgrade.' : '', status = undefined) => endUpgrade(id, 'failed', { code, message, ...(status ? { status } : {}) });
const loseUpgrade = (id, code) => endUpgrade(id, 'lost', { code, message: "We couldn't get this upgrade back." });

async function endUpgrade(id, state, error) {
  const ended = await changeUpgrade(id, (u) => Object.assign(u, { state, error }));
  if (!ended) return;
  swTrack('optimization_failed', { mode: ended.mode, error_type: error.code, site: ended.siteId || null, source: 'panel' });
  if (ended.owner) await refreshEntitlement(ended.owner);
}

// ── After a restart or a sign-in ────────────────────────────────

async function resumeUpgrades() {
  const { upgrades: stored = [] } = await chrome.storage.local.get(['upgrades']);
  if (!stored.length) return;
  const now = Date.now();
  let toDo = [];
  await withContext((s) => {
    const { ownerId } = s.contextMeta;
    const running = (u) => u.state === 'ready' || u.state === 'sent';
    s.upgrades = s.upgrades.filter((u) => now - u.startedAt < (u.owner !== ownerId ? UPGRADE_AWAY_MS : running(u) ? Infinity : UPGRADE_KEPT_MS));
    const mine = s.upgrades.filter((u) => u.owner === ownerId);
    for (const u of mine) if (u.state === 'done') handOver(u, s);
    toDo = mine.filter(running).map(({ id, state, startedAt }) => ({ id, state, startedAt }));
  });
  for (const { id, state, startedAt } of toDo) {
    if (state === 'sent') recoverUpgrade(id);
    else if (now - startedAt < UPGRADE_FRESH_MS) runUpgrade(id);
    else failUpgrade(id, 'NOT_SENT', "This upgrade didn't start. Please try again.");
  }
}

const UPGRADE_MESSAGES = {
  START_UPGRADE: startUpgrade, LEAVE_UPGRADE: leaveUpgrade, CLOSE_UPGRADE: closeUpgrade,
  // From a panel that waits. Any message starts a worker that Chrome has stopped, and keeps one from being stopped.
  RESUME_UPGRADES: async () => { await resumeUpgrades(); return { ok: true }; }
};

resumeUpgrades();
