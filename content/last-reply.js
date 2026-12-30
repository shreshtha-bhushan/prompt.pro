/**
 * The last reply of a chat, or the text the user selected. Read only when someone asks: this file
 * listens to nothing, keeps nothing and changes nothing in the page.
 *
 * NOT YET PROVEN on the real sites. The table below is from general knowledge of the pages, not from
 * looking at them; compare each line in a real chat, and write the date here, before a release.
 *
 *  Site     Turns                                Answer                        Still being written
 *  ChatGPT  [data-message-author-role]           .markdown                     the Stop button by the box
 *  Claude   user-message, [data-is-streaming]    .standard-markdown            data-is-streaming="true"
 *  Gemini   user-query, model-response           message-content               aria-busy="true"
 *  Grok     [id^="response-"], user: .items-end  .response-content-markdown    the Stop button by the box
 *
 * A page that does not fit gives NO_REPLY. The user can then select the text: a wrong reply is worse than none.
 */
(() => {
  const MIN_SELECTION = 10;
  /** Text the user is writing, and our own panels. Replies may hold checkboxes, in a list of tasks. */
  const NOT_CHAT = 'textarea, input:not([type="checkbox"]), [contenteditable]:not([contenteditable="false"]), #promptpro-host, .promptpro-container';

  const SITES = {
    chatgpt: {
      user: '[data-message-author-role="user"]', reply: '[data-message-author-role="assistant"]', answer: '.markdown',
      writing: () => document.querySelector('button[data-testid="stop-button"]')
    },
    claude: {
      user: '[data-testid="user-message"]', reply: '[data-is-streaming]', answer: '.standard-markdown',
      writing: (last) => last?.matches('[data-is-streaming="true"]')
    },
    gemini: {
      user: 'user-query', reply: 'model-response', answer: 'message-content',
      writing: (last) => last?.querySelector('message-content[aria-busy="true"]')
    },
    grok: {
      user: '[id^="response-"].items-end', reply: '[id^="response-"].items-start', answer: '.response-content-markdown',
      writing: () => document.querySelector('form button[aria-label^="Stop"]')
    }
  };
  const THINKING = 'model-thoughts, .thinking-container';

  /** Not words of the answer: what can be pressed, sources, and text for screen readers only */
  const SKIP = `button, [role="button"], svg, script, style, noscript, .sr-only, .visually-hidden, .cdk-visually-hidden, .katex-mathml,
    source-footnote, sources-carousel-inline, [data-testid="webpage-citation-pill"], ${THINKING}, ${NOT_CHAT}`;
  /** A block of code has a line above it with its language */
  const CODE = 'pre, code-block, [data-testid="code-block"], [role="group"]';

  /** The words of an element as they are on the screen, line by line. With a range, only those inside it. */
  function wordsOf(root, range) {
    let out = '';
    let breaks = 0;
    const gap = (lines) => { breaks = Math.max(breaks, lines); };
    const add = (text) => {
      if (!text) return;
      if (breaks) {
        if (!text.trim()) return;
        if (out) out = out.trimEnd() + '\n'.repeat(breaks);
        breaks = 0;
      }
      out += text;
    };
    function walk(node, keepSpace) {
      if (range && !range.intersectsNode(node)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const from = range && node === range.startContainer ? range.startOffset : 0;
        const to = range && node === range.endContainer ? range.endOffset : node.length;
        const text = node.data.slice(from, to);
        if (keepSpace) return add(text);
        const flat = text.replace(/\s+/g, ' ');
        return add(/\s$/.test(out) ? flat.trimStart() : flat);
      }
      if (node.nodeType !== Node.ELEMENT_NODE || (node !== root && node.matches(SKIP))) return;
      if (node.tagName === 'BR') return add('\n');
      if (node.tagName === 'IMG') return add(/\p{RGI_Emoji}/v.test(node.alt) ? node.alt : '');
      const { display, visibility, whiteSpace } = getComputedStyle(node);
      if (display === 'none' || visibility === 'hidden') return;
      const cell = display === 'table-cell';
      const lines = /^(inline|contents|ruby)/.test(display) || cell ? 0 : node.tagName === 'P' ? 2 : 1;
      const code = node.matches(CODE) && node.querySelector('code');
      gap(lines);
      for (const child of code ? [code] : node.childNodes) walk(child, /^(pre|break-spaces)/.test(whiteSpace));
      gap(lines);
      if (cell) add(' ');
    }
    walk(root, false);
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().normalize('NFC');
  }

  const elementOf = (node) => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement);

  /** The selected chat text, or null when it is short, being written, or ours. */
  function chatRange() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const text = selection.toString().trim();
    if (range.collapsed || text.length < MIN_SELECTION) return null;
    const el = elementOf(range.commonAncestorContainer);
    if (!el || el.closest(NOT_CHAT) || [...el.querySelectorAll(NOT_CHAT)].some((n) => range.intersectsNode(n))) return null;
    return { text, range: range.cloneRange() };
  }

  function read(siteId) {
    const chosen = chatRange();
    const selected = chosen && wordsOf(elementOf(chosen.range.commonAncestorContainer), chosen.range);
    if (selected) return { ok: true, text: selected, from: 'selection' };

    const none = { ok: false, code: 'NO_REPLY' };
    const site = Object.hasOwn(SITES, siteId) && SITES[siteId];
    if (!site) return none;
    const turns = [...document.querySelectorAll(`${site.user}, ${site.reply}`)];
    const last = turns.at(-1);
    if (site.writing(last)) return { ok: false, code: 'WRITING' };
    // Without the user's own message we can't tell whose words these are
    if (!last?.matches(site.reply) || !turns.some((t) => t.matches(site.user))) return none;
    const text = [...last.querySelectorAll(site.answer)]
      .filter((el) => !el.closest(THINKING) && !el.parentElement.closest(site.answer))
      .map((el) => wordsOf(el)).filter(Boolean).join('\n\n');
    return text ? { ok: true, text, from: 'reply' } : none;
  }

  globalThis.PromptProReply = { chatRange, read };
})();
