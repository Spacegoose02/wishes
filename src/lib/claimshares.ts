import "server-only";
import { all, get, run, tx } from "./db";
import type { Item } from "./types";

// Splitting a wish that asks for more than one ("3 packs of cards") between shoppers: each says
// how many they'll get. A whole-wish claim ("I'll get it") and shares don't mix: once someone
// takes a share, the rest can only be taken as shares too, and a wish someone claimed whole
// can't be shared.

export type ClaimShare = { item_id: number; user_id: number; user_name: string; quantity: number };

export function sharesFor(itemIds: number[]): Map<number, ClaimShare[]> {
  const out = new Map<number, ClaimShare[]>();
  if (!itemIds.length) return out;
  for (const r of all<ClaimShare>(
    `SELECT item_id, user_id, user_name, quantity FROM claim_shares WHERE item_id IN (${itemIds.map(() => "?").join(",")}) ORDER BY created_at, user_id`,
    ...itemIds,
  )) {
    out.set(r.item_id, [...(out.get(r.item_id) ?? []), r]);
  }
  return out;
}

export const sharesOf = (itemId: number) => sharesFor([itemId]).get(itemId) ?? [];

function boughtQty(itemId: number): number {
  return get<{ q: number }>("SELECT COALESCE(SUM(quantity), 0) AS q FROM purchases WHERE item_id = ? AND status != 'rejected'", itemId)!.q;
}

// How many are still wanted and nobody has said they'll get (not counting `exceptUser`'s share).
export function openQty(item: Pick<Item, "id" | "quantity">, exceptUser?: number, shares = sharesOf(item.id), bought = boughtQty(item.id)): number {
  const taken = shares.filter((s) => s.user_id !== exceptUser).reduce((n, s) => n + s.quantity, 0);
  return Math.max(0, item.quantity - bought - taken);
}

export function canSplit(item: Pick<Item, "quantity" | "claimed_by" | "purchased" | "needs_approval" | "kind">): boolean {
  return item.quantity > 1 && !item.claimed_by && !item.purchased && !item.needs_approval && item.kind !== "fund";
}

export type ShareResult = { ok: true; quantity: number } | { ok: false; error: string };

// Set how many this shopper will get; 0 lets their share go.
export function setShare(item: Item, user: { id: number; name: string }, wanted: number): ShareResult {
  return tx(() => {
    const now = get<Item>("SELECT * FROM items WHERE id = ?", item.id);
    if (!now) return { ok: false, error: "That wish is gone." };
    const qty = Math.max(0, Math.floor(Number.isFinite(wanted) ? wanted : 0));
    if (qty === 0) {
      run("DELETE FROM claim_shares WHERE item_id = ? AND user_id = ?", item.id, user.id);
      return { ok: true, quantity: 0 };
    }
    if (!canSplit(now)) return { ok: false, error: now.claimed_by ? `${now.claimed_name ?? "Someone"} is already getting all of ${now.title}.` : "That wish can't be split." };
    const open = openQty(now, user.id);
    if (open <= 0) return { ok: false, error: `Everyone's already covered ${now.title}.` };
    const take = Math.min(qty, open);
    run(
      `INSERT INTO claim_shares (item_id, user_id, user_name, quantity) VALUES (?, ?, ?, ?)
       ON CONFLICT(item_id, user_id) DO UPDATE SET quantity = excluded.quantity, user_name = excluded.user_name`,
      item.id, user.id, user.name, take,
    );
    return { ok: true, quantity: take };
  });
}

// After a purchase, what that shopper bought comes off their share.
export function shareBought(itemId: number, userId: number, qty: number) {
  const s = get<{ quantity: number }>("SELECT quantity FROM claim_shares WHERE item_id = ? AND user_id = ?", itemId, userId);
  if (!s) return;
  if (s.quantity - qty > 0) run("UPDATE claim_shares SET quantity = ? WHERE item_id = ? AND user_id = ?", s.quantity - qty, itemId, userId);
  else run("DELETE FROM claim_shares WHERE item_id = ? AND user_id = ?", itemId, userId);
}

// "Grandma is getting 2, you're getting 1 (1 still needed)"
export function shareLine(shares: ClaimShare[], userId: number, open: number): string {
  const parts = shares.map((s) => (s.user_id === userId ? `you're getting ${s.quantity}` : `${s.user_name || "Someone"} is getting ${s.quantity}`));
  const text = parts.join(", ");
  const head = text.charAt(0).toUpperCase() + text.slice(1);
  return open > 0 ? `${head} (${open} still needed)` : head;
}
