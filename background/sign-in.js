/**
 * PromptPro — signing in from the panel, and what a new user has done so far.
 * Loaded by service-worker.js and uses its functions. The website hands the session over (SYNC_CLERK_TOKEN), as it does
 * without the panel, so signing in there also counts after Cancel or after the time limit.
 *
 * Storage: signIn { state: 'waiting' | 'late', tabId, windowId, backTo, startedAt }   only while someone waits for it
 *          firstUse { welcomed, upgraded }   the welcome is done, and an upgrade has worked
 */

const SIGN_IN_MS = 10 * 60 * 1000;

/** Not present: nobody signs in. `change` returns the new value, or null to remove it. */
function changeSignIn(change) {
  return inStorageQueue(async () => {
    const { signIn = null } = await chrome.storage.local.get(['signIn']);
    const next = change(signIn);
    if (next === signIn) return;
    await (next ? chrome.storage.local.set({ signIn: next }) : chrome.storage.local.remove('signIn'));
  });
}

async function startSignIn({ windowId, backTo = null }) {
  const { authSession } = await chrome.storage.local.get(['authSession']);
  const tab = await chrome.tabs.create({ url: `${safeApiBase(authSession?.apiBase)}/dashboard`, windowId });
  const startedAt = Date.now();
  await changeSignIn(() => ({ state: 'waiting', tabId: tab.id, windowId, backTo, startedAt }));
  watchSignIn(startedAt);
  return { ok: true };
}

const endSignIn = () => changeSignIn(() => null);
const cancelSignIn = async () => { await endSignIn(); return { ok: true }; };

/** The worker is stopped when nothing happens, so the start is compared again each time it wakes up. The panel looks at the clock too. */
function watchSignIn(startedAt) {
  setTimeout(() => changeSignIn((s) => (s?.state === 'waiting' && s.startedAt === startedAt ? { ...s, state: 'late' } : s)), Math.max(0, startedAt + SIGN_IN_MS - Date.now()));
}

chrome.tabs.onRemoved.addListener((tabId) => { changeSignIn((s) => (s?.state === 'waiting' && s.tabId === tabId ? null : s)); });
chrome.storage.local.get(['signIn']).then(({ signIn }) => { if (signIn?.state === 'waiting') watchSignIn(signIn.startedAt); });

const SIGN_IN_MESSAGES = { START_SIGN_IN: startSignIn, CANCEL_SIGN_IN: cancelSignIn };

// ── First use ───────────────────────────────────────────────────

/** Who has used an older version with an account, or chose to go on without one, needs no welcome. */
async function noteInstall(reason) {
  const { firstUse, authSession, skipLogin } = await chrome.storage.local.get(['firstUse', 'authSession', 'skipLogin']);
  if (firstUse || (reason !== 'install' && reason !== 'update')) return;
  const known = reason === 'update' && !!(authSession?.token || skipLogin);
  await chrome.storage.local.set({ firstUse: { welcomed: known, upgraded: known } });
}

/** An upgrade worked, here or with the button in the chat. */
const noteUpgrade = () => inStorageQueue(async () => {
  const { firstUse } = await chrome.storage.local.get(['firstUse']);
  if (firstUse && !firstUse.upgraded) await chrome.storage.local.set({ firstUse: { ...firstUse, upgraded: true } });
});
