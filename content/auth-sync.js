/**
 * PromptPro Auth Sync Script
 * Injected into the PromptPro web dashboard (localhost and production)
 * Listens for Clerk auth tokens from the web app and forwards them to the extension.
 */
window.addEventListener("message", (event) => {
  // Only accept messages from the same window
  if (event.source !== window) return;

  if (event.data && event.data.type === "PROMPT_PRO_SYNC_TOKEN") {
    try {
      chrome.runtime.sendMessage({
        type: "SYNC_CLERK_TOKEN",
        payload: {
          ...event.data.payload,
          apiBase: window.location.origin
        }
      }, (response) => {
        const _err = chrome.runtime.lastError;
        if (response && response.success) {
          console.log("[PromptPro] Successfully synced auth token to extension from:", window.location.origin);
        }
      });
    } catch (err) {}
  }

  if (event.data && event.data.type === "PROMPT_PRO_SYNC_SIGNOUT") {
    try {
      chrome.runtime.sendMessage({ type: "CLEAR_AUTH_SESSION" });
    } catch (err) {}
  }

  if (event.data && event.data.type === "PROMPTPRO_UPDATE_SETTINGS") {
    try {
      const payload = event.data.payload || {};
      const extSettings = {
        enabled: payload.enabled !== undefined ? payload.enabled : true,
        defaultStrategy: payload.defaultStrategy || "enhance",
        defaultTone: payload.defaultTone === "none" ? null : payload.defaultTone || null,
        lowTokenEnabled: Boolean(payload.lowTokenEnabled),
        noFluff: Boolean(payload.noFluff),
        siteMemory: Boolean(payload.siteMemory),
        autocompleteEnabled: Boolean(payload.autocompleteEnabled)
      };
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['settings'], (res) => {
          const current = res.settings || {};
          const merged = { ...current, ...extSettings };
          chrome.storage.local.set({ settings: merged, ...extSettings }, () => {
            console.log("[PromptPro] Successfully synced web dashboard settings to extension storage:", merged);
          });
        });
      }
      chrome.runtime.sendMessage({ type: "UPDATE_SETTINGS", payload: extSettings }, () => {
        if (chrome.runtime.lastError) {}
      });
    } catch (err) {
      console.warn("[PromptPro AuthSync] Could not sync settings to extension.", err);
    }
  }
});

/** One setting at a time, and only an answer after it was stored. What the panel shows where nothing is stored is told the same way. */
const PP_SETTINGS = {
  enabled: [true, 'boolean'], defaultStrategy: ['enhance', /^(enhance|elaborate|concise)$/], defaultTone: [null, /^[a-z]{1,30}$/],
  lowTokenEnabled: [false, 'boolean'], noFluff: [true, 'boolean'], siteMemory: [true, 'boolean'], autocompleteEnabled: [false, 'boolean']
};
const ppTakes = (key, value) => {
  if (!Object.hasOwn(PP_SETTINGS, key)) return false;
  const rule = PP_SETTINGS[key][1];
  return rule === 'boolean' ? typeof value === 'boolean' : typeof value === 'string' ? rule.test(value) : key === 'defaultTone' && value === null;
};
window.addEventListener("message", async (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const { type, id, key, value } = event.data || {};
  if (typeof id !== 'string') return;
  const answer = (data) => window.postMessage({ ...data, id }, window.location.origin);

  if (type === "PROMPTPRO_SET_SETTING") {
    let ok = false;
    try {
      // The service worker stores them one after another, those of the panel too
      if (ppTakes(key, value)) ok = !!(await chrome.runtime.sendMessage({ type: "UPDATE_SETTINGS", payload: { [key]: key === 'defaultTone' && value === 'none' ? null : value } }))?.success;
    } catch (err) {} // the extension was updated while this page was open
    answer({ type: "PROMPTPRO_SETTING_SAVED", ok });
  }

  if (type === "PROMPTPRO_GET_SETTINGS") {
    try {
      const { settings = {} } = await chrome.storage.local.get(['settings']);
      answer({ type: "PROMPTPRO_SETTINGS", settings: Object.fromEntries(Object.entries(PP_SETTINGS).map(([name, [first]]) => [name, settings[name] ?? first])) });
    } catch (err) {} // no answer: the page keeps its Save button
  }
});
// A page that asked before this script was here asks again
window.postMessage({ type: "PROMPTPRO_READY" }, window.location.origin);
