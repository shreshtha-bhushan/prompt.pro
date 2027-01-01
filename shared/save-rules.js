/** Rules for saving text, without the page: its title, the link it came from, the plan's limits. */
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
  const FREE_LIMITS = { contextBlocks: 15, savedPrompts: 25 };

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

  const CHAT_HOSTS = { 'chatgpt.com': 'chatgpt', 'chat.openai.com': 'chatgpt', 'claude.ai': 'claude', 'gemini.google.com': 'gemini', 'grok.com': 'grok' };

  /**
   * Where text of any page comes from: one of the four chats, or 'web' with the page's address. That address goes without a
   * user name and the part after ? or #, which can hold private data. A very long one becomes the site's own address.
   */
  function sourceOf(href) {
    let url;
    try { url = new URL(href); } catch { return { site: 'web', url: null }; }
    const site = url.protocol === 'https:' && CHAT_HOSTS[url.host];
    if (site) return { site, url: chatUrl(site, href) };
    if (!/^https?:$/.test(url.protocol)) return { site: 'web', url: null };
    const link = [url.origin + url.pathname, `${url.origin}/`].find((l) => l.length <= MAX_LINK);
    return { site: 'web', url: link ?? null };
  }

  const limitOf = (limits, kind) => limits?.[kind] ?? FREE_LIMITS[kind];

  /** `kind` is 'contextBlocks' or 'savedPrompts'. A plan's limit can also be "unlimited". */
  function isLimitReached(limits, kind, count) {
    const limit = limitOf(limits, kind);
    return typeof limit === 'number' && count >= limit;
  }

  globalThis.PromptProSaveRules = { suggestTitle, chatUrl, sourceOf, limitOf, isLimitReached };
})();
