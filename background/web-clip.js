/**
 * PromptPro — "Save to PromptPro" on the right-click menu of selected text, on any page. The side panel shows the text in a
 * form; nothing is saved before the user presses Save there. Loaded by service-worker.js.
 *
 * Storage, in memory only (chrome.storage.session): webClip { id, text, cut, title, source, windowId, at }.
 * The panel of that window takes it away when it shows it. Nothing else of the page is read.
 */

const CLIP_ITEM = 'promptpro-save';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: CLIP_ITEM, title: 'Save to PromptPro', contexts: ['selection'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const text = String(info.selectionText || '').trim();
  if (info.menuItemId !== CLIP_ITEM || !text || !tab) return;
  // At once: Chrome opens the panel only inside the press. If it can't, the text waits until the user opens it.
  Promise.resolve(chrome.sidePanel.open({ windowId: tab.windowId })).catch(() => {});
  const keep = (title) => chrome.storage.session.set({
    webClip: {
      id: crypto.randomUUID(), text: text.slice(0, CONTEXT_MAX_CONTENT), cut: text.length > CONTEXT_MAX_CONTENT,
      title: String(title || '').trim().slice(0, 200), source: PromptProSaveRules.sourceOf(info.pageUrl || tab.url), windowId: tab.windowId, at: Date.now()
    }
  });
  // The press itself lets us see this tab (activeTab), but Chrome may have written the event before that: then ask again
  if (tab.title) keep(tab.title);
  else chrome.tabs.get(tab.id).then((now) => keep(now.title), () => keep(''));
});
