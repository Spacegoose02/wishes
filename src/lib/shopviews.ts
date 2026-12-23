import "server-only";
import { all } from "./db";
import { getList, isRecipient, listAccess, myLists, sharedWithMe, type ListWithOwner } from "./access";
import { isForUser, sharedInto, sharePeople, sharersOf, type SharePerson } from "./sharedwishes";
import { budgetsFor, spendByPerson, toBuy, toBuyShares, type ToBuy } from "./shopping";
import { shareFor, splitAmong, type Share, type Sharer } from "./split";
import { compareRank } from "./wishes";
import { storeFromHost } from "./scrape/stores";
import type { Item, User } from "./types";
import { openQty, sharesFor } from "./claimshares";

// Shopping views: different ways to look at someone's list (or several) while buying for them.
// None of this is ever shown to the person a wish is for: the list's own person can't open
// these views, and a sibling's shared wish that's (also) for the viewer is left out entirely.

export type ShopState = "open" | "mine" | "taken" | "bought";

export type ShopItem = Item & {
  people?: SharePerson[];
  state: ShopState;
  bought_qty: number;
  // How many of those this shopper bought, and who else bought the rest.
  mine_qty: number;
  bought_by: string[];
  // The wish lives on a sibling's list and is shared into this one.
  from?: number;
};

// `split` is how a wish shared out between shoppers stands: whether this shopper has a share,
// and how many nobody has taken yet. Fully covered by shares counts as claimed.
export function shopState(it: Pick<Item, "claimed_by" | "purchased">, userId: number, split?: { mine: boolean; open: number }): ShopState {
  if (it.purchased) return "bought";
  if (it.claimed_by === userId) return "mine";
  if (it.claimed_by) return "taken";
  if (split?.mine) return "mine";
  if (split && split.open <= 0) return "taken";
  return "open";
}

// Can this viewer use the shopping views on this list? Not the list's own person.
export function canShop(user: User, list: ListWithOwner): boolean {
  return listAccess(user, list) !== "none" && !isRecipient(user.id, list);
}

// Everything a shopper can buy from on one list: its own active wishes plus siblings' shared
// wishes, minus anything still waiting for approval and anything that's (also) for the viewer.
export function shopItems(user: User, list: ListWithOwner): ShopItem[] {
  if (!canShop(user, list)) return [];
  const own = all<Item>("SELECT * FROM items WHERE list_id = ? AND archived_at IS NULL AND needs_approval = 0", list.id);
  const shared = sharedInto(list.id).filter((i) => !i.needs_approval);
  const items = [...own, ...shared];
  const shares = sharePeople(items.map((i) => i.id));
  const ids = items.map((i) => i.id);
  const bought = new Map<number, { qty: number; mine: number; others: string[] }>();
  if (ids.length) {
    for (const r of all<{ item_id: number; buyer_user_id: number | null; buyer_name: string; qty: number }>(
      `SELECT item_id, buyer_user_id, buyer_name, SUM(quantity) AS qty FROM purchases
       WHERE item_id IN (${ids.map(() => "?").join(",")}) AND status != 'rejected' GROUP BY item_id, buyer_user_id, buyer_name`,
      ...ids,
    )) {
      const b = bought.get(r.item_id) ?? { qty: 0, mine: 0, others: [] };
      b.qty += r.qty;
      if (r.buyer_user_id === user.id) b.mine += r.qty;
      else if (!b.others.includes(r.buyer_name || "Someone")) b.others.push(r.buyer_name || "Someone");
      bought.set(r.item_id, b);
    }
  }
  const split = sharesFor(ids);
  const splitOf = (i: Item) => {
    const sh = split.get(i.id);
    if (!sh?.length) return undefined;
    return { mine: sh.some((x) => x.user_id === user.id), open: openQty(i, undefined, sh, bought.get(i.id)?.qty ?? 0) };
  };
  return items
    .filter((i) => !isForUser(shares.get(i.id), user.id))
    .map((i) => ({
      ...i,
      people: shares.get(i.id),
      state: shopState(i, user.id, splitOf(i)),
      bought_qty: bought.get(i.id)?.qty ?? 0,
      mine_qty: bought.get(i.id)?.mine ?? 0,
      bought_by: bought.get(i.id)?.others ?? [],
      from: i.list_id === list.id ? undefined : list.id,
    }));
}

// Bought wishes split by who paid: the shopper's own gifts, and everyone else's.
export const boughtByMe = (i: Pick<ShopItem, "state" | "mine_qty">) => i.state === "bought" && i.mine_qty > 0;
export const boughtByOthers = (i: Pick<ShopItem, "state" | "mine_qty">) => i.state === "bought" && i.mine_qty === 0;

// Shopping mode: what's still up for grabs first (most wanted at the top), then what you're
// getting, then what others are getting, then what's already bought.
const STATE_ORDER: Record<ShopState, number> = { open: 0, mine: 1, taken: 2, bought: 3 };
export function shoppingOrder<T extends Pick<ShopItem, "state" | "rank" | "must_have" | "priority" | "created_at">>(items: T[]): T[] {
  return [...items].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || compareRank(a, b));
}

// Priority first: must-haves, then by how much they want it, in the list's own ranking.
export const PRIORITY_GROUPS = [
  { id: "must", label: "⭐ Must-haves", test: (i: Pick<Item, "must_have" | "priority">) => !!i.must_have },
  { id: "3", label: "★★★ Wants it most", test: (i: Pick<Item, "must_have" | "priority">) => !i.must_have && i.priority >= 3 },
  { id: "2", label: "★★ Really wants it", test: (i: Pick<Item, "must_have" | "priority">) => !i.must_have && i.priority === 2 },
  { id: "1", label: "★ Would be nice", test: (i: Pick<Item, "must_have" | "priority">) => !i.must_have && i.priority <= 1 },
] as const;

export function byPriority<T extends Pick<Item, "rank" | "must_have" | "priority" | "created_at">>(items: T[]) {
  const sorted = [...items].sort(compareRank);
  return PRIORITY_GROUPS.map((g) => ({ id: g.id, label: g.label, items: sorted.filter(g.test) })).filter((g) => g.items.length);
}

// The store a wish is bought from: what the wish says, or the link's site, or nowhere in particular.
export const NO_STORE = "No store or link";
export function storeOf(it: Pick<Item, "store" | "url">): string {
  if (it.store.trim()) return it.store.trim();
  try {
    if (it.url) return storeFromHost(new URL(it.url).hostname).name;
  } catch {
    /* not a real link */
  }
  return NO_STORE;
}

export type Group<T> = { key: string; label: string; items: T[]; openCount: number; openCents: number };

const lineCents = (i: Pick<Item, "price_cents" | "quantity">) => (i.price_cents ?? 0) * Math.max(1, i.quantity);

function group<T extends Pick<ShopItem, "state" | "price_cents" | "quantity">>(key: string, label: string, items: T[]): Group<T> {
  const open = items.filter((i) => i.state === "open");
  return { key, label, items, openCount: open.length, openCents: open.reduce((s, i) => s + lineCents(i), 0) };
}

// By store: one cart at a time. Stores with the most still to buy come first; "no store" last.
export function byStore<T extends Pick<ShopItem, "state" | "price_cents" | "quantity" | "store" | "url" | "rank" | "must_have" | "priority" | "created_at">>(items: T[]): Group<T>[] {
  const m = new Map<string, { label: string; items: T[] }>();
  for (const it of items) {
    const label = storeOf(it);
    const key = label.toLowerCase();
    if (!m.has(key)) m.set(key, { label, items: [] });
    m.get(key)!.items.push(it);
  }
  return [...m.entries()]
    .map(([k, v]) => group(k, v.label, shoppingOrder(v.items)))
    .sort((a, b) => Number(a.label === NO_STORE) - Number(b.label === NO_STORE) || b.openCount - a.openCount || a.label.localeCompare(b.label));
}

// By budget: price bands, cheapest first. Wishes with no price go last.
export const PRICE_BANDS = [
  { id: "u25", min: 0, max: 2500 },
  { id: "25-50", min: 2500, max: 5000 },
  { id: "50-100", min: 5000, max: 10000 },
  { id: "100+", min: 10000, max: Infinity },
] as const;

export type BandId = (typeof PRICE_BANDS)[number]["id"] | "none";

export function bandOf(priceCents: number | null): BandId {
  if (!priceCents) return "none";
  return PRICE_BANDS.find((b) => priceCents >= b.min && priceCents < b.max)!.id;
}

export function byBudget<T extends Pick<ShopItem, "state" | "price_cents" | "quantity" | "rank" | "must_have" | "priority" | "created_at">>(items: T[], label: (b: BandId) => string): Group<T>[] {
  const order: BandId[] = [...PRICE_BANDS.map((b) => b.id), "none"];
  return order
    .map((id) => {
      const inBand = items.filter((i) => bandOf(i.price_cents) === id)
        .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || (a.price_cents ?? 0) - (b.price_cents ?? 0) || compareRank(a, b));
      return group(id, label(id), inBand);
    })
    .filter((g) => g.items.length);
}

// ---------- Across lists ----------

export type ClaimRow = {
  key: string;
  item_id: number | null;
  purchase_id: number | null;
  list_id: number;
  title: string;
  url: string;
  image_url: string;
  price_cents: number | null;
  quantity: number;
  store: string;
  list_title: string;
  list_emoji: string;
  event_date: string | null;
  for_profile_id: number;
  for_name: string;
  for_avatar: string;
  status: "tobuy" | "bought" | "arrived" | "wrapped" | "given";
  pending: boolean;
  // Shipping and hiding details for a bought gift (empty while it's still to buy).
  tracking: string;
  carrier: string;
  expected_at: string | null;
  hiding_spot: string;
  // A shared wish: the kids it's for, its own list's person first.
  people?: Sharer[];
};

// Which people a claim shows under, and each one's share of its cost.
export function claimShares(r: ClaimRow): Share[] {
  const home: Sharer = { profile_id: r.for_profile_id, name: r.for_name, avatar: r.for_avatar, list_id: r.list_id, occasion: "" };
  return splitAmong((r.price_cents ?? 0) * r.quantity, home, r.people).filter((s) => !s.self);
}

// My claims: everything the user has said they'll get, still to buy or already bought,
// with where each bought gift is at. Things they got for themselves are left out, and given
// gifts only show for the current year.
export function myClaims(user: User, now = new Date()): ClaimRow[] {
  const todo: ClaimRow[] = toBuy(user).map((r) => ({
    key: `i${r.id}`,
    item_id: r.id,
    purchase_id: null,
    list_id: r.list_id,
    title: r.title,
    url: r.url,
    image_url: r.image_url,
    price_cents: r.price_cents,
    quantity: r.quantity,
    store: r.store,
    list_title: r.list_title,
    list_emoji: r.list_emoji,
    event_date: r.event_date,
    for_profile_id: r.for_profile_id,
    for_name: r.for_name,
    for_avatar: r.for_avatar,
    status: "tobuy",
    pending: false,
    tracking: "",
    carrier: "",
    expected_at: null,
    hiding_spot: "",
    people: r.people,
  }));
  const yearStart = Math.floor(Date.UTC(now.getFullYear(), 0, 1) / 1000);
  const bought = all<Omit<ClaimRow, "key" | "pending"> & { pstatus: string }>(
    `SELECT pu.item_id, pu.id AS purchase_id, pu.list_id, pu.item_title AS title, COALESCE(i.url, '') AS url,
            COALESCE(i.image_url, '') AS image_url, pu.price_cents, pu.quantity, pu.store, l.title AS list_title,
            l.emoji AS list_emoji, l.event_date, p.id AS for_profile_id, p.name AS for_name, p.avatar AS for_avatar,
            pu.stage AS status, pu.status AS pstatus, pu.tracking, pu.carrier, pu.expected_at, pu.hiding_spot
     FROM purchases pu JOIN lists l ON l.id = pu.list_id JOIN profiles p ON p.id = l.profile_id
     LEFT JOIN items i ON i.id = pu.item_id
     WHERE pu.buyer_user_id = ? AND pu.status != 'rejected' AND NOT (p.is_primary = 1 AND p.user_id = ?)
       AND (pu.stage != 'given' OR pu.created_at >= ?)
     ORDER BY l.event_date IS NULL, l.event_date, p.name, pu.created_at`,
    user.id, user.id, yearStart,
  ).map(({ pstatus, ...r }) => ({ ...r, key: `p${r.purchase_id}`, pending: pstatus === "pending" }));
  const shares = sharersOf(bought.flatMap((r) => (r.item_id ? [r.item_id] : [])), user.id);
  return [...todo, ...bought.map((r) => (r.item_id && shares.has(r.item_id) ? { ...r, people: shares.get(r.item_id) } : r))];
}

export type PlanRow = {
  profile_id: number;
  name: string;
  avatar: string;
  budget_cents: number | null;
  spent_cents: number;
  planned_cents: number;
  left_cents: number | null;
  over: boolean;
  gifts: number;
  // Claimed gifts for this person, with their share of each (all of it unless it's a shared wish).
  planned: (ToBuy & { share: Share })[];
};

// Gift planner: one row per person, with their budget for the year (the all-occasions budget,
// or the occasion budgets added up), what's been spent, what's claimed but not bought yet,
// and what's left once the claimed gifts are bought.
export function giftPlan(user: User, year: number, people: { id: number; name: string; avatar: string }[]): PlanRow[] {
  const budgets = budgetsFor(user.id, year);
  const spend = spendByPerson(user.id, year);
  // A shared wish counts an even share against each kid it's for.
  const todo = toBuy(user).flatMap((t) => toBuyShares(t).map((share) => ({ ...t, share })));
  const ids = new Set([...people.map((p) => p.id), ...spend.map((s) => s.profile_id), ...todo.map((t) => t.share.profile_id)]);
  const who = new Map<number, { name: string; avatar: string }>();
  for (const p of people) who.set(p.id, p);
  for (const s of spend) who.set(s.profile_id, { name: s.name, avatar: s.avatar });
  for (const t of todo) if (!who.has(t.share.profile_id)) who.set(t.share.profile_id, { name: t.share.name, avatar: t.share.avatar });
  return [...ids]
    .map((id) => {
      const mine = budgets.filter((b) => b.profile_id === id);
      const all = mine.find((b) => !b.occasion);
      const budget = all ? all.amount_cents : mine.length ? mine.reduce((s, b) => s + b.amount_cents, 0) : null;
      const s = spend.find((x) => x.profile_id === id);
      const planned = todo.filter((t) => t.share.profile_id === id);
      const spent = s?.spent_cents ?? 0;
      const plannedCents = planned.reduce((sum, t) => sum + t.share.cents, 0);
      const left = budget === null ? null : budget - spent - plannedCents;
      return {
        profile_id: id,
        name: who.get(id)!.name,
        avatar: who.get(id)!.avatar,
        budget_cents: budget,
        spent_cents: spent,
        planned_cents: plannedCents,
        left_cents: left,
        over: left !== null && left < 0,
        gifts: (s?.gifts ?? 0) + planned.length,
        planned,
      };
    })
    // People with something going on first, then the rest by name.
    .sort((a, b) => Number(!(a.gifts || a.budget_cents)) - Number(!(b.gifts || b.budget_cents)) || a.name.localeCompare(b.name));
}

// Compare siblings: lists the user can shop from, side by side (two or more at once).
export function comparableLists(user: User): ListWithOwner[] {
  const seen = new Set<number>();
  return [...myLists(user.id), ...sharedWithMe(user.id)].filter((l) => {
    if (seen.has(l.id) || isRecipient(user.id, l)) return false;
    seen.add(l.id);
    return true;
  });
}

// A good first pair: two different people's lists from the same household (siblings),
// preferring the same occasion, then the soonest event.
export function defaultPair(lists: ListWithOwner[]): [ListWithOwner, ListWithOwner] | undefined {
  const pairs: [ListWithOwner, ListWithOwner, number][] = [];
  for (let i = 0; i < lists.length; i++) {
    for (let j = i + 1; j < lists.length; j++) {
      const [a, b] = [lists[i], lists[j]];
      if (a.profile_id === b.profile_id) continue;
      let score = 0;
      if (a.owner_user_id === b.owner_user_id) score += 4;
      if (a.occasion && a.occasion.toLowerCase() === b.occasion.toLowerCase()) score += 2;
      if (a.event_date && a.event_date === b.event_date) score += 1;
      pairs.push([a, b, score]);
    }
  }
  pairs.sort((x, y) => y[2] - x[2]);
  return pairs[0] ? [pairs[0][0], pairs[0][1]] : undefined;
}

// The most lists the compare page shows at once.
export const MAX_COMPARE = 6;

// A good first group: the best pair, plus the rest of that household's kids (one list each),
// preferring the same occasion, then the same event date.
export function defaultGroup(lists: ListWithOwner[]): ListWithOwner[] {
  const pair = defaultPair(lists);
  if (!pair) return [];
  const [a] = pair;
  if (a.owner_user_id !== pair[1].owner_user_id) return pair;
  const score = (l: ListWithOwner) =>
    (a.occasion && l.occasion.toLowerCase() === a.occasion.toLowerCase() ? 2 : 0) + (a.event_date && l.event_date === a.event_date ? 1 : 0);
  const group = [...pair];
  const people = new Set(group.map((l) => l.profile_id));
  const rest = lists.filter((l) => l.owner_user_id === a.owner_user_id && !people.has(l.profile_id)).sort((x, y) => score(y) - score(x));
  for (const l of rest) {
    if (group.length >= MAX_COMPARE) break;
    if (people.has(l.profile_id)) continue;
    people.add(l.profile_id);
    group.push(l);
  }
  return group;
}

// Wishes that show on more than one of the compared lists (shared wishes): for each one,
// the other people it's also for, so each column can say who else it covers.
export function alsoOn(sides: { list: Pick<ListWithOwner, "id" | "profile_name">; items: Pick<ShopItem, "id">[] }[]): Map<number, Map<number, string[]>> {
  const where = new Map<number, number[]>();
  sides.forEach((s, i) => s.items.forEach((it) => where.set(it.id, [...(where.get(it.id) ?? []), i])));
  const out = new Map<number, Map<number, string[]>>();
  for (const [itemId, at] of where) {
    if (at.length < 2) continue;
    out.set(itemId, new Map(at.map((i) => [sides[i].list.id, at.filter((j) => j !== i).map((j) => sides[j].list.profile_name)])));
  }
  return out;
}

export type SideStats = {
  wishes: number;
  open: number;
  covered: number; // claimed or bought, by anyone
  coveredCents: number;
  mineCount: number;
  mineCents: number; // what this shopper has claimed or bought
  sharedCount: number;
};

// One side of the comparison is one person: a shared wish only counts their share of it.
export function sideStats(items: ShopItem[], userId: number, myBoughtCents: number, profileId: number): SideStats {
  const covered = items.filter((i) => i.state !== "open");
  const mine = items.filter((i) => i.state === "mine");
  const cents = (i: ShopItem) => shareFor(lineCents(i), profileId, i.people);
  return {
    wishes: items.length,
    open: items.length - covered.length,
    covered: covered.length,
    coveredCents: covered.reduce((s, i) => s + cents(i), 0),
    mineCount: mine.length + items.filter((i) => i.state === "bought" && i.claimed_by === userId).length,
    mineCents: mine.reduce((s, i) => s + cents(i), 0) + myBoughtCents,
    sharedCount: items.filter((i) => i.people).length,
  };
}

// What this user has actually paid toward the wishes shown for one person, counting only
// that person's share of a shared wish.
export function myBoughtCents(userId: number, items: Pick<ShopItem, "id" | "people">[], profileId: number): number {
  if (!items.length) return 0;
  const people = new Map(items.map((i) => [i.id, i.people]));
  return all<{ item_id: number; c: number }>(
    `SELECT item_id, COALESCE(SUM(COALESCE(price_cents, 0) * quantity), 0) AS c FROM purchases
     WHERE buyer_user_id = ? AND status != 'rejected' AND item_id IN (${items.map(() => "?").join(",")}) GROUP BY item_id`,
    userId, ...items.map((i) => i.id),
  ).reduce((sum, r) => sum + shareFor(r.c, profileId, people.get(r.item_id)), 0);
}

export function shoppableList(user: User, id: number): ListWithOwner | undefined {
  const l = getList(id);
  return l && canShop(user, l) ? l : undefined;
}
