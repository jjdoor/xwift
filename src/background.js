/*
 * Xwift — background service worker (event page on Firefox).
 *
 * Two jobs, both tiny:
 *   1. A right-click "Open in Xwift" menu and a popup button that grab the XML
 *      of the page you're looking at (via activeTab + scripting, only when you
 *      ask) and open it in the viewer.
 *   2. A popup button that opens a blank viewer for dropping/pasting a file.
 *
 * The grabbed XML is handed to the viewer through chrome.storage.session (an
 * in-memory, this-session-only store) — never written to disk, never sent
 * anywhere. Big local files skip this path entirely: they're read straight off
 * disk by the viewer's file picker, so no permission and no handoff is needed.
 */

'use strict';

const api = globalThis.browser || globalThis.chrome;

// Anything bigger than this won't fit in session storage; the viewer's file
// picker is the right tool for documents that large anyway.
const SESSION_MAX = 4 * 1024 * 1024;

api.runtime.onInstalled.addListener(() => {
  api.contextMenus.removeAll(() => {
    api.contextMenus.create({ id: 'xwift-open', title: 'Open in Xwift', contexts: ['page', 'frame'] });
  });
});

// Injected into the page. Returns the document's raw XML source.
async function grabXml() {
  try {
    const res = await fetch(location.href);
    const text = await res.text();
    if (text && text.trim()) return { ok: true, xml: text };
  } catch (e) { /* fall back to serializing the live document */ }
  try {
    return { ok: true, xml: new XMLSerializer().serializeToString(document) };
  } catch (e) {
    return { ok: false, error: 'could not read the page' };
  }
}

function viewerUrl(id) {
  const base = api.runtime.getURL('src/viewer.html');
  return id ? `${base}?src=session&id=${encodeURIComponent(id)}` : base;
}

function nameFromUrl(url) {
  try {
    const path = new URL(url).pathname;
    const last = path.split('/').filter(Boolean).pop();
    return last || 'document.xml';
  } catch (e) { return 'document.xml'; }
}

async function openFromTab(tab) {
  if (!tab || tab.id == null) { api.tabs.create({ url: viewerUrl(null) }); return; }
  let result = null;
  try {
    const r = await api.scripting.executeScript({ target: { tabId: tab.id }, func: grabXml });
    result = r && r[0] && r[0].result;
  } catch (e) { result = { ok: false, error: String((e && e.message) || e) }; }

  if (result && result.ok && typeof result.xml === 'string' && result.xml.length <= SESSION_MAX) {
    const id = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try {
      await api.storage.session.set({ [id]: { xml: result.xml, name: nameFromUrl(tab.url) } });
      api.tabs.create({ url: viewerUrl(id) });
      return;
    } catch (e) { /* storage full/unavailable — open blank below */ }
  }
  api.tabs.create({ url: viewerUrl(null) });
}

api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'xwift-open') openFromTab(tab);
});

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return undefined;
  if (msg.action === 'openBlank') {
    api.tabs.create({ url: viewerUrl(null) });
    sendResponse({ ok: true });
    return false;
  }
  if (msg.action === 'formatPage') {
    (async () => {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      await openFromTab(tab);
      sendResponse({ ok: true });
    })();
    return true; // async response
  }
  return undefined;
});
