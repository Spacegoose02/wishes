# Add to Wishes: browser extension

A toolbar button for Chrome, Edge, Brave and Firefox (Manifest V3). On a store's product page it
reads the page in your browser and opens Wishes with the wish filled in, just like the bookmark
button, so stores that block servers still work. It also:

- shows when the page is already on one of your family's lists (using your Wishes sign-in), and
- adds a right-click **Add link to Wishes** for product links anywhere.

## Install

Signed-in people can download it from **Settings → Me & look → Browser extension**. That copy has
the server's address filled in. Then:

- **Chrome / Edge / Brave:** unzip, open `chrome://extensions`, turn on Developer mode, **Load unpacked**.
- **Firefox:** `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → pick the zip.
  Temporary add-ons go away on restart; sign it (free, unlisted) at addons.mozilla.org to keep it.

On first run the setup page asks for the Wishes address and for permission to talk to that site.

## How it works

- `popup.js`: the toolbar popup. Looks the page up at `GET /api/ext/lookup?url=…` (your session cookie).
- `background.js`: reads the store tab's HTML (`activeTab` + `scripting`), opens `/clip?from=extension`
  on Wishes, waits for it to load (after a sign-in if needed), and hands the page to it. The clip
  page sends it to the same server action the bookmark button uses.
- `preset.js`: blank here; the download from Wishes fills in that server's address.

No data goes anywhere but your own Wishes server.
