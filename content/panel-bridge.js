/**
 * What the side panel sees and changes in this chat. While the panel is open it is told the user's own
 * words in the message box; it asks for changes by message, and nothing the user typed since is written over.
 */
(() => {
  const LOOK_MS = 400;
  const flat = (text) => text.replace(/\s+/g, '');
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const here = () => location.origin + location.pathname;

  // A request to fix a reply, and work continued from another AI, can hold a reply's text, which must not leave this
  // page. While it is in the message box, Autocomplete gets nothing of the box, also when the user has changed it, until the box is empty again.
  // Also in a draft the site put back. See fixRequest in panel/src/screens/CheckSheet.tsx and packText in panel/src/lib/handover.ts
  const REQUEST = /Rewrite (?:your last reply|the text below)\. Keep these rules:|I am continuing work from (?:ChatGPT|Claude|Gemini|Grok|another chat)\./;
  let held = false;
  let writing = false;
  /** Whether Autocomplete must not see `text`, the user's part of the message box */
  function quiet(text) {
    if (held && !writing && String(text ?? '').trim().length < 5) held = false;
    return held || REQUEST.test(text ?? '');
  }

  /**
   * getPicker() returns the context picker, getText(input) the text of the message box and score(text) its
   * score. closeOthers() closes what is open on the page: it would show or apply an older message.
   */
  function start({ adapter, getPicker, getText, score, closeOthers }) {
    /** The user's words, and the notes above them. Notes the user edited can't be told apart, and count as words. */
    function read() {
      const text = getText(adapter.getInputField());
      const attached = getPicker()?.attachment(text) || null;
      return { text: attached ? PromptProContext.splitAttached(text, attached.text).userText : text, attached };
    }

    function pageState() {
      const { text } = read();
      return { site: adapter.siteId, hasBox: !!adapter.getInputField(), text, score: score(text), notes: getPicker()?.status() || 'add' };
    }

    // ── Telling the panel ──

    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== 'promptpro-panel') return;
      let seen = null;
      let sent = '';
      const look = () => {
        if (document.hidden && sent) return;
        // Sites empty the box without an event. Reading its text makes the page lay itself out, so look first if anything changed.
        const input = adapter.getInputField();
        const now = `${input ? input.value ?? input.innerHTML : null}\n${getPicker()?.status()}`;
        if (now === seen) return;
        seen = now;
        const state = pageState();
        if (JSON.stringify(state) === sent) return;
        sent = JSON.stringify(state);
        port.postMessage(state);
      };
      look();
      const timer = setInterval(look, LOOK_MS);
      port.onDisconnect.addListener(() => clearInterval(timer));
    });

    // ── Doing what the panel asks, one thing at a time ──

    /** `quiet` keeps the text from Autocomplete. The answer says how it was before, for Undo. */
    async function write({ text, expected, url, quiet: hold }) {
      if (url !== here()) return { ok: false, code: 'MOVED' };
      if (!adapter.getInputField()) return { ok: false, code: 'NO_BOX' };
      const { text: previous, attached } = read();
      if (expected !== previous) return { ok: false, code: 'CHANGED', now: previous };
      closeOthers();
      const before = held;
      held ||= !!hold;
      writing = true; // some editors empty the box first
      let done, now;
      try {
        done = await (attached ? getPicker().replaceUserText(text) : adapter.setPromptText(text));
        // Some editors draw the change, or undo it, a moment later
        await wait(50);
        now = read().text;
        for (let waited = 0; flat(now) !== flat(text) && waited < 500; waited += 25) {
          await wait(25);
          now = read().text;
        }
      } finally { writing = false; }
      if (now === previous && flat(text) !== flat(previous)) {
        held = before;
        return { ok: false, code: 'REFUSED' };
      }
      if (done === false) return { ok: false, code: 'CHANGED', now };
      // Words typed at the end meanwhile are not ours: Undo has to ask about them
      const typed = flat(now) !== flat(text) && flat(now).startsWith(flat(text));
      held = hold ?? before;
      return { ok: true, previous, written: typed ? text : now, quiet: before };
    }

    const answers = {
      PANEL_ADD_NOTES: async () => ({ ok: !!(await getPicker()?.attach()) }),
      PANEL_REMOVE_NOTES: async () => ({ ok: !!(await getPicker()?.detach()) }),
      PANEL_READ: async () => {
        await getPicker()?.refresh();
        const { text, attached } = read();
        const hasBox = !!adapter.getInputField();
        const blocks = attached ? attached.blocks : PromptProContext.blocksNotInText(getPicker()?.inUse().blocks || [], text);
        return { ok: true, text, blocks: blocks.map(({ title, content }) => ({ title, content })), attached: !!attached, url: here(), site: adapter.siteId, hasBox };
      },
      // The reply is read here and nowhere else: only a press in the panel sends this
      PANEL_READ_REPLY: async () => {
        const reply = PromptProReply.read(adapter.siteId);
        if (!reply.ok) return reply;
        if (reply.from === 'reply') {
          // A page can look finished just before the last word comes
          await new Promise((done) => { setTimeout(done, 250); });
          const again = PromptProReply.read(adapter.siteId);
          if (again.text !== reply.text) return { ok: false, code: 'WRITING' };
        }
        return { ...reply, url: here() };
      },
      PANEL_WRITE: write
    };

    let last = Promise.resolve();
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (sender.id !== chrome.runtime.id || !Object.hasOwn(answers, message.type)) return;
      last = last.then(() => answers[message.type](message)).catch(() => ({ ok: false, code: 'REFUSED' })).then(sendResponse);
      return true; // async
    });
  }

  globalThis.PromptProBridge = { start, quiet };
})();
