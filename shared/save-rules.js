/** Rules for saving text from a chat, without the page: its title, the chat's link, the plan's limits. */
(() => {
  const MAX_TITLE = 60;
  const MAX_LINK = 500; // the server refuses a longer one

  /** Addresses that open one chat. New and temporary chats have none that lasts. */
  const CHATS = {
    chatgpt: /^https:\/\/(chatgpt\.com|chat\.openai\.com)(\/g\/[^/]+)?\/c\/[^/]+$/,
    claude: /^https:\/\/claude\.ai\/chat\/[^/]+$/,
    gemini: /^https:\/\/gemini\.google\.com(\/u\/\d+)?\/(app|gem\/[^/]+)\/[^/]+$/,
    grok: /^https:\/\/grok\.com\/c\/[^/]+$/
  };

  /** Until the plan is known, as in the panel */
  const FREE_LIMITS = { contextBlocks: 5, savedPrompts: 25 };

  /** The first line that has text. */
  function suggestTitle(text) {
    const line = String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
    return line.slice(0, MAX_TITLE).replace(/[\uD800-\uDBFF]$/, '').trimEnd(); // not half an emoji
  }

  /** The chat's address without the part after ? or #, or null when the page is not one chat. */
  function chatUrl(siteId, href) {
    let link;
    try {
      const url = new URL(href);
      link = url.origin + url.pathname;
    } catch { return null; }
    return link.length <= MAX_LINK && CHATS[siteId]?.test(link) ? link : null;
  }

  const limitOf = (limits, kind) => limits?.[kind] ?? FREE_LIMITS[kind];

  /** `kind` is 'contextBlocks' or 'savedPrompts'. A plan's limit can also be "unlimited". */
  function isLimitReached(limits, kind, count) {
    const limit = limitOf(limits, kind);
    return typeof limit === 'number' && count >= limit;
  }

  globalThis.PromptProSaveRules = { suggestTitle, chatUrl, limitOf, isLimitReached };
})();
