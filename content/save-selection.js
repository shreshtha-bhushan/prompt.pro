/**
 * "Save to project": a button by text selected in a chat, and the form it opens. The selection
 * is read when the user has finished selecting, and no text leaves the page before Save. The
 * service worker keeps the projects, blocks and prompts; this file asks it and sends it saves.
 */
(() => {
  const RULES = globalThis.PromptProSaveRules;
  const MIN_SELECTION = 10;
  const UPGRADE_LIMIT = 4000; // of one block
  const MAX_TEXT = 20000;
  const GAP = 8;
  const BUTTON_HEIGHT = 32;
  /** Text the user is writing, and our own panels. Replies may hold checkboxes, in a list of tasks. */
  const NOT_CHAT = 'textarea, input:not([type="checkbox"]), [contenteditable]:not([contenteditable="false"]), #promptpro-host, .promptpro-container';
  const OTHER_PANELS = '.promptpro-picker:not([hidden]), .promptpro-popover--visible, .promptpro-slash-menu, .promptpro-vars-modal';
  const PLANS = { free: 'Free', plus: 'Plus', max: 'Ultra' };
  const FAILED = "Couldn't save. Check your connection and try again.";
  const UPDATED = 'PromptPro was updated. Copy your text, then reload this page.';
  const GONE = 'That project no longer exists. Choose another.';
  const FIRST_GONE = 'The project you chose first no longer exists. Save again to use this one.';
  const SWITCHED = "You've switched accounts. Select the text again to save it.";
  const ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10.5v5M9.5 13h5"/></svg>';
  const FORM = `
    <div class="promptpro-save__title" id="promptpro-save-title">Save to project</div>
    <div class="promptpro-save__body">
      <label class="promptpro-save__field"><span>Project</span><select data-key="project"></select></label>
      <div class="promptpro-save__note" data-key="signed-out">Sign in to use projects.</div>
      <div class="promptpro-save__field" role="radiogroup" aria-labelledby="promptpro-save-as"><span id="promptpro-save-as">Save as</span>
        <div class="promptpro-save__kinds">
          <label><input type="radio" name="promptpro-save-as" data-key="context">Context</label>
          <label><input type="radio" name="promptpro-save-as" data-key="prompt">Prompt</label>
        </div></div>
      <label class="promptpro-save__field"><span>Title</span><input type="text" maxlength="200" autocomplete="off" data-key="title"></label>
      <textarea aria-label="Text to save" data-key="text"></textarea>
      <label class="promptpro-save__active"><input type="checkbox" data-key="active"><span>Enable as active context</span><span class="promptpro-save__note" data-key="active-note"></span></label>
    </div>
    <div class="promptpro-save__note" data-key="long">Upgrade can use only the first 4,000.</div>
    <div class="promptpro-save__problem" role="alert"><span data-key="problem"></span> <button type="button" class="promptpro-save__link" data-key="upgrade">Upgrade ↗</button></div>
    <div class="promptpro-save__row">
      <span class="promptpro-save__characters" data-key="characters"></span>
      <button type="button" class="promptpro-save__cancel" data-key="cancel">Cancel</button>
      <button type="button" class="promptpro-save__submit" data-key="save">Save</button>
    </div>`;

  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

  /**
   * Once per page. close() hides the button and the form; onOpen tells the caller the form opens.
   * getBox() returns the place of the whole message box, around the text field.
   */
  function start({ siteId, getInput, getBox, panelRoot, toast, isDark, onOpen = () => {} }) {
    let picked = null; // the selection beside the button: { text, url, range, end, byKeyboard }
    let form = null; // the open form: { id, account, source, projectId, active, problem, busy, planAsked, … }
    let state = null; // the worker's last answer to GET_CONTEXT
    let plan = null;
    let promptCount = 0;
    let loading = null;
    let before = null; // what had the focus before our button or form

    const root = document.createElement('div');
    root.className = 'promptpro-save';
    root.innerHTML = `<button type="button" class="promptpro-save__button" aria-haspopup="dialog" data-key="open" hidden>${ICON}Save to project</button>
      <div class="promptpro-save__form" role="dialog" aria-labelledby="promptpro-save-title" tabindex="-1" hidden>${FORM}</div>`;
    const [button, panel] = root.children;
    const els = Object.fromEntries([...panel.querySelectorAll('[data-key]')].map((el) => [el.dataset.key, el]));

    const focusedHere = () => (root.isConnected && root.getRootNode().activeElement) || null;
    const fromUs = (e) => e.composedPath().includes(root);

    // ── The service worker ──

    function ask(type, payload = {}) {
      return new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage({ type, payload }, (answer) => resolve(chrome.runtime.lastError ? null : answer));
        } catch { resolve(null); } // the extension was updated under this page
      });
    }

    let asked = 0;
    let shown = 0;
    /** Gets the projects, the plan and the counts. False when the worker can't be reached. */
    async function load(payload) {
      const mine = ++asked;
      const [context, entitlement, db] = await Promise.all([ask('GET_CONTEXT', payload), ask('GET_ENTITLEMENT_CACHE'), ask('GET_DATABASE')]);
      if (!context?.ok) return false;
      if (mine < shown) return true; // a later question was answered first
      shown = mine;
      state = context.state;
      plan = entitlement;
      promptCount = db?.library?.length || 0;
      if (form) checkForm();
      return true;
    }

    /** The account or the project may have changed while the form was open. */
    function checkForm() {
      if (form.account === undefined) startWith(state);
      if (state.accountId !== form.account) {
        form.switched = true;
        close();
        toast(SWITCHED, 'error');
        return;
      }
      if (form.projectId && !state.projects.some((p) => p.id === form.projectId)) projectGone(form.projectId);
      update();
    }

    /** Never on to "All projects" by itself: the user chooses again, or did while the save was out. */
    function projectGone(id) {
      form.gone = id;
      if (form.projectId === id) form.projectId = undefined;
      else form.problem = FIRST_GONE;
    }

    function startWith({ accountId, signedIn, currentProjectId }) {
      form.account = accountId;
      form.projectId = signedIn ? currentProjectId || null : null;
      form.active = !!form.projectId;
    }

    // ── The selection and its button ──

    /** The selected chat text, or null when it is short, being written, or ours. */
    function selected() {
      const selection = window.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return null;
      const range = selection.getRangeAt(0);
      const text = selection.toString().trim();
      if (range.collapsed || text.length < MIN_SELECTION) return null;
      const around = range.commonAncestorContainer;
      const el = around.nodeType === Node.ELEMENT_NODE ? around : around.parentElement;
      if (!el || el.closest(NOT_CHAT) || [...el.querySelectorAll(NOT_CHAT)].some((n) => range.intersectsNode(n))) return null;
      return { text, range: range.cloneRange(), end: lastCharacter(range, el) };
    }

    /** A range's own end can be at the start of the next paragraph, far from the text. */
    function lastCharacter(range, el) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const last = range.cloneRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!range.intersectsNode(node)) continue;
        const from = node === range.startContainer ? range.startOffset : 0;
        const to = node === range.endContainer ? range.endOffset : node.length;
        const length = node.data.slice(from, to).trimEnd().length;
        if (!length || !node.parentElement.getClientRects().length) continue;
        last.setStart(node, from + length - 1);
        last.setEnd(node, from + length);
      }
      return last;
    }

    function read(byKeyboard = false) {
      if (form) return;
      const found = panelRoot().querySelector(OTHER_PANELS) ? null : selected();
      picked = found && { ...found, byKeyboard, url: RULES.chatUrl(siteId, location.href) };
      if (picked) {
        if (!root.isConnected) panelRoot().append(root);
        root.classList.toggle('promptpro-save--light', !isDark(getInput() || document.body));
        loading = load();
      }
      placeButton();
    }

    /** Below the end of the selection, because ChatGPT puts its own button above the start. */
    function placeButton() {
      button.hidden = !picked; // it has a width only while it shows
      if (!picked) return;
      const end = picked.end.getBoundingClientRect();
      const all = picked.range.getBoundingClientRect();
      const width = button.offsetWidth;
      const left = clamp(end.right, GAP, window.innerWidth - width - GAP);
      const field = getInput()?.getBoundingClientRect();
      const box = field?.height && field.bottom > 0 ? getBox() : null;
      // The text can scroll behind the message box: the button stays above it, or goes with the
      // text. A panel beside the box is not behind it.
      const overBox = box && left < box.right && left + width > box.left;
      const floor = overBox ? Math.min(field.top - GAP * 2, window.innerHeight) : window.innerHeight;
      button.hidden = all.bottom < 0 || all.top > floor || floor < BUTTON_HEIGHT + GAP * 2;
      if (button.hidden) return;
      let top = end.bottom + GAP;
      if (top + BUTTON_HEIGHT + GAP > floor) top = Math.min(end.top - GAP, floor - GAP) - BUTTON_HEIGHT;
      button.style.top = `${Math.max(GAP, top)}px`;
      button.style.left = `${left}px`;
    }

    function hideButton() {
      picked = null;
      button.hidden = true;
    }

    // ── The form ──

    async function open(byKeyboard) {
      if (form || !picked) return;
      const from = picked;
      const at = button.getBoundingClientRect();
      if (!focusedHere()) before = document.activeElement;
      // One id for every try, so that trying again after a lost answer can't add a second block
      const mine = { id: crypto.randomUUID(), from, source: { site: siteId, url: from.url }, left: at.left, top: at.top, problem: '' };
      form = mine;
      await loading;
      if (form !== mine) return;
      onOpen();
      hideButton();
      if (state && form.account === undefined) startWith(state);
      els.context.checked = true;
      els.title.value = RULES.suggestTitle(from.text);
      els.text.value = from.text;
      panel.hidden = false;
      update();
      els.text.scrollTop = 0;
      (!byKeyboard ? panel : els.project.offsetParent ? els.project : els.context).focus();
      load({ refresh: 'stale' });
    }

    const isPrompt = () => els.prompt.checked;
    const text = () => els.text.value.trim();

    /** The plan's message when it has no room for one more, else ''. */
    function limitProblem() {
      const kind = isPrompt() ? 'savedPrompts' : 'contextBlocks';
      // After a lost answer this block may already be there
      const count = isPrompt() ? promptCount : (state?.blocks || []).filter((b) => b.id !== form.id).length;
      // An ended session leaves no plan here to go by. The save waits on this device.
      if (state?.accountId && !state.signedIn) return '';
      if (!state || !RULES.isLimitReached(plan?.limits, kind, count)) return '';
      const name = (plan?.limits && PLANS[plan.tier]) || PLANS.free;
      return `You've used all ${RULES.limitOf(plan?.limits, kind)} ${isPrompt() ? 'saved prompts' : 'context blocks'} on ${name}.`;
    }

    /**
     * The stored plan can be older than an upgrade, or than the limits. The answer arrives through
     * storage. Asked once, and again when the user comes back to the page, maybe from upgrading.
     */
    function checkPlan(limit) {
      if (form.planAsked || !state?.signedIn || (plan?.limits && !limit)) return;
      form.planAsked = true;
      ask('REFRESH_ENTITLEMENT');
    }

    const canSave = () => !!text() && text().length <= MAX_TEXT && !limitProblem() && (isPrompt() || !state || form.projectId !== undefined);

    /** Draws everything but the title and text, which the user may be typing in. */
    function update() {
      if (!form || panel.hidden) return;
      const focused = focusedHere();
      const prompt = isPrompt();
      const size = text().length;
      const updated = !chrome.runtime?.id; // this page is left without an extension
      const limit = updated ? '' : limitProblem();
      checkPlan(limit);
      const tooLong = size > MAX_TEXT ? `${prompt ? 'Prompts' : 'Context'} can be up to 20,000 characters.` : '';
      const chosen = form.projectId;
      const problem = (updated && UPDATED) || limit || tooLong || (state && !prompt && chosen === undefined ? GONE : form.problem);
      const projects = [{ id: '', name: 'All projects' }, ...(state?.projects || []).filter((p) => p.id !== form.gone)];
      if (chosen === undefined) projects.unshift({ id: '?', name: 'Choose a project', disabled: true });
      els.project.replaceChildren(...projects.map(({ id, name, disabled = false }) => Object.assign(document.createElement('option'), { value: id, textContent: name, disabled })));
      els.project.value = chosen === undefined ? '?' : chosen || '';
      els.project.parentElement.hidden = prompt || !state?.signedIn;
      els['signed-out'].hidden = prompt || !state || state.signedIn;

      els.active.checked = !!form.active;
      els.active.parentElement.hidden = prompt;
      els['active-note'].textContent = chosen === null ? 'Included in every project you attach.' : 'Included next time you attach this project.';

      els.long.hidden = prompt || size <= UPGRADE_LIMIT || !!tooLong;
      els.problem.textContent = problem;
      els.problem.parentElement.hidden = !problem;
      els.upgrade.hidden = !limit;
      els.characters.textContent = `${size.toLocaleString('en-US')} ${size === 1 ? 'character' : 'characters'}`;
      els.save.disabled = !canSave();
      els.save.setAttribute('aria-disabled', String(!!form.busy)); // disabled would drop the focus
      els.title.readOnly = els.text.readOnly = !!form.busy;
      placeForm();
      // What had the focus may be disabled or hidden now. Lost focus would send keys to the page.
      if (panel.contains(focused) && (focused.disabled || !focused.getClientRects().length)) {
        const next = limit ? els.upgrade : chosen === undefined ? els.project : panel;
        (next.getClientRects().length ? next : panel).focus();
      }
    }

    function placeForm() {
      const width = Math.min(360, window.innerWidth - GAP * 2);
      panel.style.width = `${width}px`;
      panel.style.maxHeight = `${window.innerHeight - GAP * 2}px`;
      panel.style.left = `${clamp(form.left, GAP, window.innerWidth - width - GAP)}px`;
      panel.style.top = `${Math.max(GAP, Math.min(form.top, window.innerHeight - panel.offsetHeight - GAP))}px`;
    }

    async function save() {
      const mine = form;
      if (!mine || mine.busy || !canSave()) return;
      const seen = !!state; // otherwise the user has not seen where it would go
      Object.assign(mine, { busy: true, problem: '' });
      update();
      const reached = await load(); // the account, the project and the plan as they are now
      if (form !== mine) return;
      if (!reached || !seen || !canSave()) {
        mine.busy = false;
        if (!reached) mine.problem = FAILED;
        update();
        return;
      }

      const prompt = isPrompt();
      const content = text();
      const title = els.title.value.trim() || RULES.suggestTitle(content);
      const { id, projectId, active, source, account } = mine;
      const answer = prompt
        ? await ask('SAVE_LIBRARY_ENTRY', { title, text: content, tags: [], forAccount: account })
        : await ask('CONTEXT_SAVE_BLOCK', { id, title, content, projectId, source, active: !!active, forAccount: account });
      mine.busy = false;
      if (answer?.ok) {
        // Only the size of the text: none of it, nor a title, project or link, goes to analytics
        ask('TRACK_EVENT', { eventName: 'selection_saved', properties: { site: siteId, type: prompt ? 'prompt' : 'context', characters: content.length } });
        const now = answer.state || state;
        const name = projectId ? now.projects.find((p) => p.id === projectId)?.name : 'All projects';
        if (form === mine) { close(); focusPage(); }
        toast(!now.signedIn ? 'Saved on this device' : prompt ? 'Saved to your prompts' : `Saved to ${name || 'your project'}`, 'success');
        return;
      }
      await load(); // closes the form when the account is another one now
      if (mine.switched) return;
      const message = answer?.message || FAILED;
      if (form !== mine) { toast(message, 'error'); return; } // cancelled while it was being sent
      if (answer?.code === 'PROJECT_GONE' && projectId) projectGone(projectId);
      else mine.problem = message;
      update();
    }

    function close() {
      hideButton();
      form = null;
      panel.hidden = true;
    }

    /** Escape and Cancel: back to the selection and its button, as before the form. */
    function cancel() {
      const { range, text: chatText } = form.from;
      close();
      if (range.toString().trim()) {
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      read();
      if (picked?.text === chatText) button.focus();
      else focusPage();
    }

    function focusPage() {
      const el = before?.isConnected && before !== document.body && before !== root.getRootNode().host ? before : getInput();
      before = null;
      el?.focus({ preventScroll: true });
    }

    // ── Events ──

    button.addEventListener('mousedown', (e) => e.preventDefault()); // the selection stays
    button.addEventListener('click', (e) => open(e.detail === 0)); // a key press clicks without a mouse
    button.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { hideButton(); focusPage(); }
      if (e.key === 'Tab') tabFromText();
    });

    /** Our button is at the end of the page, but Tab goes on from the selected text. */
    function tabFromText() {
      const end = picked?.end.endContainer;
      const el = before?.isConnected && before !== document.body ? before : end?.parentElement;
      if (!el) return;
      picked.byKeyboard = false; // once is enough
      const plain = el !== before && !el.hasAttribute('tabindex');
      if (plain) el.tabIndex = -1;
      el.focus({ preventScroll: true });
      if (plain) el.removeAttribute('tabindex');
    }

    els.save.addEventListener('click', save);
    els.cancel.addEventListener('click', cancel);
    els.upgrade.addEventListener('click', () => ask('OPEN_UPGRADE'));
    els.text.addEventListener('input', update);
    for (const el of [els.context, els.prompt]) el.addEventListener('change', () => { form.problem = ''; update(); });
    els.active.addEventListener('change', () => { form.active = els.active.checked; form.touched = true; });
    els.project.addEventListener('change', () => {
      form.projectId = els.project.value || null;
      form.problem = '';
      if (!form.touched) form.active = !!form.projectId;
      update();
    });

    // Some sites move every key press to their message box. The key goes to what has the focus
    // when this event is over, so taking the focus back at once keeps it here; a site may also
    // take it a moment later.
    let typedAt = 0;
    panel.addEventListener('keydown', (e) => {
      typedAt = e.key === 'Tab' ? 0 : Date.now();
      const target = e.composedPath()[0];
      if (focusedHere() !== target) target.focus();
      if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); cancel(); }
    });
    panel.addEventListener('focusout', (e) => {
      if (form && !root.contains(e.relatedTarget) && Date.now() - typedAt < 500) e.composedPath()[0].focus();
    });
    // Keep the site's own shortcuts, paste handling and "click outside" rules away from us
    for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput', 'textInput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'beforecopy', 'beforecut', 'beforepaste', 'copy', 'cut', 'paste', 'pointerdown', 'mousedown', 'mouseup', 'click']) {
      root.addEventListener(type, (e) => e.stopPropagation());
    }

    window.addEventListener('pointerdown', (e) => { if (!fromUs(e)) typedAt = 0; }, true);
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && !fromUs(e)) setTimeout(read, 0); // a click clears the selection after this event
    }, true);
    let selecting = false;
    window.addEventListener('keydown', (e) => {
      if (fromUs(e)) return;
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && picked?.byKeyboard && !button.hidden) {
        e.preventDefault();
        e.stopImmediatePropagation();
        before = document.activeElement;
        button.focus();
        return;
      }
      selecting = e.shiftKey || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a');
    }, true);
    window.addEventListener('keyup', (e) => {
      if (!selecting || fromUs(e)) return;
      selecting = false;
      read(true);
    }, true);
    document.addEventListener('selectionchange', () => {
      if (picked && !form && window.getSelection().toString().trim() !== picked.text) hideButton();
    });
    window.addEventListener('scroll', () => { if (picked && !form) placeButton(); }, { capture: true, passive: true });
    window.addEventListener('resize', () => {
      if (form && !panel.hidden) placeForm();
      else if (picked) placeButton();
    });
    window.addEventListener('focus', () => {
      if (!form) return;
      form.planAsked = false;
      update();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (form || picked) && ['promptDb', 'projects', 'contextMeta', 'authSession', 'authExpired', 'entitlementSnapshot'].some((k) => k in changes)) load();
    });

    return { close };
  }

  globalThis.PromptProSaveSelection = { start };
})();
