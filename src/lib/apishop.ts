import "server-only";
import { all, get, run } from "./db";
import { getList, isManager, isRecipient, listAccess, listManagers, listProfile, type ListWithOwner } from "./access";
import { searchAllLists, visibleLists } from "./search";
import { shopItems } from "./shopviews";
import { sharedWithUser } from "./sharedwishes";
import { isRepeatPurchase } from "./shopping";
import { notify } from "./notify";
import { award } from "./rewards";
import { canSplit, openQty, setShare, shareBought, sharesFor, sharesOf } from "./claimshares";
import { localToday } from "./format";
import type { Item, User } from "./types";
import type { ApiResult } from "./api";

// The reading and shopping half of /api/v1 (see docs/api.md): what an app or an AI assistant
// holding a "read" or "shop" key can see and do. It acts as the key's person and follows the
// same rules as the app: nobody learns about claims or purchases on wishes that are for them,
// surprises stay hidden from the person they're for, and unapproved wishes stay with managers.

const fail = (status: number, error: string): ApiResult => ({ status, body: { error } });

export type ApiListSummary = {
  list_id: number; title: string; emoji: string; occasion: string; event_date: string | null;
  for: { profile_id: number; name: string }; role: "mine" | "manager" | "shopper"; wish_count: number; url: string;
};

function role(user: User, list: ListWithOwner): ApiListSummary["role"] {
  if (isRecipient(user.id, list)) return "mine";
  return isManager(user.id, list) ? "manager" : "shopper";
}

function summary(user: User, l: ListWithOwner, origin: string): ApiListSummary {
  return {
    list_id: l.id, title: l.title, emoji: l.emoji, occasion: l.occasion, event_date: l.event_date,
    for: { profile_id: l.profile_id, name: l.profile_name }, role: role(user, l), wish_count: l.item_count ?? 0,
    url: `${origin}/lists/${l.id}`,
  };
}

// GET /api/v1/lists: every list this person can see, upcoming events first.
export function apiLists(user: User, origin: string): ApiResult {
  const today = localToday();
  const lists = visibleLists(user.id)
    .map((l) => summary(user, l, origin))
    .sort((a, b) => {
      const up = (d: string | null) => (d && d >= today ? 0 : d ? 2 : 1);
      return up(a.event_date) - up(b.event_date) || (a.event_date ?? "").localeCompare(b.event_date ?? "") || a.title.localeCompare(b.title);
    });
  return { status: 200, body: { lists } };
}

type Claim = { status: "open" | "claimed_by_you" | "claimed" | "bought"; claimed_by: string | null; bought: number; still_needed: number; shares: { name: string; quantity: number; you: boolean }[] };

function wishOut(it: Item, origin: string, listId: number, claim?: Claim) {
  return {
    id: it.id, title: it.title, url: it.url || null, store: it.store || null,
    price_cents: it.price_cents, image_url: it.image_url ? (it.image_url.startsWith("/") ? origin + it.image_url : it.image_url) : null,
    notes: it.notes || null, category: it.category, kind: it.kind, size: it.size || null, color: it.color || null, variant: it.variant || null,
    quantity: it.quantity, priority: it.priority, must_have: !!it.must_have, rank: it.rank,
    needs_approval: !!it.needs_approval, surprise: !!it.surprise,
    link: `${origin}/lists/${listId}#item-${it.id}`,
    ...(claim ? { claim } : {}),
  };
}

function boughtByItem(ids: number[]): Map<number, number> {
  const m = new Map<number, number>();
  if (!ids.length) return m;
  for (const r of all<{ item_id: number; q: number }>(
    `SELECT item_id, SUM(quantity) AS q FROM purchases WHERE item_id IN (${ids.map(() => "?").join(",")}) AND status != 'rejected' GROUP BY item_id`,
    ...ids,
  )) m.set(r.item_id, r.q);
  return m;
}

function claimOf(it: Item, user: User, bought: number, shares = sharesOf(it.id)): Claim {
  const status: Claim["status"] = it.purchased ? "bought" : it.claimed_by === user.id ? "claimed_by_you" : it.claimed_by ? "claimed" : "open";
  const open = it.claimed_by ? 0 : openQty(it, undefined, shares, bought);
  return {
    status: status === "open" && shares.length && open === 0 ? (shares.some((s) => s.user_id === user.id) ? "claimed_by_you" : "claimed") : status,
    claimed_by: it.claimed_by && it.claimed_by !== user.id ? it.claimed_name ?? "Someone" : null,
    bought,
    still_needed: it.purchased ? 0 : open,
    shares: shares.map((s) => ({ name: s.user_name, quantity: s.quantity, you: s.user_id === user.id })),
  };
}

// GET /api/v1/lists/{id}: one list with its wishes, as this person would see it in Wishes.
export function apiList(user: User, listId: number, origin: string): ApiResult {
  const list = getList(listId);
  if (!list || listAccess(user, list) === "none") return fail(404, "No list with that id that this key can see.");
  const r = role(user, list);
  const profile = listProfile(list.profile_id);
  const about = profile
    ? { age: profile.age ?? null, likes: profile.likes || null, dislikes: profile.dislikes || null, sizes: JSON.parse(profile.sizes || "{}"), notes: profile.gift_notes || null }
    : null;
  let wishes;
  if (r === "mine") {
    // Their own list: no claims, no purchases, no surprises.
    wishes = all<Item>("SELECT * FROM items WHERE list_id = ? AND archived_at IS NULL AND surprise = 0 ORDER BY rank IS NULL, rank, must_have DESC, priority DESC, created_at DESC", list.id)
      .map((it) => wishOut(it, origin, list.id));
  } else {
    const items = shopItems(user, list);
    const pending = r === "manager"
      ? all<Item>("SELECT * FROM items WHERE list_id = ? AND archived_at IS NULL AND needs_approval = 1", list.id)
      : [];
    const ids = [...items, ...pending].map((i) => i.id);
    const bought = boughtByItem(ids);
    const split = sharesFor(ids);
    wishes = [...items, ...pending].map((it) => wishOut(it, origin, list.id, claimOf(it, user, bought.get(it.id) ?? 0, split.get(it.id) ?? [])));
  }
  return {
    status: 200,
    body: { list: { ...summary(user, list, origin), description: list.description || null, about }, wishes },
  };
}

// GET /api/v1/search?q=: wishes on every list this person can see.
export function apiSearch(user: User, q: string, origin: string): ApiResult {
  const query = q.trim().slice(0, 100);
  if (!query) return fail(400, "Say what to look for: ?q=lego");
  const { groups, total } = searchAllLists(user.id, query);
  const hits = groups.flatMap((g) => g.hits.map(({ item, list }) => {
    const forMe = isRecipient(user.id, list) || sharedWithUser(item.id, user.id);
    const claim = forMe ? undefined : claimOf(item, user, boughtByItem([item.id]).get(item.id) ?? 0);
    return { ...wishOut(item, origin, list.id, claim), list_id: list.id, list_title: list.title, for: list.profile_name };
  }));
  return { status: 200, body: { total, wishes: hits } };
}

// A wish this shopper may claim or buy: on a list they can see, not for them, not a hidden surprise.
function shoppable(user: User, itemId: number): { item: Item; list: ListWithOwner } | ApiResult {
  const item = get<Item>("SELECT * FROM items WHERE id = ? AND archived_at IS NULL", itemId);
  const list = item && getList(item.list_id);
  if (!item || !list || listAccess(user, list) === "none") return fail(404, "No wish with that id that this key can see.");
  if (isRecipient(user.id, list) || sharedWithUser(item.id, user.id)) {
    if (item.surprise) return fail(404, "No wish with that id that this key can see.");
    return fail(403, "That wish is for you, so you can't claim or buy it here.");
  }
  if (item.needs_approval) return fail(409, "That wish is still waiting for a grown-up's OK.");
  return { item, list };
}

// POST /api/v1/wishes/{id}/claim  { "action": "claim" | "unclaim", "quantity"?: n }
// With a quantity, on a wish that asks for more than one, claims that many ("I'll get some").
export function apiClaim(user: User, itemId: number, body: unknown, origin: string): ApiResult {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const s = shoppable(user, itemId);
  if (!("item" in s)) return s;
  const { item, list } = s;
  const action = b.action === "unclaim" ? "unclaim" : "claim";
  const done = () => {
    const now = get<Item>("SELECT * FROM items WHERE id = ?", item.id)!;
    return { status: 200, body: { wish: wishOut(now, origin, list.id, claimOf(now, user, boughtByItem([now.id]).get(now.id) ?? 0)) } };
  };
  if (item.kind === "fund") return fail(409, "Money funds take pledges in Wishes, not claims.");
  if (typeof b.quantity === "number") {
    if (!canSplit(item) && !sharesOf(item.id).length) return fail(409, "Only an unclaimed wish that asks for more than one can be split.");
    const r = setShare(item, user, action === "unclaim" ? 0 : b.quantity);
    return r.ok ? done() : fail(409, r.error);
  }
  if (action === "unclaim") {
    run("DELETE FROM claim_shares WHERE item_id = ? AND user_id = ?", item.id, user.id);
    if (item.claimed_by === user.id) run("UPDATE items SET claimed_by = NULL, claimed_name = NULL, claimed_at = NULL, claim_nudged_at = NULL WHERE id = ?", item.id);
    return done();
  }
  if (item.purchased) return fail(409, "That one's already been bought.");
  if (item.claimed_by === user.id) return done();
  if (sharesOf(item.id).some((x) => x.user_id !== user.id)) return fail(409, "Others are each getting some of it. Send a quantity to take part.");
  const r = run(
    "UPDATE items SET claimed_by = ?, claimed_name = ?, claimed_at = unixepoch(), claim_nudged_at = NULL WHERE id = ? AND claimed_by IS NULL",
    user.id, user.name, item.id,
  );
  if (!Number(r.changes)) return fail(409, `${get<Item>("SELECT * FROM items WHERE id = ?", item.id)?.claimed_name ?? "Someone"} is already getting it.`);
  run("DELETE FROM claim_shares WHERE item_id = ? AND user_id = ?", item.id, user.id);
  return done();
}

// POST /api/v1/wishes/{id}/bought  { "quantity"?, "price_cents"?, "store"?, "note"? }
export function apiBought(user: User, itemId: number, body: unknown, origin: string): ApiResult {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const s = shoppable(user, itemId);
  if (!("item" in s)) return s;
  const { item, list } = s;
  if (item.kind === "fund") return fail(409, "Money funds take pledges in Wishes, not purchases.");
  if (isRepeatPurchase(item, user.id)) return fail(409, "You already marked that bought.");
  const manager = isManager(user.id, list);
  const pending = !!list.review_purchases && !manager;
  const qty = typeof b.quantity === "number" ? Math.min(99, Math.max(1, Math.round(b.quantity))) : 1;
  const price = typeof b.price_cents === "number" && Number.isInteger(b.price_cents) && b.price_cents > 0 && b.price_cents < 100_000_000 ? b.price_cents : item.price_cents;
  const store = typeof b.store === "string" && b.store.trim() ? b.store.trim().slice(0, 80) : item.store;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 300) : "";
  run(
    "INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name, quantity, price_cents, store, note, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    item.id, list.id, item.title, user.id, user.name, qty, price, store, note, pending ? "pending" : "confirmed",
  );
  shareBought(item.id, user.id, qty);
  if (!sharesOf(item.id).some((x) => x.user_id !== user.id)) {
    run("UPDATE items SET claimed_by = ?, claimed_name = ?, claimed_at = unixepoch(), claim_nudged_at = NULL WHERE id = ? AND claimed_by IS NULL", user.id, user.name, item.id);
  }
  const got = get<{ q: number }>("SELECT COALESCE(SUM(quantity), 0) AS q FROM purchases WHERE item_id = ? AND status != 'rejected'", item.id)!.q;
  run("UPDATE items SET purchased = ? WHERE id = ?", got >= item.quantity ? 1 : 0, item.id);
  award(user.id, "first_gift");
  if (pending) {
    for (const uid of listManagers(list)) {
      if (!isRecipient(uid, list)) notify(uid, "purchase", `${user.name} bought ${item.title}. Please review it.`, `/lists/${list.id}/purchases`);
    }
  }
  const now = get<Item>("SELECT * FROM items WHERE id = ?", item.id)!;
  return { status: 201, body: { pending_review: pending, wish: wishOut(now, origin, list.id, claimOf(now, user, got)) } };
}
