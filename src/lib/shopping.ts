import "server-only";
import { all, get, run } from "./db";
import { familyProfiles, getList, listAccess, myProfiles } from "./access";
import { sharersOf } from "./sharedwishes";
import { splitAmong, type Share, type Sharer } from "./split";
import type { Item, User } from "./types";

// A giver's side of things: what they've promised to get, and what they've spent on whom.

export type ToBuy = {
  id: number;
  list_id: number;
  title: string;
  url: string;
  price_cents: number | null;
  quantity: number;
  list_title: string;
  list_emoji: string;
  event_date: string | null;
  for_name: string;
  for_avatar: string;
  for_profile_id: number;
  image_url: string;
  store: string;
  list_occasion: string;
  // A shared wish: the kids it's for (its own list's person first). Its cost is split between them.
  people?: Sharer[];
};

// A second "Mark bought" for a wish this buyer already bought in full: a repeat tap on a page that
// hadn't caught up yet, not a second gift. Someone else buying it too still counts.
export function isRepeatPurchase(item: Pick<Item, "id" | "quantity">, userId: number): boolean {
  const r = get<{ mine: number; total: number }>(
    `SELECT COALESCE(SUM(CASE WHEN buyer_user_id = ? THEN 1 ELSE 0 END), 0) AS mine, COALESCE(SUM(quantity), 0) AS total
     FROM purchases WHERE item_id = ? AND status != 'rejected'`,
    userId, item.id,
  )!;
  return r.mine > 0 && r.total >= Math.max(1, item.quantity);
}

// Claimed but not yet bought, soonest event first (no date last).
export function toBuy(user: User): ToBuy[] {
  const rows = all<ToBuy>(
    `SELECT i.id, i.list_id, i.title, i.url, i.price_cents, i.quantity, l.title AS list_title, l.emoji AS list_emoji,
            l.event_date, p.name AS for_name, p.avatar AS for_avatar, p.id AS for_profile_id, i.image_url, i.store,
            l.occasion AS list_occasion
     FROM items i JOIN lists l ON l.id = i.list_id JOIN profiles p ON p.id = l.profile_id
     WHERE i.claimed_by = ? AND i.purchased = 0 AND i.needs_approval = 0 AND i.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM purchases pu WHERE pu.item_id = i.id AND pu.buyer_user_id = ? AND pu.status != 'rejected')
     ORDER BY l.event_date IS NULL, l.event_date, p.name, i.title`,
    user.id, user.id,
  ).filter((r) => {
    // Lists they've since lost access to drop off.
    const l = getList(r.list_id);
    return !!l && listAccess(user, l) !== "none";
  });
  const shares = sharersOf(rows.map((r) => r.id), user.id);
  return rows.map((r) => (shares.has(r.id) ? { ...r, people: shares.get(r.id) } : r));
}

// Each person's share of a claimed gift: all of it, or an even split for a shared wish.
export function toBuyShares(r: ToBuy): Share[] {
  const home: Sharer = { profile_id: r.for_profile_id, name: r.for_name, avatar: r.for_avatar, list_id: r.list_id, occasion: r.list_occasion };
  return splitAmong((r.price_cents ?? 0) * r.quantity, home, r.people).filter((s) => !s.self);
}

// What's claimed but not bought yet for one person, with shared wishes split.
export function claimedFor(todo: ToBuy[], profileId: number): number {
  return todo.reduce((sum, r) => sum + (toBuyShares(r).find((s) => s.profile_id === profileId)?.cents ?? 0), 0);
}

const yearRange = (year: number) => [Math.floor(Date.UTC(year, 0, 1) / 1000), Math.floor(Date.UTC(year + 1, 0, 1) / 1000)];

export type Spend = { profile_id: number; name: string; avatar: string; spent_cents: number; gifts: number };

// Every purchase the user made in a time range, as one share per person it was for: a shared
// wish's cost is split evenly between the kids. Gifts for the user themselves are left out.
function purchaseShares(userId: number, from: number, to: number): (Share & { purchase_id: number })[] {
  const rows = all<{ purchase_id: number; item_id: number | null; list_id: number; profile_id: number; name: string; avatar: string; occasion: string; cents: number }>(
    `SELECT pu.id AS purchase_id, pu.item_id, pu.list_id, p.id AS profile_id, p.name, p.avatar, l.occasion,
            COALESCE(pu.price_cents, 0) * pu.quantity AS cents
     FROM purchases pu JOIN lists l ON l.id = pu.list_id JOIN profiles p ON p.id = l.profile_id
     WHERE pu.buyer_user_id = ? AND pu.status != 'rejected' AND NOT (p.is_primary = 1 AND p.user_id = ?)
       AND pu.created_at >= ? AND pu.created_at < ?
     ORDER BY pu.id`,
    userId, userId, from, to,
  );
  const shares = sharersOf(rows.flatMap((r) => (r.item_id ? [r.item_id] : [])), userId);
  return rows.flatMap(({ purchase_id, item_id, cents, ...home }) =>
    splitAmong(cents, home, item_id ? shares.get(item_id) : undefined).filter((s) => !s.self).map((s) => ({ ...s, purchase_id })),
  );
}

// What the user has spent per person, optionally only in one calendar year.
export function spendByPerson(userId: number, year?: number): Spend[] {
  const [from, to] = year ? yearRange(year) : [0, 2 ** 40];
  const by = new Map<number, Spend>();
  for (const s of purchaseShares(userId, from, to)) {
    const cur = by.get(s.profile_id) ?? { profile_id: s.profile_id, name: s.name, avatar: s.avatar, spent_cents: 0, gifts: 0 };
    cur.spent_cents += s.cents;
    cur.gifts += 1;
    by.set(s.profile_id, cur);
  }
  return [...by.values()].sort((a, b) => b.spent_cents - a.spent_cents || a.name.localeCompare(b.name));
}

export type Budget = {
  id: number;
  profile_id: number;
  name: string;
  avatar: string;
  occasion: string;
  amount_cents: number;
  spent_cents: number;
  left_cents: number;
  pct: number;
  over: boolean;
};

// Spent vs left for each budget the user set this year. An occasion budget only counts
// purchases on lists with that occasion; a blank one counts everything for that person.
// A shared wish counts its share against each kid, on that kid's own list's occasion.
export function budgetsFor(userId: number, year: number): Budget[] {
  const [from, to] = yearRange(year);
  const shares = purchaseShares(userId, from, to);
  return all<Omit<Budget, "spent_cents" | "left_cents" | "pct" | "over">>(
    `SELECT b.id, b.profile_id, p.name, p.avatar, b.occasion, b.amount_cents
     FROM budgets b JOIN profiles p ON p.id = b.profile_id
     WHERE b.user_id = ? AND b.year = ? ORDER BY p.name, b.occasion`,
    userId, year,
  ).map((b) => {
    const spent = shares
      .filter((s) => s.profile_id === b.profile_id && (!b.occasion || s.occasion.toLowerCase() === b.occasion.toLowerCase()))
      .reduce((sum, s) => sum + s.cents, 0);
    return {
      ...b,
      spent_cents: spent,
      left_cents: Math.max(0, b.amount_cents - spent),
      pct: b.amount_cents ? Math.min(100, Math.round((spent / b.amount_cents) * 100)) : 0,
      over: spent > b.amount_cents,
    };
  });
}

// People a user can set a budget for: their own profiles and their families' profiles.
export function budgetPeople(userId: number) {
  return [...myProfiles(userId), ...familyProfiles(userId)].filter((p) => !(p.user_id === userId && p.is_primary));
}

export function setBudget(userId: number, profileId: number, occasion: string, year: number, amountCents: number | null): boolean {
  if (!budgetPeople(userId).some((p) => p.id === profileId)) return false;
  const occ = occasion.trim().slice(0, 40);
  if (!amountCents) {
    run("DELETE FROM budgets WHERE user_id = ? AND profile_id = ? AND occasion = ? AND year = ?", userId, profileId, occ, year);
    return true;
  }
  run(
    `INSERT INTO budgets (user_id, profile_id, occasion, year, amount_cents) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, profile_id, occasion, year) DO UPDATE SET amount_cents = excluded.amount_cents`,
    userId, profileId, occ, year, amountCents,
  );
  return true;
}

// What's left to spend on someone for a given occasion: the occasion's own budget if set,
// otherwise their all-occasions budget. Undefined when no budget applies.
export function budgetLeft(userId: number, profileId: number, occasion: string, year: number): Budget | undefined {
  const mine = budgetsFor(userId, year).filter((b) => b.profile_id === profileId);
  return mine.find((b) => b.occasion && b.occasion.toLowerCase() === occasion.toLowerCase()) ?? mine.find((b) => !b.occasion);
}
