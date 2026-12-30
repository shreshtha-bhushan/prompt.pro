/**
 * The last reply of a chat, or the text the user selected. Read only when someone asks: this file
 * listens to nothing, keeps nothing and changes nothing in the page.
 *
 * Compared with the real pages on 2026-12-30.
 * Compare all of them again before a release: ChatGPT, Gemini and Grok had all changed.
 *
 *  Site     Turns                                   Answer                        Finished
 *  ChatGPT  [data-conversation-role="user"],        [data-response-body]          data-talvt-turn-state="complete", and
 *           [data-chatgpt-assistant-response]                                     no data-d-streaming-reveal in the turn
 *  Claude   user-message, [data-is-streaming]       .standard-markdown, several   data-is-streaming="false"
 *  Gemini   [data-test-id="user-query"],            [data-model-response-turn-id] data-turn-status="settled", and
 *           [data-test-id="model-response"]                                       no aria-busy="true" in the reply
 *  Grok     user-message, assistant-message         [data-response-markdown]      no Stop button by the box, and
 *                                                                                 no data-sd-animate in the reply
 *
 *  All four: run on a real reply with an emoji (a character), a list, code and a table, every word right; and
 *  watched while a reply was being written. Three say it is finished before the last words appear: ChatGPT with
 *  "complete", Gemini with "settled", Grok with its Stop button. Claude says so only after them.
 *  Grok's last word can come some milliseconds after both of its signs are gone, so panel-bridge.js reads twice.
 *  ChatGPT takes far-away turns out of the page. Scrolled up, the last turn there is an old one: NOT_AT_END.
 *  While it draws a reply, ChatGPT may show its raw text for some seconds, with signs such as ** and :::
 *  In a temporary chat, the ::: lines around a letter stay.
 *
 * A page that does not fit gives NO_REPLY. The user can then select the text: a wrong reply is worse than none.
 */
(() => {
  const MIN_SELECTION = 10;
  /** Text the user is writing, and our own panels. Replies may hold checkboxes, in a list of tasks. */
  const NOT_CHAT = 'textarea, input:not([type="checkbox"]), [contenteditable]:not([contenteditable="false"]), #promptpro-host, .promptpro-container';
  /** ChatGPT puts a letter or a document in a box that can be edited. For a check, it is part of the reply. */
  const NOT_REPLY = NOT_CHAT.replace(':not([contenteditable="false"])', '$&:not([data-testid="chatgpt-writing-block"] *)');

  const SITES = {
    chatgpt: {
      // Without the mark of its state, we can't tell a finished reply from half a one
      user: '[data-conversation-role="user"]', reply: '[data-talvt-turn-state] [data-chatgpt-assistant-response]', answer: '[data-response-body]',
      // It says "complete" up to 10 seconds before the first words appear, and a box gets its words later still
      writing: (last) => last?.closest('[data-talvt-turn-state]:not([data-talvt-turn-state="complete"])')
        || last?.closest('[data-talvt-turn-state]')?.querySelector('[data-d-streaming-reveal]')
        || [...(last?.querySelectorAll('[data-response-body]') ?? [])]
          .some((body) => !body.textContent.trim() && !body.querySelector('img, video, canvas, iframe'))
        || [...(last?.querySelectorAll('[data-testid="chatgpt-writing-block"]') ?? [])]
          .some((box) => !box.querySelector('[contenteditable]')?.textContent.trim()),
      hidden: '[data-virtualized-turns-below]'
    },
    claude: {
      user: '[data-testid="user-message"]', reply: '[data-is-streaming]', answer: '.standard-markdown',
      writing: (last) => last?.matches('[data-is-streaming="true"]')
    },
    gemini: {
      user: '[data-test-id="user-query"]', reply: '[data-test-id="model-response"][data-turn-status]', answer: '[data-model-response-turn-id]',
      // It says "settled" some seconds before the last words appear
      writing: (last) => last?.matches('[data-turn-status]:not([data-turn-status="settled"]), [aria-busy="true"]')
        || last?.querySelector('[aria-busy="true"]')
    },
    grok: {
      user: '[data-testid="user-message"]', reply: '[data-testid="assistant-message"]', answer: '[data-response-markdown]',
      writing: (last) => document.querySelector('form button[aria-label^="Stop"]') || last?.querySelector('[data-sd-animate]')
    }
  };
  const THINKING = '[data-testid="conversation-trace-slot"]';

  /** Not words of the answer: what can be pressed, sources, text for screen readers only, and Gemini's list numbers */
  const SKIP = `button, [role="button"], svg, script, style, noscript, .sr-only, .visually-hidden, .cdk-visually-hidden, .katex-mathml,
    [data-conversation-role], [data-hide-from-message-actions], ${THINKING}, ${NOT_REPLY}`;
  /** A block of code has a line above it with its language */
  const CODE = 'pre, [data-code-block], [data-testid="code-block"], [data-markdown-code], [role="group"]';
  /** ChatGPT's own lines around a letter. Only the subject is meant for the reader. */
  const MARKS = /^:::(?:writing\{(?:.*\bsubject="([^"\n]*)")?.*\})?[ \t]*$/gm;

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
    function walk(node, keepSpace, inCell) {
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
      // A row of a table is one line, also when its cells hold paragraphs
      const edge = (lines) => { if (!inCell) gap(lines); else if (lines && !/\s$/.test(out)) add(' '); };
      const lines = /^(inline|contents|ruby)/.test(display) || cell ? 0 : node.tagName === 'P' ? 2 : 1;
      const code = node.matches(CODE) && node.querySelector('code');
      edge(lines);
      for (const child of code ? [code] : node.childNodes) walk(child, /^(pre|break-spaces)/.test(whiteSpace), inCell || cell);
      edge(lines);
      if (cell && !/\s$/.test(out)) add(' ');
    }
    walk(root, false, false);
    return out.replace(MARKS, (line, subject = '') => subject).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().normalize('NFC');
  }

  const elementOf = (node) => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement);

  /** The selected chat text, or null when it is short, being written, or ours. */
  function chatRange(notChat = NOT_CHAT) {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const text = selection.toString().trim();
    if (range.collapsed || text.length < MIN_SELECTION) return null;
    const el = elementOf(range.commonAncestorContainer);
    if (!el || el.closest(notChat) || [...el.querySelectorAll(notChat)].some((n) => range.intersectsNode(n))) return null;
    return { text, range: range.cloneRange() };
  }

  /** ChatGPT keeps the chat you came from in the page, not displayed: its turns are not of this chat */
  const shown = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility());

  function read(siteId) {
    const chosen = chatRange(NOT_REPLY);
    const selected = chosen && wordsOf(elementOf(chosen.range.commonAncestorContainer), chosen.range);
    if (selected) return { ok: true, text: selected, from: 'selection' };

    const none = { ok: false, code: 'NO_REPLY' };
    const site = Object.hasOwn(SITES, siteId) && SITES[siteId];
    if (!site) return none;
    if (site.hidden && shown(site.hidden).length) return { ok: false, code: 'NOT_AT_END' };
    const turns = shown(`${site.user}, ${site.reply}`);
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
