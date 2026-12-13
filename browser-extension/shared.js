// Settings shared by the popup, options page and background worker.
const api = globalThis.browser ?? globalThis.chrome;

async function getServer() {
  const { server } = await api.storage.sync.get("server");
  return typeof server === "string" && server ? server : "";
}

// Saved address, or the one this copy was downloaded from (not yet confirmed on the options page).
function presetServer() {
  return cleanServer(globalThis.WISHES_PRESET_SERVER || "");
}

// "wishes.example.com" or "https://wishes.example.com/lists" -> "https://wishes.example.com"
function cleanServer(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : "";
  } catch {
    return "";
  }
}

async function hasServerAccess(server) {
  return api.permissions.contains({ origins: [`${server}/*`] });
}
