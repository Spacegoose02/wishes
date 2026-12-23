# Wishes API (v1)

A small API so another app, such as **Den Duty**, can put things on a kid's wishlist. For example, a
Helpdesk "Add to my wishlist" pick for clothes, shoes or a toy.

A key with only **Add wishes** turned on (every key made before v1.13) does two things: list the kids
it can add for, and add a wish. Keys can also **read lists** and **claim and mark bought**, which is
what an AI assistant needs (see [mcp/README.md](../mcp/README.md)). Whatever a key can do, it sees
only what its person sees in Wishes: nobody learns who is getting the wishes that are for them.

A machine-readable description of every call is at `/api/v1/openapi.json` (no key needed).

## Keys

1. In Wishes, open **Settings → Sign-in & 2FA → Connected apps**.
2. Type a name (for example `Den Duty`), tick what it can do, and press **Make a key**. Copy the key (`wsh_…`) right away:
   Wishes only shows it once and stores just a hash of it.
3. Put it in the other app's settings, and send it on every call:

   ```
   Authorization: Bearer wsh_...
   ```

A key acts as the grown-up who made it. It can add wishes for that person, their kid profiles, and
kid profiles in their families (the same kids they can edit in Wishes). Press **Revoke** to cut a
key off immediately. Wishes added with a key show "Added by <key name>" to the list's managers.

All responses are JSON. Errors look like `{ "error": "Something readable" }`.

| Status | Meaning |
| --- | --- |
| 200 | Fine (or: that wish was already on the list, see `duplicate`) |
| 201 | Wish added |
| 400 | The request is missing something (the error says what) |
| 401 | Missing, wrong or revoked key |
| 404 | No such kid or list for this key |
| 409 | The kid has no list yet, or two kids share that name |
| 403 | The key doesn't have the scope this call needs |
| 409 | Also: someone else already claimed it, or it was already marked bought |
| 413 | Body over 16 KB |
| 429 | More than 120 calls in a minute from one key. Wait for `Retry-After` seconds |

## Scopes

| Scope | Lets a key |
| --- | --- |
| `add` | `GET /kids` and `POST /wishes` |
| `read` | `GET /lists`, `GET /lists/{id}` and `GET /search` |
| `shop` | Everything `read` does, plus `POST /wishes/{id}/claim` and `POST /wishes/{id}/bought` |

`GET /kids` works with any key and says which scopes it has.

## GET /api/v1/kids

Who this key can add wishes for. `default_list_id` is where a wish goes when you name the kid but not
the list: the list with the soonest upcoming date, otherwise the newest undated list.

```json
{
  "user": { "id": 1, "name": "Mom" },
  "kids": [
    {
      "profile_id": 2,
      "name": "Ava",
      "avatar": "goose",
      "is_kid": true,
      "default_list_id": 7,
      "lists": [
        { "list_id": 7, "title": "Ava's birthday", "emoji": "🎂", "occasion": "Birthday", "event_date": "2026-12-04" }
      ]
    }
  ]
}
```

The key owner's own profile is included with `is_kid: false`.

## POST /api/v1/wishes

Adds one wish. Say whose list it goes on with **one** of:

- `list_id`: an exact list from `/kids`
- `profile_id`: that kid's default list
- `kid`: the kid's name (case doesn't matter). Handy when the other app only knows names. If two
  profiles share the name you get a 409 with their `profile_ids`.

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string | **Required.** Up to 200 characters |
| `notes` | string | Up to 1000 characters, e.g. "size 2, blue please" |
| `url` | string | A product link |
| `price_cents` | integer | e.g. `2499` for $24.99 |
| `store` | string | Worked out from `url` if left out |
| `image_url` | string | https only |
| `category` | string | `clothes`, `toys`, `games`, `books`, `electronics`, `sports`, `crafts`, … Guessed from the title if left out |
| `kind` | string | `product` (default), `experience`, `gift_card`, `fund` |
| `size`, `color`, `variant` | string | Optional details |
| `quantity` | integer | 1–99, default 1 |
| `priority` | integer | 1–3, default 2 |
| `approved` | boolean | Default `false`: the wish waits for a parent's OK in Wishes (like kid mode) and the list's managers get an alert. Send `true` only when a grown-up already said yes in your app; shoppers then see it right away |

Sending a title that's already an active wish on that list (ignoring case and spaces) adds nothing
and returns the existing wish with status 200 and `"duplicate": true`, so retries are safe.

```bash
curl -X POST https://wishes.example.com/api/v1/wishes \
  -H "Authorization: Bearer wsh_..." \
  -H "Content-Type: application/json" \
  -d '{"kid": "Ava", "title": "Light-up sneakers", "notes": "Size 1. Asked in Den Duty Helpdesk", "category": "clothes"}'
```

```json
{
  "duplicate": false,
  "wish": {
    "id": 42,
    "title": "Light-up sneakers",
    "list_id": 7,
    "list_title": "Ava's birthday",
    "profile_id": 2,
    "profile_name": "Ava",
    "needs_approval": true,
    "link": "https://wishes.example.com/lists/7#item-42"
  }
}
```

`link` opens the wish in Wishes (for a grown-up who is signed in). Set `APP_URL` on the Wishes server
so it uses the public address.

## GET /api/v1/lists (read)

Every list the key's person can see, upcoming events first. `role` is `mine` (the list is for them),
`manager` (they run it, like a parent for a kid's list) or `shopper`.

```json
{ "lists": [ { "list_id": 7, "title": "Ava's birthday", "emoji": "🎂", "occasion": "Birthday", "event_date": "2026-12-04",
  "for": { "profile_id": 2, "name": "Ava" }, "role": "manager", "wish_count": 12, "url": "https://wishes.example.com/lists/7" } ] }
```

## GET /api/v1/lists/{id} (read)

The list (with `about`: age, likes, dislikes, sizes and gift notes) and its wishes. For shoppers and
managers, each wish has a `claim`:

```json
{ "status": "claimed", "claimed_by": "Grandma", "bought": 0, "still_needed": 0, "shares": [] }
```

`status` is `open`, `claimed_by_you`, `claimed` or `bought`. On a wish that asks for more than one,
`shares` lists who's getting how many and `still_needed` says how many nobody has taken. On the key
person's own list there's no `claim` and no surprise gifts. Managers also see wishes still waiting
for approval (`needs_approval: true`).

## GET /api/v1/search?q=lego (read)

Wishes matching the words on every list the person can see, each with `list_id`, `list_title`,
`for`, and a `claim` unless the wish is for the person searching.

## POST /api/v1/wishes/{id}/claim (shop)

`{}` or `{ "action": "claim" }` says the key's person will get it; `{ "action": "unclaim" }` lets it go.
On a wish that asks for more than one, `{ "quantity": 2 }` claims just two so others can get the rest
(`0` lets that share go). Returns the wish with its new `claim`. 409 when someone else has it.

## POST /api/v1/wishes/{id}/bought (shop)

Marks it bought by the key's person. Optional `quantity`, `price_cents` (each), `store` and `note`.
Returns 201 with `pending_review: true` when the list has a manager check purchases first.

## What Den Duty needs

1. A setting for the Wishes address (e.g. `https://wishes.example.com`) and the API key, stored as a secret.
2. A way to match each Den Duty kid to a Wishes kid. Simplest: send the kid's name as `kid`. Sturdier:
   call `GET /api/v1/kids` once, let the parent pick, and save the `profile_id`.
3. A Helpdesk pick, "Add to my wishlist", that sends `POST /api/v1/wishes` with the kid and what they
   typed as `title` (plus `notes`, and `category` such as `clothes` or `toys` if Den Duty knows it).
4. What to tell the kid:
   - `201` with `needs_approval: true`: "🎁 Sent to your wishlist! A grown-up will check it."
   - `200` with `duplicate: true`: "It's already on your wishlist."
   - `409` (no list yet) or other errors: show the `error` text to the parent, not the kid.
5. If Den Duty's own parent "yes" happens first (like Buy something), send `"approved": true` so
   it skips the second approval in Wishes.

The call is server to server, so there's no CORS setup. If Den Duty can't reach Wishes, it should
keep the ask and retry later; duplicates are handled.
