// Background worker: reads the store page you're on, opens Wishes, and hands the page over.
// Chrome and Edge load this as a service worker, Firefox as a background script.
if (typeof importScripts === "function") importScripts("preset.js", "shared.js");

const CLIP_TIMEOUT_MS = 5 * 60_000; // time to sign in to Wishes first, if needed

// Runs in the store's page: just its address and HTML (the same thing the bookmark button sends).
function readPage() {
  return { url: location.href, html: document.documentElement.outerHTML.slice(0, 4e6) };
}

// Runs in the Wishes tab (its own page world), where the /clip page picks it up.
function handOver(clip) {
  window.__wishesClip = clip;
  window.dispatchEvent(new CustomEvent("wishes-clip"));
}

// Wait until the new tab has finished loading Wishes' /clip page (after any sign-in detour).
function whenClipPageLoads(tabId, server) {
  return new Promise((resolve, reject) => {
    const done = (ok) => {
      api.tabs.onUpdated.removeListener(listener);
      api.tabs.onRemoved.removeListener(closed);
      clearTimeout(timer);
      if (ok) resolve();
      else reject(new Error("tab closed"));
    };
    const listener = (id, info, tab) => {
      if (id !== tabId || info.status !== "complete" || !tab.url) return;
      const u = new URL(tab.url);
      if (u.origin === server && u.pathname === "/clip") done(true);
    };
    const closed = (id) => id === tabId && done(false);
    const timer = setTimeout(() => done(false), CLIP_TIMEOUT_MS);
    api.tabs.onUpdated.addListener(listener);
    api.tabs.onRemoved.addListener(closed);
  });
}

async function clipTab(tab) {
  const server = await getServer();
  if (!server) return api.runtime.openOptionsPage();
  let page;
  try {
    const [res] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
    page = res?.result;
  } catch {
    page = undefined; // a page extensions can't read (the browser's own pages, web stores)
  }
  if (!page?.url || !/^https?:/i.test(page.url)) {
    await api.tabs.create({ url: `${server}/share?url=${encodeURIComponent(tab.url || "")}` });
    return;
  }
  const wishes = await api.tabs.create({ url: `${server}/clip?from=extension`, openerTabId: tab.id, index: tab.index + 1 });
  if (!(await hasServerAccess(server))) {
    // Without access to the Wishes site we can't hand over the page; the link still works.
    await api.tabs.update(wishes.id, { url: `${server}/share?url=${encodeURIComponent(page.url)}` });
    return;
  }
  try {
    await whenClipPageLoads(wishes.id, server);
    await api.scripting.executeScript({ target: { tabId: wishes.id }, world: "MAIN", func: handOver, args: [page] });
  } catch {
    /* tab closed or sign-in abandoned */
  }
}

api.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "clip" && msg.tab) clipTab(msg.tab);
});

// Right-click a product link anywhere: "Add link to Wishes".
api.runtime.onInstalled.addListener((details) => {
  api.contextMenus.create({ id: "wishes-link", title: "Add link to Wishes", contexts: ["link"] });
  api.contextMenus.create({ id: "wishes-page", title: "Add this page to Wishes", contexts: ["page"] });
  if (details.reason === "install") api.runtime.openOptionsPage();
});

api.contextMenus.onClicked.addListener(async (info, tab) => {
  const server = await getServer();
  if (!server) return api.runtime.openOptionsPage();
  if (info.menuItemId === "wishes-link" && info.linkUrl) {
    await api.tabs.create({ url: `${server}/share?url=${encodeURIComponent(info.linkUrl)}`, index: tab ? tab.index + 1 : undefined });
  } else if (info.menuItemId === "wishes-page" && tab) {
    await clipTab(tab);
  }
});
