# ✦ Wishes

Self-hosted family wishlists for kids and grown-ups. Raccoons and geese welcome.

![A shopper's view of Mia's birthday list, with Suggest a wish, surprise gifts, filters and I'll get it buttons](docs/screenshots/shopper-list.png)

**Stack:** Next.js 16 (App Router, server actions), React 19, TypeScript, and SQLite via Node's built-in `node:sqlite`. No native modules, one data folder, one container. Installable as a home-screen app, keyboard and screen-reader friendly.

## A quick look

| | |
| --- | --- |
| ![Home page with countdowns and each kid's lists](docs/screenshots/home.png) | ![Kid mode: a big "What do you wish for?" box with Say it and Draw it](docs/screenshots/kid-mode.png) |
| **Home**: countdowns, your lists and every kid you manage. | **Kid mode**: kids type, say or draw a wish; a grown-up approves it. |
| ![A suggested wish waiting for Approve or No thanks](docs/screenshots/suggest-a-wish.png) | ![Families page with invite code, members and a connected family](docs/screenshots/families.png) |
| **Suggest a wish**: the list's managers approve or say no thanks. | **Families**: invite codes, admins and connected families. |
| ![Settings with the critter avatar and Roll a random critter](docs/screenshots/critters.png) | <img src="docs/screenshots/phone-dark.png" alt="Phone layout in the Night theme, showing a claimed wish" width="300"> |
| **Critters**: roll for Common, Rare, Epic and Legendary avatars. | **Phone + Night theme**: a bottom tab bar and installable app. |

## What's in it

- **Accounts** with email + password, **2FA** (authenticator app / TOTP), **OIDC single sign-on** (Tinyauth, Authelia, Authentik, Pocket ID, Keycloak, Google…), and optional **forward-auth header** sign-in. The first account becomes admin.
- **Profiles**: manage lists for kids (or pets) who don't need a login. Parents see claims on kids' lists to coordinate; your own lists keep the surprise.
- **Families** with invite codes, admins, and **connected families** (e.g. the grandparents' house). Share a family's invite code to let someone join; tap **New code** on the Families page to retire an old one. Wrong codes are limited to 10 guesses an hour. A connected family can see the lists you share with them, but can't edit your kids' profiles or make lists for people in your family; picking someone from a connected family on New list makes a secret gift-idea list instead.
- **Lists** per profile with occasion, date countdown, emoji, and visibility: *my families*, *only chosen families* (including connected ones), or *hidden*. **Hide from specific people** even inside a shared family.
- **Guests by email**: a private link per email lets someone view or edit a list without an account (they never see claims).
- **Claiming & purchases**: "I'll get it", then "I bought this" with price paid, store and quantity. A wish for more than one (say, three packs of cards) can be split: each shopper taps **🧩 I'll get some** and says how many. Every list has a purchase history showing who bought what. Optionally, purchases by people who don't manage the list wait for a manager to confirm them. The person a list is for never sees claims or purchases; parents of kid profiles and co-owners do.
- **Suggest a wish**: on a list you can see but don't manage (a spouse's list, or a kid's list run by another grown-up), add a wish with **💡 Suggest a wish**. The list's managers get an alert and tap ✔ Approve or ✖ No thanks. You can see your own suggestion while it waits and take it back; nobody else sees it until it's approved, and kid mode never shows it.
- **Co-owners**: add family members as co-owners of a list (two parents running a kid's list).
- **Categories, filters and sorting**: Electronics, Clothes, Toys, Perfume & Cologne, Beauty and more (guessed automatically from the name). Filter by category, status, price or search; sort by most wanted, price, newest, name or category. Each wish also has type/style, color and size fields.
- **Link autofill**: paste a link and Wishes fills name, price, image and store. Generic JSON-LD/OpenGraph parsing works on most shops (Shopify, LEGO, Etsy…), with extra adapters for **Amazon, Walmart, Target, Kohl's**. Stores that block bots (Kohl's and Best Buy often do) fall back gracefully so you fill in details by hand.
- **Screenshot autofill**: no link? Tap **📸 No link? Use a screenshot** on the add form and pick a screenshot or photo of the product (a store app, a catalog, a shelf tag). With AI turned on, Wishes reads the name, price, store, color and size, fills in the form, and cuts the product photo out of the picture. You check it before saving. Needs a model that can read images (Claude, OpenAI, Gemini, Llama 4, or a local vision model like `llama3.2-vision`); the button is hidden when AI is off.
- **Price tracking, store comparison & deal alerts**: linked items are re-checked every `PRICE_CHECK_HOURS`, and each wish is also looked up at **Walmart and Amazon** ("Compare stores"). A 5% drop at the same link, or the same item 10% cheaper at another store, sends an alert to whoever claimed it (or the list's managers). With AI turned on, the model double-checks that store matches are really the same product (pack size, model, not an accessory). Target and Kohl's put their search behind bot walls, so they're link-only.
- **AI gift ideas (optional)**: Claude, OpenAI, Gemini, Meta Llama API, or a local LLM (Ollama / LM Studio / any OpenAI-compatible endpoint). Ideas land in a **review list** with a store, category and a store search link; nothing is added without a yes. Configure in **Settings → Server**.
- **Gift helper chat**: Baxter, a gift-expert raccoon AI with his own Chat tab, that chats about the person, asks good questions, suggests specific real products, and can send them to the review list or remember new likes on the profile. Each person's chat is private to them, and the helper never sees claims or purchases.
- **About the person**: age (or birthday), loves, things to avoid, clothing/shoe/ring sizes and notes on every profile. Shoppers see them at the top of the list, and the AI uses them for ideas.
- **Move wishes** between any lists you manage.
- **Bot-wall helper (optional)**: point Wishes at a FlareSolverr container, or a scraping service, and it will use it for store pages that show a "checking your browser" page. Set it in Settings → Server or with `FLARESOLVERR_URL` / `SCRAPER_API_URL`.
- **Avatars**: raccoons, geese and friends, plus "Roll a random critter" with Common, Rare and Epic accessories. **Space Goose** is the Legendary roll. Rolls build a collection.
- **Alerts by email and push**: every alert also goes out by email (any SMTP server) and as a phone or desktop notification on devices you turn on in Settings → Alerts. Repeats fold together so a busy day doesn't flood your inbox.
- **Forgot password**: email reset links, or an admin can make a one-time link from Settings → Server.
- **Surprise gifts**: shoppers can add a gift that isn't on the list, so nobody doubles up. Everyone shopping sees it; the person it's for never does.
- **Ask about a wish**: shoppers ask "which color?" and the list's people answer, without learning who asked.
- **What's new**: a heads-up when family add wishes, and a ✨ New mark on wishes added since your last visit.
- **Add from any site**: a bookmarks-bar button for computers (Settings → Me), alongside the phone share sheet.
- **Import and export**: bring in a public Amazon wish list or a spreadsheet, and download all your lists as CSV or JSON.
- **Rank wishes**: drag them into order; shoppers see that order under Most wanted.
- **Works offline**: lists you've opened stay readable with no signal.
- **Currency and region**: pick the household's currency and date style in Settings → Server.
- **Connected apps (API)**: make an API key in Settings → Sign-in & 2FA and pick what it can do: add wishes to your kids' lists (they wait for a grown-up's OK unless the app says one already approved), read the lists you can see, or also claim and mark things bought. A key never sees more than you do. 120 calls a minute per key. See [docs/api.md](docs/api.md), or the machine-readable spec at `/api/v1/openapi.json`.
- **Use it from Claude (MCP)**: a built-in MCP server at `/api/mcp` lets Claude or another AI assistant answer "what's left to buy for Mia?", add wishes, and claim or mark gifts bought for you. See [mcp/README.md](mcp/README.md).
- **Android app**: one app for every Wishes server. It asks for your server's address, then works like the home-screen app, with share-to-Wishes and shortcuts. Grab the APK from GitHub Actions or a release; see [android-app/README.md](android-app/README.md).
- **"Did you buy it?"**: come back from a wish's store link and Wishes asks whether you bought it (or offers to save it for you). Claims left unbought for two weeks get a reminder to mark them bought or let them go.
- **Where to ship**: an optional shipping address on each profile, shown only to people shopping for them once they claim or buy something.
- **Idea jar**: private gift ideas for anyone in your families, kept all year. Turn one into a surprise gift when you're ready.
- **Gift closet**: on My shopping, move each gift from bought to arrived, wrapped and given, and note where you hid it. Only the buyer sees it.
- **A welcome for new shoppers**: the first time someone shops from a list, a short card explains I'll get it, I bought this, and that the surprise is safe.
- **Shopping views**: tap 🛒 Shop this list for a checklist of what's still available (claimed things drop to the bottom), plus Most wanted, By store, By budget and a big-picture Gallery. My shopping adds My claims (everything you're getting, by stage), a Gift planner (one budget per person with a running total) and Compare siblings (two lists side by side, shared wishes marked). The person a list is for never sees any of it.
- **Secret Santa notes**: Santas can ask the person they drew questions, and get answers, without giving themselves away.
- **Voice wishes**: in kid mode, kids tap 🎤 and say what they want (Chrome, Edge and Safari).
- **Browser extension**: an Add to Wishes button for Chrome, Edge and Firefox that fills in the wish, shows when a page is already on a list, and adds right-clicked links. Download it from Settings → Me; see [browser-extension/README.md](browser-extension/README.md).
- **iPhone Share menu**: Settings → Me shows how to make a one-minute Shortcut that puts Add to Wishes in the iPhone Share menu.
- **Backups**: a backup of everything (photos too) every night, plus Back up now, download and restore in Settings → Server. They're kept in `backups` inside the data folder.
- **Kid mode**: a simple screen for each kid profile (the 🧒 Kid mode button on My lists) where kids type, say or draw a wish and pick a picture. Their wishes wait for a grown-up's OK, and kid mode never shows claims, purchases or suggestions.
- **Themes**: Auto (follows OS dark mode), Sunny, Night, Candy, Forest, Ocean, Arcade. Mobile-first layout with a bottom tab bar, installable as a home-screen app.

## Run it on Unraid

1. Get the image. GitHub Actions publishes `ghcr.io/spacegoose02/wishes:latest` on every push to `master` (and `:1.0.0`-style tags for releases). While the repository is private, the image is too, so sign Unraid in once with a GitHub token that has `read:packages`:
   ```bash
   docker login ghcr.io -u Spacegoose02
   ```
   Or build it on the server instead: `docker build -t wishes:latest .`
2. Copy `unraid/wishes.xml` to `/boot/config/plugins/dockerMan/templates-user/` and add the container from **Docker → Add Container → Template: wishes**. Appdata defaults to `/mnt/user/appdata/wishes`.
3. Open `http://[server]:3000` and create the first (admin) account.

Or with compose: `docker compose up -d --build`.

The container runs as `99:100` (nobody:users) by default; change `PUID`/`PGID` if needed.

### After the first start

1. **Set `APP_URL`** to the address your family uses, like `https://wishes.example.com`. Sign-in redirects and password-reset links use it.
2. **Make your family.** On **Families**, create one (say, "The Parkers") and send its invite code to the other grown-ups. They sign up, then paste the code under **Join with a code**.
3. **Set `ALLOW_SIGNUP=false`** once everyone has an account, so strangers who find the address can't sign up. (Single sign-on can still create accounts if `OIDC_AUTO_CREATE` is on; forward auth won't.)
4. **Add kids** in Settings → Kids & profiles. They don't need a login; open their **Kid mode** on a tablet and let them wish away.
5. **Connect the grandparents.** They make their own family, then either side pastes the other's code under **Connected families**.
6. **Optional:** set up email (Settings → Server → Email) for alerts and password resets, and turn on AI in Settings → Server for gift ideas, Baxter and screenshot autofill.

### Backups and updates

Wishes makes a backup of the database and every photo each night in `backups` inside the data folder (`/data/backups` in the container), and you can make or download one any time in Settings → Server. To copy things by hand, copy the whole data folder: `wishes.db` plus `uploads/` (store photos and uploaded pictures live there). The database updates itself the first time a new version starts, so take a backup before updating. Release notes, including any steps for admins, are on the GitHub Releases page.

## Configuration

All settings are environment variables; see [.env.example](.env.example).

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public URL, like `https://wishes.example.com`. Used for single sign-on redirects and password-reset links (falls back to the site address in Settings → Server → Email). Set it. |
| `ALLOW_SIGNUP` | `false` closes sign-ups after the first account (the first account is always the admin). Forward auth also stops creating accounts when sign-ups are closed. |
| `DATA_DIR` | Where the database, `uploads/` and `backups/` live. `/data` in the container, `./data` when developing. |
| `TZ` | Your time zone, like `America/New_York`. Event days, countdowns and "today" switch over at your midnight instead of UTC's. |
| `PUID`, `PGID` | Docker only: the user and group the container runs as (default `99`/`100`, Unraid's nobody:users). |
| `COOKIE_SECURE` | `true` or `false` to force the Secure flag on the sign-in cookie. By default it follows the proxy's `X-Forwarded-Proto`. |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_NAME`, `OIDC_SCOPES` | Fallbacks for single sign-on, which is easier to set up in Settings → Server. Redirect URI: `${APP_URL}/auth/oidc/callback`. |
| `OIDC_AUTO_CREATE`, `OIDC_SKIP_2FA`, `OIDC_SHOW_BUTTON` | Create accounts on first SSO login (default on); skip local 2FA for SSO users; show the button on the sign-in page (default on). |
| `TRUSTED_EMAIL_HEADER` | Forward-auth header with the signed-in email, e.g. `Remote-Email`. Only set this when Wishes is reachable *only* through your proxy. |
| `TRUSTED_NAME_HEADER` | With forward auth: header with the person's display name (default `Remote-Name`). |
| `TRUSTED_PROXY_SECRET` | With forward auth: a long random value the proxy adds to every request as `X-Wishes-Proxy-Secret`. The email header is ignored without it, so it can't be faked on paths the proxy doesn't guard (guest links, `/api`). |
| `DISABLE_PASSWORD_LOGIN` | `true` for SSO-only. |
| `PRICE_CHECK_HOURS` | Price re-check interval per item (default 24, `0` off). |
| `FLARESOLVERR_URL` | Optional FlareSolverr endpoint for bot-walled store pages. |
| `SCRAPER_API_URL` | Optional scraping API, with `{url}` where the page address goes. |
| `SCRAPE_USER_AGENT` | Overrides the browser name Wishes sends when it reads store pages. |
| `COMPARE_STORES` | `false` stops the background sweep from searching Walmart/Amazon for cheaper matches. |
| `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL` | Fallbacks for the Admin AI settings. |
| `SMTP_URL`, `SMTP_FROM` | Outgoing email for alerts and password resets, e.g. `smtps://user%40example.com:pass@smtp.example.com:465`. Also settable in Settings → Server. |

### Tinyauth

<img src="docs/screenshots/login.png" alt="Wishes sign-in page with a Sign in with Tinyauth button" width="480">

Tinyauth works either way:
- **OIDC**: create a client in Tinyauth with the redirect URI shown in Settings → Server → Single sign-on (`https://your-wishes-address/auth/oidc/callback`), then paste the issuer URL, client ID and secret into that card. The secret is stored in the Wishes database, never in the code. Everyone can link their own account under Settings → Sign-in & 2FA, and admins can link anyone by their Tinyauth email under People.
- **Forward auth**: put Wishes behind Tinyauth in your proxy and set `TRUSTED_EMAIL_HEADER=Remote-Email`. Also set `TRUSTED_PROXY_SECRET` and have the proxy send it (in Nginx Proxy Manager: `proxy_set_header X-Wishes-Proxy-Secret "...";` under Advanced), and have it overwrite `Remote-Email` on every path.

## Develop

Needs Node 24 (see `.nvmrc`).

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # typecheck + lint + tests, the same checks CI runs
```

Data goes to `./data/wishes.db` (git-ignored). Schema migrations live in `src/lib/db.ts` (append a new entry to `MIGRATIONS`).

### Where things are

- `src/lib/access.ts` – who can see which lists (the sharing rules)
- `src/lib/scrape/` – link autofill; add a store in `stores.ts`. `net.ts` keeps autofill off your private network
- `src/lib/ai.ts` – AI providers
- `src/lib/prices.ts` + `src/instrumentation.ts` – background price checks
- `src/app/actions/` – every form action, one file per area (lists, items, purchases, guests, ideas, families, account, admin, auth, chat)
- `src/components/SubmitButton.tsx` – form buttons with a spinner and optional "tap again to confirm"
- `src/app/globals.css` – themes are CSS variables on `<html data-theme>`; small utility classes live at the bottom
- `tests/` – Vitest tests; `access.test.ts` runs the sharing rules against a throwaway SQLite database

### Accessibility

Themes meet WCAG AA contrast for text (`--accent-ink` is the accent shade used for text). Keep focus rings visible, give icon-only buttons an `aria-label`, and mark decorative emoji `aria-hidden`.

### Continuous integration

GitHub Actions (`.github/workflows/ci.yml`) runs typecheck, lint, tests and a production build on every push and pull request, then builds the Docker image. Dependabot opens weekly update PRs.
