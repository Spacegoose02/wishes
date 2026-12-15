import "server-only";
import { all } from "./db";
import { getList, listAccess } from "./access";
import { sharersOf } from "./sharedwishes";
import { splitAmong, type Share, type Sharer } from "./split";
import type { User } from "./types";
import type { ClaimRow } from "./shopviews";

// Co-parents: two grown-ups running the same kids' lists see those kids as one household.
// A kid is a profile without its own login that the user owns, or that has a list the user
// co-owns. Its parents are the profile's owner plus everyone who co-owns one of its lists.
// Claims and purchases on a kid's lists are already shown to the people who manage them on
// the list itself; these helpers just gather them across every list and every parent.

export type Kid = { id: number; name: string; avatar: string; parents: { id: number; name: string }[] };

export function managedKids(userId: number): Kid[] {
  const kids = all<{ id: number; name: string; avatar: string }>(
    `SELECT p.id, p.name, p.avatar FROM profiles p
     WHERE p.is_primary = 0 AND p.linked_user_id IS NULL
       AND (p.user_id = ? OR EXISTS (SELECT 1 FROM lists l JOIN list_owners o ON o.list_id = l.id WHERE l.profile_id = p.id AND o.user_id = ?))
     ORDER BY p.name`,
    userId, userId,
  );
  if (!kids.length) return [];
  const marks = kids.map(() => "?").join(",");
  const rows = all<{ profile_id: number; id: number; name: string }>(
    `SELECT p.id AS profile_id, u.id, u.name FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.id IN (${marks})
     UNION
     SELECT l.profile_id, u.id, u.name FROM lists l JOIN list_owners o ON o.list_id = l.id JOIN users u ON u.id = o.user_id
     WHERE l.profile_id IN (${marks})
     ORDER BY 1, 3`,
    ...kids.map((k) => k.id), ...kids.map((k) => k.id),
  );
  return kids.map((k) => ({ ...k, parents: rows.filter((r) => r.profile_id === k.id).map(({ id, name }) => ({ id, name })) }));
}

// Everyone else who parents at least one of the same kids.
export function coParents(userId: number, kids = managedKids(userId)): { id: number; name: string }[] {
  const out = new Map<number, string>();
  for (const k of kids) for (const p of k.parents) if (p.id !== userId) out.set(p.id, p.name);
  return [...out].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export type KidClaim = ClaimRow & { buyer_id: number | null; buyer_name: string; created_at: number };

// Every claim and purchase on the user's kids' lists, by anyone: still to buy (claimed, not
// bought yet) and bought (with where each gift is at). Only lists the user can open count.
// Given gifts only show from `since` on (the start of this year unless told otherwise).
export function kidsClaims(user: User, kids = managedKids(user.id), now = new Date()): KidClaim[] {
  if (!kids.length) return [];
  const lists = all<{ id: number }>(`SELECT id FROM lists WHERE profile_id IN (${kids.map(() => "?").join(",")})`, ...kids.map((k) => k.id))
    .map((r) => r.id)
    .filter((id) => {
      const l = getList(id);
      return !!l && listAccess(user, l) !== "none";
    });
  if (!lists.length) return [];
  const lm = lists.map(() => "?").join(",");
  // Wishes on those lists, plus siblings' wishes shared into them.
  const onLists = `(i.list_id IN (${lm}) OR i.id IN (SELECT item_id FROM item_shares WHERE list_id IN (${lm})))`;
  const yearStart = Math.floor(Date.UTC(now.getFullYear(), 0, 1) / 1000);
  const todo = all<Omit<KidClaim, "key" | "status" | "pending" | "purchase_id" | "tracking" | "carrier" | "expected_at" | "hiding_spot">>(
    `SELECT i.id AS item_id, i.list_id, i.title, i.url, i.image_url, i.price_cents, i.quantity, i.store,
            l.title AS list_title, l.emoji AS list_emoji, l.event_date, p.id AS for_profile_id, p.name AS for_name,
            p.avatar AS for_avatar, i.claimed_by AS buyer_id, COALESCE(u.name, i.claimed_name, 'Someone') AS buyer_name,
            i.created_at
     FROM items i JOIN lists l ON l.id = i.list_id JOIN profiles p ON p.id = l.profile_id
     LEFT JOIN users u ON u.id = i.claimed_by
     WHERE ${onLists} AND i.claimed_by IS NOT NULL AND i.purchased = 0 AND i.needs_approval = 0 AND i.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM purchases pu WHERE pu.item_id = i.id AND pu.buyer_user_id = i.claimed_by AND pu.status != 'rejected')
     ORDER BY l.event_date IS NULL, l.event_date, p.name, i.title`,
    ...lists, ...lists,
  ).map((r) => ({
    ...r, key: `i${r.item_id}`, status: "tobuy" as const, pending: false, purchase_id: null,
    tracking: "", carrier: "", expected_at: null, hiding_spot: "",
  }));
  const bought = all<Omit<KidClaim, "key" | "pending"> & { pstatus: string }>(
    `SELECT pu.item_id, pu.id AS purchase_id, pu.list_id, pu.item_title AS title, COALESCE(i.url, '') AS url,
            COALESCE(i.image_url, '') AS image_url, pu.price_cents, pu.quantity, pu.store, l.title AS list_title,
            l.emoji AS list_emoji, l.event_date, p.id AS for_profile_id, p.name AS for_name, p.avatar AS for_avatar,
            pu.stage AS status, pu.status AS pstatus, pu.tracking, pu.carrier, pu.expected_at, pu.hiding_spot,
            pu.buyer_user_id AS buyer_id, COALESCE(NULLIF(pu.buyer_name, ''), 'Someone') AS buyer_name, pu.created_at
     FROM purchases pu JOIN lists l ON l.id = pu.list_id JOIN profiles p ON p.id = l.profile_id
     LEFT JOIN items i ON i.id = pu.item_id
     WHERE (pu.list_id IN (${lm}) OR pu.item_id IN (SELECT item_id FROM item_shares WHERE list_id IN (${lm})))
       AND pu.status != 'rejected' AND (pu.stage != 'given' OR pu.created_at >= ?)
     ORDER BY l.event_date IS NULL, l.event_date, p.name, pu.created_at`,
    ...lists, ...lists, yearStart,
  ).map(({ pstatus, ...r }) => ({ ...r, key: `p${r.purchase_id}`, pending: pstatus === "pending" }));
  const rows: KidClaim[] = [...todo, ...bought];
  const shares = sharersOf(rows.flatMap((r) => (r.item_id ? [r.item_id] : [])), user.id);
  // A wish that's (also) for the viewer themselves stays a secret from them.
  return rows
    .filter((r) => !(r.item_id && shares.get(r.item_id)?.some((s) => s.self)))
    .map((r) => (r.item_id && shares.has(r.item_id) ? { ...r, people: shares.get(r.item_id) } : r));
}

// Each kid's share of a claim (shared wishes split evenly), keeping only the user's kids.
export function kidShares(r: ClaimRow, kidIds: Set<number>): Share[] {
  const home: Sharer = { profile_id: r.for_profile_id, name: r.for_name, avatar: r.for_avatar, list_id: r.list_id, occasion: "" };
  return splitAmong((r.price_cents ?? 0) * r.quantity, home, r.people).filter((s) => !s.self && kidIds.has(s.profile_id));
}

export type KidTotal = {
  kid: Kid;
  spent_cents: number;
  planned_cents: number;
  gifts: number;
  // Per person who claimed or bought, the parents first.
  by: { id: number | null; name: string; parent: boolean; spent_cents: number; planned_cents: number; gifts: number }[];
};

// Per kid: what everyone has bought and claimed for them, and who. With `year`, purchases
// only count when made that year (claims still to buy always count).
export function kidTotals(kids: Kid[], rows: KidClaim[], year?: number): KidTotal[] {
  const ids = new Set(kids.map((k) => k.id));
  const inYear = (r: KidClaim) => r.status === "tobuy" || !year || new Date(r.created_at * 1000).getUTCFullYear() === year;
  return kids.map((kid) => {
    const parents = new Set(kid.parents.map((p) => p.id));
    const by = new Map<string, KidTotal["by"][number]>();
    let spent = 0, planned = 0, gifts = 0;
    for (const r of rows.filter(inYear)) {
      const share = kidShares(r, ids).find((s) => s.profile_id === kid.id);
      if (!share) continue;
      const key = r.buyer_id ? `u${r.buyer_id}` : `n${r.buyer_name}`;
      const who = by.get(key) ?? { id: r.buyer_id, name: r.buyer_name, parent: !!r.buyer_id && parents.has(r.buyer_id), spent_cents: 0, planned_cents: 0, gifts: 0 };
      if (r.status === "tobuy") { who.planned_cents += share.cents; planned += share.cents; }
      else { who.spent_cents += share.cents; spent += share.cents; }
      who.gifts += 1;
      gifts += 1;
      by.set(key, who);
    }
    const people = [...by.values()].sort((a, b) => Number(b.parent) - Number(a.parent) || (b.spent_cents + b.planned_cents) - (a.spent_cents + a.planned_cents) || a.name.localeCompare(b.name));
    return { kid, spent_cents: spent, planned_cents: planned, gifts, by: people };
  });
}
