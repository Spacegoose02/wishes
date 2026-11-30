(async () => {
  const input = document.getElementById("server");
  const status = document.getElementById("status");
  const show = (text, ok) => {
    status.textContent = text;
    status.className = ok ? "ok" : "bad";
  };
  input.value = (await getServer()) || presetServer();
  if (input.value && (await hasServerAccess(input.value))) show("All set! ✨", true);

  document.getElementById("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const server = cleanServer(input.value);
    if (!server) return show("That doesn't look like a web address.", false);
    input.value = server;
    // Must be asked for straight from the click.
    const granted = await api.permissions.request({ origins: [`${server}/*`] }).catch(() => false);
    await api.storage.sync.set({ server });
    if (!granted) return show("Saved, but without access to that site the button can only send the link (no name, price or picture).", false);
    try {
      const r = await fetch(`${server}/api/health`);
      if (!r.ok) throw new Error();
      show("All set! ✨ Wishes answered.", true);
    } catch {
      show("Saved, but Wishes didn't answer at that address. Check it, and that Wishes is running.", false);
    }
  });
})();
