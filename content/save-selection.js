/**
 * Saving text selected in a chat. A small bar by the selection saves it in one press as a note
 * of the current project, and then offers Undo; "⋯" opens a form with more choices. The selection
 * is read when the user has finished selecting, and no text leaves the page before a save. The
 * service worker keeps the projects, notes and prompts; this file asks it and sends it saves.
 */
(() => {
  const RULES = globalThis.PromptProSaveRules;
  const MIN_SELECTION = 10;
  const UPGRADE_LIMIT = 4000; // of one block
  const MAX_TEXT = 20000;
  const GAP = 8;
  const EDGE = 12; // between the form and the window
  const BAR_HEIGHT = 44;
  const DONE_MS = 6000; // how long Undo stays
  /** Text the user is writing, and our own panels. Replies may hold checkboxes, in a list of tasks. */
  const NOT_CHAT = 'textarea, input:not([type="checkbox"]), [contenteditable]:not([contenteditable="false"]), #promptpro-host, .promptpro-container';
  const OTHER_PANELS = '.promptpro-picker.promptpro-glass--open, .promptpro-popover--visible, .promptpro-slash-menu, .promptpro-vars-modal';
  const PLANS = { free: 'Free', plus: 'Plus', max: 'Ultra' };
  const FAILED = "Couldn't save. Check your connection and try again.";
  const UPDATED = 'PromptPro was updated. Copy your text, then reload this page.';
  const GONE = 'That project no longer exists. Choose another.';
  const FIRST_GONE = 'The project you chose first no longer exists. Save again to use this one.';
  const NOT_UNDONE = "Couldn't undo it. Delete it in your Library instead.";
  const SWITCHED = "You've switched accounts. Select the text again to save it.";
  const { icon } = globalThis.PromptProPicker;
  const BAR = `<button type="button" data-key="now"><span></span></button><i></i>
    <button type="button" data-key="open" aria-haspopup="dialog" aria-label="More options" title="More options">${icon('M5 12h.01M12 12h.01M19 12h.01', 18, 2.6)}</button>
    <output>${icon('m5 12.5 4.5 4.5L19 7.5', 17, 2.4)}<span></span></output><i></i><button type="button" data-key="undo">Undo</button>`;
  const FORM = `
    <div class="promptpro-glass__bar">
      <h2 class="promptpro-glass__heading" id="promptpro-save-title">Save</h2>
      <button type="button" class="promptpro-glass__round" data-key="cancel" aria-label="Close" title="Close">${icon('M6 6l12 12M18 6 6 18', 16)}</button>
    </div>
    <div class="promptpro-save__body">
      <div class="promptpro-save__kinds" role="radiogroup" aria-label="Save as">
        <label><input type="radio" name="promptpro-save-as" data-key="context"><span>Context</span></label>
        <label><input type="radio" name="promptpro-save-as" data-key="prompt"><span>Prompt</span></label>
      </div>
      <p class="promptpro-glass__note" data-key="why"></p>
      <div class="promptpro-glass__group promptpro-save__words">
        <input type="text" maxlength="200" autocomplete="off" aria-label="Title" placeholder="Title" data-key="title">
        <textarea aria-label="Text to save" data-key="text"></textarea>
      </div>
      <div class="promptpro-glass__group" data-key="options">
        <label class="promptpro-glass__row"><span class="promptpro-glass__text">Project</span><select data-key="project"></select>${icon('m7 9 5-5 5 5M7 15l5 5 5-5', 13, 2.4)}</label>
        <label class="promptpro-glass__row"><span class="promptpro-glass__text">Turn on after saving</span><input type="checkbox" role="switch" class="promptpro-glass__switch" data-key="active"></label>
      </div>
      <p class="promptpro-glass__note" data-key="signed-out">Stays on this device until you sign in.</p>
      <p class="promptpro-glass__note" data-key="long">Upgrade can use only the first 4,000 characters of a note.</p>
    </div>
    <div class="promptpro-glass__problem" role="alert"><span data-key="problem"></span> <button type="button" data-key="upgrade">Upgrade ↗</button></div>
    <button type="button" class="promptpro-glass__main" data-key="save"></button>`;

  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

  /**
   * Once per page. close() hides the bar and the form; onOpen tells the caller the form opens.
   * getBox() returns the place of the whole message box, around the text field.
   */
  function start({ siteId, getInput, getBox, panelRoot, toast, isDark, onOpen = () => {} }) {
    let picked = null; // the selection beside the bar: { text, url, range, end, byKeyboard }
    let form = null; // one save, shown or in one press: { id, account, source, projectId, active, problem, busy, planAsked, … }
    let done = null; // what the bar can undo: { id, prompt, account, name, reselected }
    let state = null; // the worker's last answer to GET_CONTEXT
    let plan = null;
    let promptCount = 0;
    let loading = null;
    let before = null; // what had the focus before our bar or form

    const root = document.createElement('div');
    root.className = 'promptpro-save';
    root.innerHTML = `<div class="promptpro-glass promptpro-save__bar" role="group" aria-label="Save selected text" inert>${BAR}</div>
      <div class="promptpro-glass promptpro-save__form" role="dialog" aria-labelledby="promptpro-save-title" tabindex="-1" inert>${FORM}</div>`;
    const [bar, panel] = root.children;
    const [nowButton, , moreButton, saidDone, , undoButton] = bar.children;
    const els = Object.fromEntries([...panel.querySelectorAll('[data-key]')].map((el) => [el.dataset.key, el]));

    const isOpen = (el) => !el.inert;
    function setOpen(el, open) {
      el.inert = !open;
      el.classList.toggle('promptpro-glass--open', open);
    }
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
      if (done && done.account !== state.accountId) hideBar(); // it is not theirs to undo
      if (form) checkForm();
      else if (picked && !done) placeBar();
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

    /** Never on to General by itself: the user chooses again, or did while the save was out. */
    function projectGone(id) {
      form.gone = id;
      if (form.projectId === id) form.projectId = undefined;
      else form.problem = FIRST_GONE;
    }

    /** Where a save goes unless the user chooses another place. */
    const currentProject = () => (state?.signedIn && state.projects.find((p) => p.id === state.currentProjectId)) || null;

    function startWith({ accountId }) {
      form.account = accountId;
      form.projectId = currentProject()?.id || null;
      form.active = !!form.projectId;
    }

    // ── The selection and its bar ──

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
      if (done && (!found || !done.reselected)) return; // Undo stays its time
      hideBar();
      if (!found) return;
      const mine = { ...found, byKeyboard, url: RULES.chatUrl(siteId, location.href) };
      picked = mine;
      if (!root.isConnected) panelRoot().append(root);
      for (const el of [bar, panel]) el.classList.toggle('promptpro-glass--light', !isDark(getInput() || document.body));
      loading = load();
      if (state) placeBar();
      else loading.then(() => { if (picked === mine && !form) placeBar(); }); // it says where the text would go
    }

    function drawBar() {
      const name = !state ? 'Save' : state.signedIn ? `Save to ${currentProject()?.name || 'General'}` : 'Save on this device';
      nowButton.firstChild.textContent = name;
      nowButton.setAttribute('aria-disabled', String(!!form));
      if (done) saidDone.lastChild.textContent = done.name;
      [...bar.children].forEach((el, i) => { el.hidden = done ? i < 3 || (i > 3 && !done.id) : i >= 3; });
    }

    /** Below the end of the selection, because ChatGPT puts its own button above the start. */
    function placeBar() {
      if (!picked) return;
      drawBar();
      const end = picked.end.getBoundingClientRect();
      const all = picked.range.getBoundingClientRect();
      const width = bar.offsetWidth;
      const left = clamp(end.right - width / 2, GAP, window.innerWidth - width - GAP);
      const field = getInput()?.getBoundingClientRect();
      const box = field?.height && field.bottom > 0 ? getBox() : null;
      // The text can scroll behind the message box: the bar stays above it, or goes with the
      // text. A panel beside the box is not behind it.
      const overBox = box && left < box.right && left + width > box.left;
      const floor = overBox ? Math.min(field.top - GAP * 2, window.innerHeight) : window.innerHeight;
      const gone = !(all.width || all.height) || all.bottom < 0 || all.top > floor || floor < BAR_HEIGHT + GAP * 2;
      let top = end.bottom + GAP;
      const above = top + BAR_HEIGHT + GAP > floor;
      if (above) top = Math.min(end.top - GAP, floor - GAP) - BAR_HEIGHT;
      bar.style.top = `${Math.max(GAP, top)}px`;
      bar.style.left = `${left}px`;
      bar.style.transformOrigin = above ? '50% 100%' : '50% 0';
      if (isOpen(bar) === gone) setOpen(bar, !gone);
    }

    let timer = 0;
    function hideBar() {
      clearTimeout(timer);
      picked = null;
      done = null;
      setOpen(bar, false);
    }

    // ── One press, and Undo ──

    /** Saves the selection as a note of the current project. The form opens when that can't be done. */
    async function saveNow(byKeyboard) {
      if (!state) { open(byKeyboard); return; }
      if (form || done || !picked) return;
      if (!focusedHere()) before = document.activeElement;
      const mine = begin();
      drawBar();
      if (limitProblem() && state.signedIn) {
        // The stored plan may be old or missing. Ask before saying that it is full.
        mine.planAsked = true;
        await ask('REFRESH_ENTITLEMENT');
        await load();
        if (form !== mine) return;
      }
      await save();
      if (form === mine) showForm(byKeyboard);
    }

    /** "Saved to Acme Co · Undo", where the selection is. A message instead when that is out of sight. */
    function showDone({ from, account }, name, withFocus, saved) {
      done = { ...saved, account, name };
      picked = from;
      placeBar();
      if (!isOpen(bar)) {
        hideBar();
        toast(name, 'success');
        if (withFocus) focusPage();
        return;
      }
      if (withFocus) {
        if (saved.id) undoButton.focus();
        else focusPage();
      }
      const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(() => { if (bar.matches(':hover') || bar.contains(focusedHere())) wait(); else hideBar(); }, DONE_MS);
      };
      wait();
    }

    async function undo() {
      const mine = done;
      if (!mine || mine.busy) return;
      mine.busy = true;
      const reached = await load();
      if (done !== mine) return; // another account, or another selection
      let answer = null;
      if (reached && !mine.prompt) answer = await ask('CONTEXT_DELETE_BLOCK', { id: mine.id });
      else if (reached) {
        // Once the account has the prompt, it would come back from there
        const entry = (await ask('GET_DATABASE'))?.library?.find((e) => e.id === mine.id);
        if (entry && !entry.synced) answer = await ask('DELETE_LIBRARY_ENTRIES', { ids: [mine.id], forAccount: mine.account });
      }
      if (!answer?.ok) toast(NOT_UNDONE, 'error');
      if (done !== mine) return;
      const withFocus = bar.contains(focusedHere());
      hideBar();
      if (answer?.ok) read();
      if (!withFocus) return;
      if (isOpen(bar)) nowButton.focus(); else focusPage();
    }

    // ── The form ──

    /** Starts a save of the selection, with the form filled in but not shown. */
    function begin() {
      const from = picked;
      const at = bar.getBoundingClientRect();
      // One id for every try, so that trying again after a lost answer can't add a second note
      form = { id: crypto.randomUUID(), from, source: { site: siteId, url: from.url }, left: at.left, top: at.top, problem: '' };
      if (state) startWith(state);
      els.context.checked = true;
      els.title.value = RULES.suggestTitle(from.text);
      els.text.value = from.text;
      return form;
    }

    async function open(byKeyboard) {
      if (form || done || !picked) return;
      if (!focusedHere()) before = document.activeElement;
      const mine = begin();
      await loading;
      if (form === mine) showForm(byKeyboard);
    }

    function showForm(byKeyboard) {
      onOpen();
      hideBar();
      setOpen(panel, true);
      update();
      els.text.scrollTop = 0;
      (byKeyboard ? els.title : panel).focus({ preventScroll: true });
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

    const nameOf = (id) => (id ? state?.projects.find((p) => p.id === id)?.name : 'General');

    const canSave = () => !!text() && text().length <= MAX_TEXT && !limitProblem() && (isPrompt() || !state || form.projectId !== undefined);

    /** Draws everything but the title and text, which the user may be typing in. */
    function update() {
      if (!form || !isOpen(panel)) return;
      const focused = focusedHere();
      const prompt = isPrompt();
      const size = text().length;
      const updated = !chrome.runtime?.id; // this page is left without an extension
      const limit = updated ? '' : limitProblem();
      checkPlan(limit);
      const tooLong = size > MAX_TEXT ? `${prompt ? 'Prompts' : 'Context'} can be up to 20,000 characters.` : '';
      const chosen = form.projectId;
      const problem = (updated && UPDATED) || limit || tooLong || (state && !prompt && chosen === undefined ? GONE : form.problem);
      const projects = [...(state?.projects || []).filter((p) => p.id !== form.gone), { id: '', name: 'General' }];
      if (chosen === undefined) projects.unshift({ id: '?', name: 'Choose a project', disabled: true });
      els.project.replaceChildren(...projects.map(({ id, name, disabled = false }) => Object.assign(document.createElement('option'), { value: id, textContent: name, disabled })));
      els.project.value = chosen === undefined ? '?' : chosen || '';
      els.options.hidden = prompt;
      els.project.parentElement.hidden = !state?.signedIn;
      els['signed-out'].hidden = !state || state.signedIn;
      els.why.textContent = prompt ? 'Something you ask for again and again.' : 'Something the AI should know.';
      els.active.checked = !!form.active;

      els.long.hidden = prompt || size <= UPGRADE_LIMIT || !!tooLong;
      els.problem.textContent = problem;
      els.problem.parentElement.hidden = !problem;
      els.upgrade.hidden = !limit;
      els.save.textContent = !state ? 'Save' : !state.signedIn ? 'Save on this device' : prompt ? 'Save to prompts' : chosen === undefined ? 'Choose a project' : `Save to ${nameOf(chosen) || 'your project'}`;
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
      const left = clamp(form.left, EDGE, window.innerWidth - panel.offsetWidth - EDGE);
      const top = Math.max(GAP, Math.min(form.top, window.innerHeight - panel.offsetHeight - GAP));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.transformOrigin = `${form.left + 60 - left}px ${form.top + BAR_HEIGHT / 2 - top}px`;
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
        const { signedIn } = answer.state || state;
        const name = !signedIn ? 'Saved on this device' : prompt ? 'Saved to your prompts' : `Saved to ${nameOf(projectId) || 'your project'}`;
        if (form !== mine) { toast(name, 'success'); return; }
        const fromBar = bar.contains(focusedHere());
        const fromForm = isOpen(panel);
        close();
        if (fromForm) focusPage();
        // With an ended session the worker can't delete anything
        showDone(mine, name, fromBar, { prompt, id: signedIn || !account ? (prompt ? answer.promptDb?.library[0]?.id : id) : null });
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
      hideBar();
      form = null;
      setOpen(panel, false);
    }

    /** Escape and Close: back to the selection and its bar, as before the form. */
    function cancel() {
      const { range, text: chatText } = form.from;
      close();
      if (range.toString().trim()) {
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      read();
      if (picked?.text === chatText && isOpen(bar)) moreButton.focus();
      else focusPage();
    }

    function focusPage() {
      const el = before?.isConnected && before !== document.body && before !== root.getRootNode().host ? before : getInput();
      before = null;
      el?.focus({ preventScroll: true });
    }

    // ── Events ──

    bar.addEventListener('mousedown', (e) => e.preventDefault()); // the selection stays
    // A key press clicks without a mouse. The second click of a double click is not one on Undo.
    nowButton.addEventListener('click', (e) => saveNow(e.detail === 0));
    moreButton.addEventListener('click', (e) => open(e.detail === 0));
    undoButton.addEventListener('click', (e) => { if (e.detail < 2) undo(); });
    bar.addEventListener('keydown', (e) => {
      if (e.repeat && e.key !== 'Tab') e.preventDefault(); // nor is a key that was held down
      if (e.key === 'Escape') { hideBar(); focusPage(); }
      if (e.key === 'Tab' && e.composedPath()[0] === (e.shiftKey ? (done ? undoButton : nowButton) : (done ? undoButton : moreButton))) tabFromText();
    });

    /** Our bar is at the end of the page, but Tab goes on from the selected text. */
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
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && picked?.byKeyboard && !done && isOpen(bar)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        before = document.activeElement;
        nowButton.focus();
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
      if (done) done.reselected = true;
      if (picked && !form && !done && window.getSelection().toString().trim() !== picked.text) hideBar();
    });
    window.addEventListener('scroll', () => { if (picked && !form) placeBar(); }, { capture: true, passive: true });
    window.addEventListener('resize', () => {
      if (isOpen(panel)) placeForm();
      else if (picked) placeBar();
    });
    window.addEventListener('focus', () => {
      if (!form) return;
      form.planAsked = false;
      update();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (form || picked) && ['promptDb', 'projects', 'currentProjectId', 'contextMeta', 'authSession', 'authExpired', 'entitlementSnapshot'].some((k) => k in changes)) load();
    });

    return { close };
  }

  globalThis.PromptProSaveSelection = { start };
})();
