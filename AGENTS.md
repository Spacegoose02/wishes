# Working on Wishes

Self-hosted family wishlists: Next.js 16 (App Router, server actions), React 19, TypeScript, and
SQLite through Node's built-in `node:sqlite`. One container, one data folder. Read `README.md` for
what the app does.

## Commands

- `npm run dev`: dev server on http://localhost:3000. The first account you register is the admin.
- `npm run check`: typecheck, lint and tests. Run it before every commit; CI runs the same.
- `npx vitest run tests/<name>.test.ts`: one test file. Tests use a throwaway database per file
  (`testDb()` in `tests/helpers.ts`), so they're fast and safe to run in any order.
- Node 24 (`.nvmrc`); 22.13 is the oldest that works.

## Where things live

- `src/lib/`: all the rules and data access, plain functions over SQLite. Most are `server-only`.
  `db.ts` holds the schema as a list of numbered migrations (append only; never edit an old one).
- `src/app/actions/`: server actions for forms, thin wrappers over `src/lib`. Shared helpers are in
  `_shared.ts`.
- `src/app/**/page.tsx`: server components. `src/components/`: small client components.
- `src/app/api/v1/` + `src/lib/api.ts`, `src/lib/apishop.ts`: the key-based API (`docs/api.md`,
  described in `src/lib/openapi.ts`). `src/lib/mcp.ts` + `src/app/api/mcp/`: the MCP server
  (`mcp/README.md`). Keep the OpenAPI spec and MCP tools in step with the API.
- `src/instrumentation.ts`: hourly background jobs (price checks, reminders, backups).
- `browser-extension/`, `android-app/`, `unraid/`: the add-ons, each with its own README.

## Rules that keep the surprise

These are the app's core promise. A change that breaks one is a bug, even if tests pass.

1. **The person a wish is for never learns who claimed or bought it.** Check with `isRecipient`
   (their own list) and `isForThem` / `sharedWithUser` (a sibling's wish shared to them) before
   showing claims, purchases, pledges, tracking, the gift closet or shopping views.
2. **Surprise gifts (`items.surprise = 1`) don't exist for the person they're for**, even by id:
   use `noSpoil` in actions and filter them out of every list, search, export and API answer.
3. **Access goes through `src/lib/access.ts`.** Use `ownList` (managers) or `viewList` (anyone who
   can see it) from `actions/_shared.ts`; never trust an id from a form without them.
4. **Unapproved wishes (`needs_approval = 1`)** are seen only by the list's managers and whoever
   suggested them. Kid mode never shows claims, purchases or suggestions.
5. **API keys and the MCP server act as their person** and must see no more than that person would
   in the app. Each call checks the key's scope (`add`, `read`, `shop`).

When in doubt, look for the existing test of the rule (`tests/access.test.ts`,
`tests/surprise.test.ts`, `tests/apishop.test.ts`) and add a case.

## Other conventions

- Writes that can race (claims, purchases) check the current row in the `UPDATE`
  (`... AND claimed_by IS NULL`), because the action reads the item before an `await`.
- Dates: event dates are `YYYY-MM-DD` strings. Use `localToday()` from `src/lib/format.ts` for
  "today", never `toISOString()` or SQLite's `date('now')` (both UTC).
- Store pages are fetched only through `src/lib/scrape/net.ts`, which refuses private addresses.
- User-facing text is plain and friendly, for kids and grandparents: short sentences, no jargon.
- Uploaded photos live in `DATA_DIR/uploads` with random names; unused ones are swept daily.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
