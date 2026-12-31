/**
 * The capsule and panel beside the message box: choose a project, turn notes on, and put them
 * above the user's text. The service worker keeps the projects and blocks; this file asks
 * it for them and sends it changes. What was attached is remembered here, for this tab only.
 */
(() => {
  const RULES = globalThis.PromptProContext;
  const UPGRADE_LIMIT = 12000; // LIMITS.all in shared/find-notes.js
  const NARROW_BOX = 480;
  const EDGE = 12; // between the panel and the message box or the window
  const GHOST = '#promptpro-ghost-text, #promptpro-ghost-overlay'; // autocomplete's grey text

  const flat = (text) => String(text || '').replace(/\s+/g, '');
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const HOLD_MS = 4000; // how long an editor gets to take a selection over
  /** The next time the page is drawn. False when that takes longer than `ms`: a hidden tab is never drawn. */
  const nextFrame = (ms) => Promise.race([new Promise((r) => { requestAnimationFrame(() => r(true)); }), wait(ms).then(() => false)]);

  // ── Writing in the message box ──────────────────────────────
  // Only the part that changes is selected and typed over. The rest of the message keeps its
  // formatting, mentions and files. Places are counted in non-space characters, because each
  // site's editor changes spaces and line breaks.

  const isField = (input) => input.tagName === 'TEXTAREA' || input.tagName === 'INPUT';

  function textNodes(input) {
    const nodes = [];
    const walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(GHOST)) nodes.push(walker.currentNode);
    return nodes;
  }

  const plainText = (input) => (isField(input) ? input.value : textNodes(input).map((n) => n.data).join(''));

  /** Where non-space character number `count` stands in `text`, or its length. */
  function indexAfter(text, count) {
    let seen = 0;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      if (seen === count) return i;
      seen++;
    }
    return text.length;
  }

  /** True when the box has only lines and their text: no picture, mention or file. */
  const onlyLines = (input) => !input.querySelector(':not(p, div, span, br), [contenteditable="false"]');

  /**
   * Selects from the start, or from non-space character `from`, to character `to`, or to the end.
   * `all` selects the empty lines at the end too.
   */
  function selectPart(input, from, to, all = false) {
    const nodes = textNodes(input);
    const place = (index, side) => {
      for (const node of nodes) {
        // The end of one line and the start of the next have the same index
        if (index < node.length || (side === 'end' && index === node.length)) return [node, index];
        index -= node.length;
      }
      const last = nodes[nodes.length - 1];
      return last ? [last, last.length] : null;
    };
    const text = plainText(input);
    const start = place(from ? indexAfter(text, from) : 0, 'start');
    const end = to === 0 ? start : place(to === null ? text.length : indexAfter(text, to), to === null ? 'end' : 'start');
    const range = document.createRange();
    if (!start) { // an empty box: inside its first line
      let line = input;
      while (line.firstElementChild && line.firstElementChild.tagName !== 'BR') line = line.firstElementChild;
      range.setStart(line, 0);
    } else {
      const set = (side, [node, offset]) => {
        // Never write inside a mention or a file: stop in front of it
        const fixed = node.parentElement.closest('[contenteditable="false"]');
        if (fixed && input.contains(fixed)) range[`set${side}${side === 'Start' || to !== null ? 'Before' : 'After'}`](fixed);
        else range[`set${side}`](node, offset);
      };
      set('Start', start);
      set('End', end);
      // Nothing after `from`: also the empty lines at the end, so that none are left below the new text
      if (all || (from && to === null && range.collapsed)) range.setEnd(input, input.childNodes.length);
    }
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  /**
   * selectPart(), and waits until the editor has taken the selection over. Claude's editor
   * writes at its own cursor, and puts its old one back when the page is next drawn after it
   * gets the focus: then select again. On a busy page that can take long, so wait for the page
   * to be drawn, not for a fixed time. False when the editor never takes it, or the page is not
   * drawn in time: its old cursor may then still come back, and the text would land there.
   */
  async function selectAndHold(input, from, to, all) {
    const held = () => {
      const selection = window.getSelection();
      if (!selection.rangeCount || !input.contains(selection.anchorNode)) return '';
      const range = selection.getRangeAt(0);
      const before = document.createRange();
      before.selectNodeContents(input);
      before.setEnd(range.startContainer, range.startOffset);
      return `${flat(before).length}:${flat(range).length}`;
    };
    const end = performance.now() + HOLD_MS;
    const left = () => Math.max(0, end - performance.now());
    for (let tries = 0; tries < 8 && left(); tries++) {
      selectPart(input, from, to, all);
      const wanted = held();
      if (!(await nextFrame(left())) || !(await nextFrame(left()))) return false;
      await wait(30);
      if (held() === wanted) return true;
    }
    return false;
  }

  /**
   * Lexical (Gemini) undoes or garbles execCommand text of several lines, so it is sent the
   * event a browser sends for a replacement. A paste would do too, but sites turn a long paste
   * into a file. It learns of a new selection a moment late.
   */
  const isLexical = (input) => !!input.closest('[data-lexical-editor="true"]');
  async function insertInLexical(input, text) {
    await wait(30);
    const dataTransfer = new DataTransfer();
    dataTransfer.setData('text/plain', text);
    input.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true, cancelable: true,
      ...(text ? { inputType: 'insertReplacementText', dataTransfer } : { inputType: 'deleteContentBackward' })
    }));
  }

  /**
   * Replaces part of the message with `text`. Returns 'done', 'refused' when the box is
   * unchanged, or 'changed' when the editor made something else of it.
   */
  async function replacePart(input, from, to, text) {
    const before = plainText(input);
    const all = flat(before);
    const wanted = all.slice(0, from) + flat(text) + (to === null ? '' : all.slice(to));
    input.focus();
    if (isField(input)) {
      const end = to === null ? before.length : to === 0 ? 0 : indexAfter(before, to);
      input.setRangeText(text, from ? indexAfter(before, from) : 0, end, 'end');
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // When this takes out the last words, the empty lines below them go too
      const empties = !!to && !wanted && onlyLines(input);
      if (!(await selectAndHold(input, from, to, empties))) return 'refused'; // it would write in the wrong place
      if (plainText(input) !== before) return 'refused'; // the user typed meanwhile, and that would be lost
      if (isLexical(input)) {
        await insertInLexical(input, text);
      } else if (text) document.execCommand('insertText', false, text);
      else document.execCommand('delete');
    }
    // Some editors draw the change, or undo it, a moment later
    await wait(50);
    for (let waited = 0; flat(plainText(input)) !== wanted && waited < 500; waited += 25) await wait(25);
    const now = flat(plainText(input));
    if (now !== wanted) return now === all ? 'refused' : 'changed';
    if (isField(input)) input.setSelectionRange(input.value.length, input.value.length);
    else {
      window.getSelection().selectAllChildren(input);
      window.getSelection().collapseToEnd();
    }
    return 'done';
  }

  // ── Capsule and panel ────────────────────────────────────────

  const icon = (d, size = 17, stroke = 1.75) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const STACK = 'm12 3 9 5-9 5-9-5zM3.5 12.5 12 17l8.5-4.5M3.5 16.8 12 21l8.5-4.2';
  const TICK = 'm5 12.5 4.5 4.5L19 7.5';
  const ICONS = { add: icon('M12 5v14M5 12h14', 16, 2), update: icon('M12 5v14M5 12h14', 16, 2), added: icon(TICK, 16, 2.4) };

  const PANEL = `<div class="promptpro-picker__views">
    <div class="promptpro-picker__view promptpro-picker__home">
      <div class="promptpro-glass__bar">
        <button type="button" class="promptpro-picker__title" data-key="projects"><span></span>${icon('m7 9 5-5 5 5M7 15l5 5 5-5', 14, 2.4)}</button>
        <button type="button" class="promptpro-glass__round" data-key="library" aria-label="Open your Library" title="Open your Library">${icon('M8 16 17 7M9 7h8v8')}</button>
      </div>
      <div class="promptpro-picker__list">
        <div class="promptpro-glass__group" data-part="notes" role="group"></div>
      </div>
      <div class="promptpro-picker__empty" data-part="empty">${icon(STACK, 34, 1.4)}<b></b><span></span></div>
      <div class="promptpro-glass__problem" data-part="problem" role="alert"></div>
      <div class="promptpro-glass__note" data-part="note" role="status"></div>
      <button type="button" class="promptpro-glass__main" data-key="attach"></button>
      <button type="button" class="promptpro-glass__main promptpro-glass__main--quiet" data-key="remove">Remove from message</button>
      <button type="button" class="promptpro-glass__main" data-key="start"></button>
    </div>
    <div class="promptpro-picker__view promptpro-picker__projects" inert>
      <div class="promptpro-glass__bar">
        <button type="button" class="promptpro-glass__round" data-key="back" aria-label="Back">${icon('m14 6-6 6 6 6', 18)}</button>
        <h2 class="promptpro-glass__heading">Projects</h2>
      </div>
      <div class="promptpro-picker__list"><div class="promptpro-glass__group" data-part="places"></div></div>
      <div class="promptpro-glass__note" data-part="none">Make projects in your Library, for each client or topic.</div>
    </div>
  </div>`;

  function make(tag, className, html = '') {
    const el = document.createElement(tag);
    el.className = className;
    el.innerHTML = html;
    if (tag === 'button') el.type = 'button';
    return el;
  }

  /** Writes only what changed: the button is on the site's page, where every change is noticed. */
  function write(el, attributes) {
    for (const [name, value] of Object.entries(attributes)) {
      if (name === 'text') { if (el.textContent !== value) el.textContent = value; }
      else if (name === 'hidden') { if (el.hidden !== value) el.hidden = value; }
      else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    }
  }

  /** A row with a title, a line below it, and a switch or a tick at its end. */
  function makeRow(key, end) {
    const row = make('button', 'promptpro-glass__row', `<span class="promptpro-glass__text"><b></b><small></small></span>${end}`);
    row.dataset.key = key;
    return row;
  }

  /**
   * Shows `items` as rows, and keeps the rows that are there: a new element would lose a press,
   * the focus and the motion of its switch.
   */
  function fill(parent, items, { key, create, draw }) {
    const old = new Map([...parent.children].map((row) => [row.dataset.key, row]));
    const rows = items.map((item) => {
      const row = old.get(key(item)) || create(key(item));
      draw(row, item);
      return row;
    });
    if (rows.length !== parent.children.length || rows.some((row, i) => row !== parent.children[i])) parent.replaceChildren(...rows);
    parent.hidden = !rows.length;
  }

  /**
   * A button of ours may move the focus to the message box. Enter that is still held down would
   * then send the message, so its repeats go nowhere until the key is let go.
   */
  function stopHeldEnter(roots) {
    let ours = false;
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (!e.repeat) {
        const path = e.composedPath();
        ours = path[0].tagName === 'BUTTON' && roots.some((root) => path.includes(root));
      } else if (ours) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  /** "1 note and 2 rules" */
  const amount = (blocks) => RULES.tally(blocks).words || '0 notes';

  /**
   * getInput() returns the message box and getText(input) its text; getBox() is the place of the
   * whole box around it. whileBlocked(write) keeps the site from sending while write() runs;
   * onOpen and onChange tell the caller.
   */
  function create({ siteId, getInput, getText, getBox, whileBlocked, panelRoot, openLibrary, toast, isDark = () => true, onOpen = () => {}, onChange = () => {} }) {
    let state = null; // what the panel shows: { projects, currentProjectId, blocks, signedIn, refreshFailed }
    let saved = null; // the worker's last answer
    let attached = null; // { text, projectName, blocks, key }
    let problem = '';
    let busy = false;
    let open = false;

    // One capsule on the site's page: the left part opens the panel, the right part adds the notes
    const element = make('div', 'promptpro-picker-cap');
    const button = make('button', 'promptpro-picker-btn', `${icon(STACK, 16)}<span></span>`);
    button.setAttribute('aria-haspopup', 'dialog');
    const nameEl = button.lastChild;
    const quick = make('button', 'promptpro-picker-add');
    element.append(button, make('i', ''), quick);

    const panel = make('div', 'promptpro-glass promptpro-picker', PANEL);
    panel.id = 'promptpro-picker';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Context');
    panel.tabIndex = -1;
    panel.inert = true;
    const views = panel.firstElementChild;
    const [home, projectsPage] = views.children;
    const els = Object.fromEntries([...panel.querySelectorAll('[data-key], [data-part]')].map((el) => [el.dataset.key || el.dataset.part, el]));

    const project = () => state?.projects.find((p) => p.id === state.currentProjectId) || null;
    /** What the chosen place is called. "Context" until there is something to choose. */
    const placeName = () => project()?.name || (state?.signedIn && (state.projects.length || state.blocks.length) ? 'General' : 'Context');

    /** The blocks in use, and the project's name when at least one of them is from it. */
    function inUse() {
      const blocks = RULES.blocksInUse(state?.blocks, project()?.id).filter((b) => b.content?.trim());
      return { blocks, projectName: blocks.some((b) => b.projectId) ? project().name : null };
    }
    const keyOf = ({ projectName, blocks }) => JSON.stringify([projectName, blocks.map((b) => [b.title, b.content])]);

    /** The context that was attached, if it is still at the start of the message as it was. */
    function attachment(text = getText(getInput())) {
      return attached && RULES.splitAttached(text, attached.text).present ? { ...attached } : null;
    }

    function ask(type, payload) {
      return new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage({ type, payload }, (answer) => resolve(chrome.runtime.lastError ? null : answer));
        } catch { resolve(null); } // the extension was updated under this page
      });
    }

    let asked = 0;
    /** Asks the worker. A change the user made (`change`) counts at once: the answer can take a second. False when a later question replaced this one. */
    async function load(type = 'GET_CONTEXT', payload = {}, change = null) {
      const mine = ++asked;
      if (change) {
        state = { ...state, ...change };
        render();
        onChange();
      }
      const answer = await ask(type, payload);
      if (answer) problem = answer.ok ? '' : answer.message || '';
      else problem = change || !state ? "Couldn't reach PromptPro. Reload this page and try again." : '';
      // A later question gets the newer answer
      if (mine !== asked && answer?.ok) return false;
      if (answer?.ok && answer.state) state = saved = answer.state;
      else if (change && mine === asked) state = saved; // it was not saved
      render();
      onChange();
      return mine === asked;
    }

    /** Asks until the answer is the newest: the panel may have changed something just now. */
    async function refresh() {
      while (!(await load()));
    }

    // ── Add, Update and Remove ──

    /** Writes over the attached text (or in front of the message) and remembers the result. False when the editor refused. */
    async function put(text, next) {
      const input = getInput();
      if (busy || !input) return;
      busy = true;
      const old = attachment();
      const count = old ? flat(old.text).length : 0;
      const result = await whileBlocked(() => replacePart(input, 0, count, text)).catch(() => 'refused');
      busy = false;
      if (result === 'refused') {
        return false;
      }
      attached = next;
      watch();
      if (next) {
        // Sizes only: never a name, a title or any text
        ask('TRACK_EVENT', { eventName: 'context_attached', properties: { site: siteId, blocks: next.blocks.length, characters: sizeOf(next.blocks) } });
      }
      close();
      renderButton();
      input.focus();
      return true;
    }

    const sizeOf = (blocks) => blocks.reduce((n, b) => n + b.content.length, 0);

    function attach() {
      const { projectName, blocks } = toAttach();
      if (!blocks.length) return;
      const text = RULES.formatAttachment(projectName, blocks);
      return put(text, { text, projectName, blocks, key: keyOf(inUse()) });
    }

    async function press(change) {
      if ((await change()) !== false) return;
      toast(change === attach ? "Couldn't add it. Copy it from the PromptPro side panel instead." : "Couldn't remove it. Delete it from the message by hand.", 'error');
    }
    const remove = () => put('', null);

    /**
     * The user's own words in a message, or null when attached context can't be told apart from
     * them: the user edited it, or it was attached before the page was loaded again.
     */
    function ownText(text) {
      const old = attachment(text);
      if (old) return RULES.splitAttached(text, old.text).userText;
      const saved = (state?.blocks || []).map(RULES.asGiven);
      return (attached && RULES.hasPartOf(attached.text, text)) || RULES.blocksNotInText(saved, text).length < saved.length ? null : text;
    }

    /** What Add would add: everything in use that the user's own text does not contain. */
    function toAttach() {
      const text = getText(getInput());
      const old = attachment(text);
      const use = inUse();
      const blocks = RULES.blocksNotInText(use.blocks, old ? RULES.splitAttached(text, old.text).userText : text);
      return { blocks, projectName: blocks.some((b) => b.projectId) ? use.projectName : null };
    }

    /** Swaps the user's text below the attached context, or writes the first text there. False when the message is not as it was. */
    async function replaceUserText(text) {
      const held = attachment();
      const input = getInput();
      if (!held || !input) return false;
      const from = flat(held.text).length;
      // With nothing below the notes, writing starts at the end of their last line. A plain field keeps the empty line after it.
      const first = text && !isField(input) && flat(plainText(input)).length === from;
      return (await whileBlocked(() => replacePart(input, from, null, first ? `\n\n${text}` : text))) !== 'refused';
    }

    let watching = 0;
    /** Sites empty the message box without an event when it is sent, and then ✓ is no longer true. */
    function watch() {
      clearInterval(watching);
      if (!attached) return;
      let seen = null;
      watching = setInterval(() => {
        const input = getInput();
        const text = document.hidden || !input ? seen : input.value ?? input.textContent; // not its length: March and April are as long
        if (text === seen) return;
        seen = text;
        renderButton();
      }, 400);
    }

    // ── Drawing ──

    /** 'added' when the message holds just what is on, 'update' when it holds something older. */
    function status() {
      const old = attachment();
      return !old ? 'add' : old.key === keyOf(inUse()) ? 'added' : 'update';
    }

    function renderButton() {
      const { blocks } = inUse();
      const name = placeName();
      const input = getInput();
      let box = element.parentElement;
      while (box && input && !box.contains(input)) box = box.parentElement;
      const narrow = !!box && !!input && box.getBoundingClientRect().width < NARROW_BOX;
      write(nameEl, { text: narrow ? '' : name });
      write(button, { title: `PromptPro: ${name}`, 'aria-label': `${name}: PromptPro context, ${amount(blocks)} on`, 'aria-expanded': String(open) });
      const now = status();
      const label = now === 'added' ? 'Remove context from message' : now === 'update' ? 'Update context in message' : blocks.length ? `Add ${amount(blocks)} to message` : 'Choose notes to add';
      if (quick.dataset.status !== now) {
        quick.dataset.status = now;
        quick.innerHTML = ICONS[now];
      }
      write(quick, { title: label, 'aria-label': label });
    }

    const drawNote = (row, block) => {
      const [title, line] = row.firstElementChild.children;
      const text = RULES.asGiven({ ...block, source: null }).content?.replace(/\s+/g, ' ').trim().slice(0, 120) || (block.kind === 'rules' ? 'All rules are off' : '');
      write(title, { text: block.title });
      write(line, { text });
      write(row, { 'aria-label': block.title, 'aria-description': text, 'aria-checked': String(!!block.active) });
    };

    function createNote(id) {
      const row = makeRow(id, '<span class="promptpro-glass__switch"></span>');
      row.setAttribute('role', 'switch');
      row.addEventListener('click', () => {
        const active = !state.blocks.find((b) => b.id === id)?.active;
        load('CONTEXT_SET_ACTIVE', { id, active }, { blocks: state.blocks.map((b) => (b.id === id ? { ...b, active } : b)) });
      });
      return row;
    }

    function createProject(key) {
      const row = makeRow(key, `<span class="promptpro-picker__tick">${icon(TICK, 17, 2.4)}</span>`);
      const id = key.slice('project:'.length) || null;
      row.addEventListener('click', () => {
        if (id !== (project()?.id || null)) load('CONTEXT_SET_PROJECT', { id, site: siteId }, { currentProjectId: id });
        turnTo(home);
      });
      return row;
    }

    function drawProject(row, { id, name }) {
      const [title, line] = row.firstElementChild.children;
      write(title, { text: name });
      write(line, { text: amount(RULES.visibleBlocks(state.blocks, id)) });
      write(row, { 'aria-current': String(id === (project()?.id || null)) });
    }

    /** What the message holds now, and what the button would do with it. */
    function drawFooter(any) {
      const text = getText(getInput());
      const old = attachment(text);
      const use = inUse();
      const next = toAttach();
      const name = project()?.name;
      const same = !!old && old.key === keyOf(use);
      const lines = [];
      if (state && !state.signedIn && any) lines.push('Sign in to use your projects here.');
      if (state?.refreshFailed) lines.push("Couldn't refresh. These notes may be out of date.");
      if (old?.projectName && old.projectName !== name) {
        lines.push(`This message has context from ${old.projectName}${name ? `, not ${name}` : ''}.`);
      } else if (!old && attached && RULES.hasPartOf(attached.text, text) && !(use.blocks.length && !next.blocks.length)) {
        lines.push(`This message still has edited context${attached.projectName ? ` from ${attached.projectName}` : ''}. Delete it by hand if you don't need it.`);
      }
      if (sizeOf(use.blocks) > UPGRADE_LIMIT) lines.push('These notes are long. Upgrade can use only the first 12,000 characters.');
      write(els.note, { text: lines.join('\n'), hidden: !lines.length });

      const ready = !same && !!next.blocks.length;
      write(els.attach, {
        hidden: !any || (!!old && !ready),
        'aria-disabled': String(!ready),
        text: ready ? (old ? 'Update message' : `Add ${amount(next.blocks)}`) : use.blocks.length ? 'Already in your message' : 'Turn on a note to add it'
      });
      write(els.remove, { hidden: !old });
    }

    function render() {
      renderButton();
      if (!open) return;
      const root = panel.getRootNode();
      const focused = panel.contains(root.activeElement) && root.activeElement;
      const blocks = state?.blocks || [];
      const shown = RULES.visibleBlocks(blocks, project()?.id);
      const any = shown.length > 0;

      write(els.projects.firstElementChild, { text: placeName() });
      write(els.projects, { 'aria-label': `${placeName()}, change project` });
      els.projects.disabled = !state?.signedIn;
      fill(els.notes, shown, { key: (b) => b.id, create: createNote, draw: drawNote });
      write(els.notes, { 'aria-label': placeName() });
      write(els.notes.parentElement, { hidden: !any });

      const [, heading, line] = els.empty.children;
      write(els.empty, { hidden: !state || any });
      write(heading, { text: !state?.signedIn ? 'Your notes, in every chat' : blocks.length ? `No notes in ${placeName()} yet` : 'Nothing saved yet' });
      write(line, { text: !state?.signedIn ? 'Sign in to use your projects here.' : blocks.length ? 'Your other notes are in your other projects. Choose one above.' : 'Highlight text in any chat to save it, or write a note in your Library.' });
      write(els.start, { hidden: !state || (any && state.signedIn), text: state?.signedIn ? 'Write a note' : 'Sign in' });
      els.start.classList.toggle('promptpro-glass__main--quiet', any);
      write(els.problem, { hidden: !problem, text: problem });
      drawFooter(any);

      fill(els.places, [...(state?.projects || []), { id: null, name: 'General' }], { key: ({ id }) => `project:${id || ''}`, create: createProject, draw: drawProject });
      write(els.none, { hidden: !!state?.projects.length });

      // What had the focus may be moved, hidden or gone. Lost focus would send keys to the page.
      const usable = focused && focused.isConnected && !focused.disabled && focused.getClientRects().length;
      if (focused && (root.activeElement !== focused || !usable)) (usable ? focused : panel).focus({ preventScroll: true });
      place();
    }

    /** Goes to the notes or to the list of projects, inside the same panel. */
    function turnTo(view) {
      home.inert = view !== home;
      projectsPage.inert = view === home;
      place();
      (view === home ? els.projects : els.back).focus({ preventScroll: true });
    }

    /** Above the whole message box when there is room, else above or below the button. */
    function place() {
      if (!open || !element.isConnected) return;
      const at = button.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = (home.inert ? projectsPage : home).offsetHeight;
      const tallest = Math.max(home.offsetHeight, projectsPage.offsetHeight); // so that turning a page never moves the panel
      const box = Math.min(getBox()?.top ?? at.top, at.top);
      const edge = [box, at.top].find((top) => top - EDGE * 2 >= tallest);
      const below = edge === undefined && window.innerHeight - at.bottom > at.top;
      const left = Math.max(EDGE, Math.min(at.left - 8, window.innerWidth - width - EDGE));
      const room = window.innerHeight - height - 8;
      const from = below ? at.bottom + EDGE : window.innerHeight - (edge ?? at.top) + EDGE;
      views.style.height = `${height}px`;
      panel.style.left = `${left}px`;
      panel.style.top = below ? `${Math.max(8, Math.min(from, room))}px` : 'auto';
      panel.style.bottom = below ? 'auto' : `${Math.max(8, Math.min(from, room))}px`;
      panel.style.transformOrigin = `${at.left + 20 - left}px ${below ? '0' : '100%'}`;
    }

    function show(byKeyboard) {
      if (!open) {
        onOpen();
        if (!panel.isConnected) panelRoot().append(panel);
        open = true;
        panel.classList.toggle('promptpro-glass--light', !isDark(getInput()));
        home.inert = false;
        projectsPage.inert = true;
        render();
        panel.offsetWidth; // the panel grows from the button's place, not from where it was last
        panel.inert = false;
        panel.classList.add('promptpro-glass--open');
      }
      (byKeyboard ? panel.querySelector('.promptpro-picker__home button:not([hidden], :disabled)') : panel).focus({ preventScroll: true });
      load('GET_CONTEXT', { refresh: 'stale' });
    }

    function close() {
      if (!open) return;
      open = false;
      panel.inert = true;
      panel.classList.remove('promptpro-glass--open');
      renderButton();
    }

    button.addEventListener('click', (e) => {
      if (open) close(); else show(e.detail === 0); // a key press clicks without a mouse
    });
    quick.addEventListener('click', (e) => {
      const shown = quick.dataset.status;
      renderButton();
      if (busy || e.detail > 1 || quick.dataset.status !== shown) return; // the message changed: the user sees that first
      if (shown === 'added') press(remove);
      else if (!toAttach().blocks.length) show(e.detail === 0);
      else { onOpen(); press(attach); }
    });
    element.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
    els.projects.addEventListener('click', () => turnTo(projectsPage));
    els.back.addEventListener('click', () => turnTo(home));
    els.library.addEventListener('click', openLibrary);
    els.start.addEventListener('click', openLibrary); // it asks for the sign-in when there is none
    els.attach.addEventListener('click', () => { if (els.attach.getAttribute('aria-disabled') !== 'true') press(attach); });
    els.remove.addEventListener('click', () => press(remove));

    stopHeldEnter([element, panel]);
    // Keep the site's own shortcuts and "click outside" rules away from the panel
    for (const type of ['keydown', 'keyup', 'keypress', 'input', 'pointerdown', 'mousedown', 'mouseup', 'click']) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (home.inert) { turnTo(home); return; }
      close();
      button.focus();
    });
    document.addEventListener('pointerdown', (e) => {
      const path = e.composedPath();
      if (open && !path.includes(panel) && !path.includes(element)) close();
    }, true);
    window.addEventListener('resize', () => { renderButton(); place(); });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && ['promptDb', 'projects', 'currentProjectId', 'contextMeta', 'authSession', 'authExpired'].some((k) => k in changes)) load();
    });

    load();
    return {
      element, close, update: renderButton, attachment, ownText, replaceUserText, inUse, state: () => state, status, refresh,
      // For the side panel. Both resolve to whether the message is now as asked.
      attach: async () => {
        await refresh();
        if (status() === 'added') return true;
        onOpen();
        return (await attach()) === true;
      },
      detach: async () => !!attachment() && (await remove()) === true
    };
  }

  globalThis.PromptProPicker = { create, replacePart, isLexical, insertInLexical, icon, stopHeldEnter };
})();
