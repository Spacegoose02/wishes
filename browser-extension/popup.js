// The toolbar popup: add the page you're on, and see whether it's already on a list.
(async () => {
  const $ = (id) => document.getElementById(id);
  const server = await getServer();
  $("open-options").addEventListener("click", () => api.runtime.openOptionsPage());
  if (!server) {
    $("setup").hidden = false;
    return;
  }
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  $("ready").hidden = false;
  $("open").href = server;
  $("page").textContent = tab?.title || tab?.url || "";
  $("add").addEventListener("click", async () => {
    await api.runtime.sendMessage({ type: "clip", tab: { id: tab.id, index: tab.index, url: tab.url } });
    window.close();
  });

  // "Already on Leo's list": uses your Wishes sign-in, and shows nothing if you're signed out.
  if (!tab?.url || !/^https?:/i.test(tab.url) || !(await hasServerAccess(server))) return;
  try {
    const r = await fetch(`${server}/api/ext/lookup?url=${encodeURIComponent(tab.url)}`, { credentials: "include" });
    if (!r.ok) return;
    const { matches } = await r.json();
    if (!Array.isArray(matches) || !matches.length) return;
    const box = $("found");
    const title = document.createElement("strong");
    title.textContent = "Already on:";
    const ul = document.createElement("ul");
    for (const m of matches.slice(0, 5)) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `${server}/lists/${Number(m.list_id)}#item-${Number(m.item_id)}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = `${m.emoji || "🎁"} ${m.profile_name}'s ${m.list_title}`;
      li.append(a);
      ul.append(li);
    }
    box.append(title, ul);
    box.hidden = false;
  } catch {
    /* offline or signed out: no hint */
  }
})();
