/**
 * The project button and panel beside the message box: choose a project, tick blocks, and put
 * them above the user's text. The service worker keeps the projects and blocks; this file asks
 * it for them and sends it changes. What was attached is remembered here, for this tab only.
 */
(() => {
  const RULES = globalThis.PromptProContext;
  const UPGRADE_LIMIT = 12000; // CONTEXT_MAX_TOTAL_CHARS in the service worker
  const NARROW_BOX = 480;
  const GHOST = '#promptpro-ghost-text, #promptpro-ghost-overlay'; // autocomplete's grey text

  const flat = (text) => String(text || '').replace(/\s+/g, '');
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  /** The next time the page is drawn. A hidden tab is never drawn, so do not wait forever. */
  const nextFrame = () => Promise.race([new Promise((r) => { requestAnimationFrame(r); }), wait(1000)]);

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

  /** Selects from the start, or from non-space character `from`, to character `to`, or to the end. */
  function selectPart(input, from, to) {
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
    }
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  /**
   * selectPart(), and waits until the editor has taken the selection over. Claude's editor
   * writes at its own cursor, and puts its old one back when the page is next drawn after it
   * gets the focus: then select again. On a busy page that can take long, so wait for the page
   * to be drawn, not for a fixed time. False when the editor never takes it.
   */
  async function selectAndHold(input, from, to) {
    const held = () => {
      const selection = window.getSelection();
      if (!selection.rangeCount || !input.contains(selection.anchorNode)) return '';
      const range = selection.getRangeAt(0);
      const before = document.createRange();
      before.selectNodeContents(input);
      before.setEnd(range.startContainer, range.startOffset);
      return `${flat(before).length}:${flat(range).length}`;
    };
    for (let tries = 0; tries < 8; tries++) {
      selectPart(input, from, to);
      const wanted = held();
      await nextFrame();
      await nextFrame();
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
      if (!(await selectAndHold(input, from, to))) return 'refused'; // it would write in the wrong place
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

  // ── Button and panel ────────────────────────────────────────

  const ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  }

  /**
   * getInput() returns the message box and getText(input) its text; whileBlocked(write) keeps
   * the site from sending while write() runs; onOpen and onChange tell the caller.
   */
  function create({ siteId, getInput, getText, whileBlocked, panelRoot, openLibrary, toast, isDark = () => true, onOpen = () => {}, onChange = () => {} }) {
    let state = null; // what the panel shows: { projects, currentProjectId, blocks, signedIn, refreshFailed }
    let saved = null; // the worker's last answer
    let drawn = ''; // the state and problem the open panel was last drawn from
    let attached = null; // { text, projectName, blocks, key }
    let problem = '';
    let busy = false;
    let open = false;

    const button = make('button', 'promptpro-picker-btn');
    button.setAttribute('aria-haspopup', 'dialog');
    button.innerHTML = `${ICON}<span class="promptpro-picker-btn__name"></span><span class="promptpro-picker-btn__count"></span>`;
    const [, nameEl, countEl] = button.children;
    const panel = make('div', 'promptpro-picker');
    panel.id = 'promptpro-picker';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Projects and context');
    panel.tabIndex = -1;
    panel.hidden = true;

    const project = () => state?.projects.find((p) => p.id === state.currentProjectId) || null;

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
    /** Asks the worker. A change the user made (`change`) counts at once: the answer can take a second. */
    async function load(type = 'GET_CONTEXT', payload = {}, change = null) {
      const mine = ++asked;
      if (change) {
        state = { ...state, ...change };
        render();
        onChange();
      }
      const answer = await ask(type, payload);
      problem = answer && !answer.ok ? answer.message || '' : '';
      // A later question gets the newer answer
      if (mine !== asked && answer?.ok) return;
      if (answer?.ok && answer.state) state = saved = answer.state;
      else if (change && mine === asked) state = saved; // it was not saved
      // Drawing the panel again while a button in it is pressed would lose the press
      if (JSON.stringify([state, problem]) === drawn) renderButton();
      else render();
      onChange();
    }

    // ── Attach, Replace and Remove ──

    /** Writes over the attached text (or in front of the message) and remembers the result. */
    async function write(text, next) {
      const input = getInput();
      if (busy || !input) return;
      busy = true;
      const old = attachment();
      const count = old ? flat(old.text).length : 0;
      const result = await whileBlocked(() => replacePart(input, 0, count, text)).catch(() => 'refused');
      busy = false;
      if (result === 'refused') {
        toast(text ? "Couldn't attach. Copy it from the PromptPro popup instead." : "Couldn't remove it. Delete it from the message by hand.", 'error');
        return;
      }
      attached = next;
      if (next) {
        // Sizes only: never a name, a title or any text
        ask('TRACK_EVENT', { eventName: 'context_attached', properties: { site: siteId, blocks: next.blocks.length, characters: sizeOf(next.blocks) } });
      }
      close();
      input.focus();
    }

    const sizeOf = (blocks) => blocks.reduce((n, b) => n + b.content.length, 0);

    function attach() {
      const { projectName, blocks } = toAttach();
      if (!blocks.length) return;
      const text = RULES.formatAttachment(projectName, blocks);
      write(text, { text, projectName, blocks, key: keyOf(inUse()) });
    }

    /**
     * The user's own words in a message, or null when attached context can't be told apart from
     * them: the user edited it, or it was attached before the page was loaded again.
     */
    function ownText(text) {
      const old = attachment(text);
      if (old) return RULES.splitAttached(text, old.text).userText;
      const saved = state?.blocks || [];
      return (attached && RULES.hasPartOf(attached.text, text)) || RULES.blocksNotInText(saved, text).length < saved.length ? null : text;
    }

    /** What Attach would add: everything in use that the user's own text does not contain. */
    function toAttach() {
      const text = getText(getInput());
      const old = attachment(text);
      const use = inUse();
      const blocks = RULES.blocksNotInText(use.blocks, old ? RULES.splitAttached(text, old.text).userText : text);
      return { blocks, projectName: blocks.some((b) => b.projectId) ? use.projectName : null };
    }

    /** Swaps the user's text below the attached context. False when the message is not as it was. */
    async function replaceUserText(text) {
      const held = attachment();
      const input = getInput();
      if (!held || !input) return false;
      return (await whileBlocked(() => replacePart(input, flat(held.text).length, null, text))) !== 'refused';
    }

    // ── Drawing ──

    function renderButton() {
      const count = inUse().blocks.length;
      const name = project()?.name || 'Context';
      const input = getInput();
      let box = button.parentElement;
      while (box && input && !box.contains(input)) box = box.parentElement;
      const narrow = !!box && !!input && box.getBoundingClientRect().width < NARROW_BOX;
      nameEl.textContent = narrow ? '' : name;
      countEl.textContent = count ? `${narrow ? '' : '· '}${count}` : '';
      button.title = `PromptPro: ${name}`;
      button.setAttribute('aria-label', `PromptPro context: ${name}, ${count} ${count === 1 ? 'block' : 'blocks'} in use`);
      button.setAttribute('aria-expanded', String(open));
    }

    const link = (key, text, onClick = openLibrary) => {
      const el = make('button', 'promptpro-picker__link', text);
      el.dataset.key = key;
      el.addEventListener('click', onClick);
      return el;
    };

    function projectSelect() {
      const row = make('label', 'promptpro-picker__project');
      const select = make('select');
      select.dataset.key = 'project';
      for (const { id, name } of [{ id: '', name: 'No project' }, ...state.projects]) {
        const option = make('option', '', name);
        option.value = id;
        select.append(option);
      }
      select.value = project()?.id || '';
      select.addEventListener('change', () => load('CONTEXT_SET_PROJECT', { id: select.value || null, site: siteId }, { currentProjectId: select.value || null }));
      row.append(make('span', '', 'Project'), select);
      return row;
    }

    function group(title, note, blocks) {
      const el = make('div', 'promptpro-picker__group');
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', title);
      el.append(make('div', 'promptpro-picker__heading', title));
      if (note) el.append(make('div', 'promptpro-picker__note', note));
      for (const block of blocks) {
        const row = make('label', 'promptpro-picker__block');
        const tick = make('input');
        tick.type = 'checkbox';
        tick.checked = !!block.active;
        tick.dataset.key = block.id;
        tick.addEventListener('change', () => load('CONTEXT_SET_ACTIVE', { id: block.id, active: tick.checked }, {
          blocks: state.blocks.map((b) => (b.id === block.id ? { ...b, active: tick.checked } : b))
        }));
        row.append(tick, make('span', '', block.title));
        el.append(row);
      }
      return el;
    }

    function empty(text) {
      const el = make('div', 'promptpro-picker__empty', `${text} `);
      el.append(link('create', 'Add context ↗'));
      return el;
    }

    /** What the message holds now, and what Attach would do with it. */
    function footer() {
      const text = getText(getInput());
      const old = attachment(text);
      const use = inUse();
      const next = toAttach();
      const name = project()?.name;
      const el = make('div', 'promptpro-picker__footer');
      const note = (words) => el.append(make('div', 'promptpro-picker__note', words));

      const leftOver = !old && attached && RULES.hasPartOf(attached.text, text);
      if (old?.projectName && old.projectName !== name) {
        note(`This message has context from ${old.projectName}${name ? `, not ${name}` : ''}.`);
      } else if (!old && use.blocks.length && !next.blocks.length) {
        note('This context is already in your message.');
      } else if (leftOver) {
        note(`This message still has edited context${attached.projectName ? ` from ${attached.projectName}` : ''}. Delete it by hand if you don't need it.`);
      }

      const row = make('div', 'promptpro-picker__row');
      const characters = sizeOf(next.blocks);
      row.append(make('span', 'promptpro-picker__characters', `${characters.toLocaleString('en-US')} characters`));
      if (old) row.append(link('remove', 'Remove', () => write('', null)));
      const same = !!old && old.key === keyOf(use);
      const submit = make('button', 'promptpro-picker__attach', same ? 'Attached' : old ? 'Replace' : 'Attach');
      submit.dataset.key = 'attach';
      submit.disabled = same || !next.blocks.length;
      submit.addEventListener('click', attach);
      row.append(submit);
      el.append(row);
      if (use.blocks.reduce((n, b) => n + b.content.length, 0) > UPGRADE_LIMIT) note('Upgrade can use only the first 12,000.');
      note('Once per chat is enough.');
      return el;
    }

    function render() {
      renderButton();
      if (!open) return;
      drawn = JSON.stringify([state, problem]);
      const focused = panel.getRootNode().activeElement?.dataset?.key;
      const scrolled = panel.querySelector('.promptpro-picker__list')?.scrollTop || 0;
      const current = project();
      const blocks = state?.blocks || [];
      const list = make('div', 'promptpro-picker__list');
      const own = current ? blocks.filter((b) => b.projectId === current.id) : [];
      const shared = blocks.filter((b) => !b.projectId);
      if (current) list.append(own.length ? group(current.name, '', own) : empty(`No context in ${current.name} yet.`));
      if (shared.length) list.append(group('All projects', 'Playbooks and notes for any client', shared));
      if (!current && !blocks.length) list.append(empty('Save your brand voice, rules or decisions once, then add them to any chat.'));

      const signIn = make('div', 'promptpro-picker__note', 'Sign in to use projects. ');
      signIn.append(link('sign-in', 'Sign in ↗'));
      const bottom = make('div', 'promptpro-picker__row');
      bottom.append(link('manage', 'Manage projects ↗'));
      if (state?.refreshFailed) bottom.append(make('span', 'promptpro-picker__note', "Couldn't refresh"));

      panel.replaceChildren(...[
        state?.signedIn ? projectSelect() : signIn,
        list,
        problem ? make('div', 'promptpro-picker__problem', problem) : null,
        footer(),
        bottom,
      ].filter(Boolean));
      list.scrollTop = scrolled;
      if (focused) [...panel.querySelectorAll('[data-key]')].find((el) => el.dataset.key === focused)?.focus();
      place();
    }

    function place() {
      if (!open || !button.isConnected) return;
      const at = button.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 16);
      const above = at.top - 16;
      const below = window.innerHeight - at.bottom - 16;
      const up = above >= 320 || above >= below;
      panel.style.width = `${width}px`;
      panel.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - width - 8))}px`;
      panel.style.top = up ? 'auto' : `${at.bottom + 8}px`;
      panel.style.bottom = up ? `${window.innerHeight - at.top + 8}px` : 'auto';
      panel.style.maxHeight = `${Math.max(160, Math.min(460, up ? above : below))}px`;
    }

    function show(byKeyboard) {
      onOpen();
      if (!panel.isConnected) panelRoot().append(panel);
      open = true;
      panel.classList.toggle('promptpro-picker--light', !isDark(getInput()));
      panel.hidden = false;
      render();
      (byKeyboard && panel.querySelector('[data-key]') || panel).focus();
      load('GET_CONTEXT', { refresh: 'stale' });
    }

    function close() {
      if (!open) return;
      open = false;
      panel.hidden = true;
      renderButton();
    }

    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (open) close(); else show(e.detail === 0); // a key press clicks without a mouse
    });
    // Keep the site's own shortcuts and "click outside" rules away from the panel
    for (const type of ['keydown', 'keyup', 'keypress', 'input', 'pointerdown', 'mousedown', 'mouseup', 'click']) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close();
      button.focus();
    });
    document.addEventListener('pointerdown', (e) => {
      const path = e.composedPath();
      if (open && !path.includes(panel) && !path.includes(button)) close();
    }, true);
    window.addEventListener('resize', () => { renderButton(); place(); });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && ['promptDb', 'projects', 'currentProjectId', 'contextMeta', 'authSession', 'authExpired'].some((k) => k in changes)) load();
    });

    load();
    return { button, close, update: renderButton, attachment, ownText, replaceUserText, inUse, state: () => state };
  }

  globalThis.PromptProPicker = { create, replacePart, isLexical, insertInLexical };
})();
