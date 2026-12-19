import "server-only";
import { all } from "./db";
import { getList, isManager, isRecipient, myLists, sharedWithMe, type ListWithOwner } from "./access";
import { sharedInto } from "./sharedwishes";
import { mySuggestion } from "./suggest";
import { compareRank } from "./wishes";
import type { Item } from "./types";

// One search box for every list the signed-in person can see: the ones they manage and the
// ones their families shared with them. It matches the same fields as a list's own
// "Search this list" box, and hides the same wishes that list page would hide.

export type SearchHit = { item: Item; list: ListWithOwner };
export type SearchGroup = { profile_id: number; name: string; avatar: string; mine: boolean; hits: SearchHit[] };

export function matchesQuery(it: Pick<Item, "title" | "store" | "notes" | "color" | "variant">, q: string): boolean {
  return `${it.title} ${it.store} ${it.notes} ${it.color} ${it.variant}`.toLowerCase().includes(q);
}

export function visibleLists(userId: number): ListWithOwner[] {
  const seen = new Set<number>();
  return [...myLists(userId), ...sharedWithMe(userId)].filter((l) => !seen.has(l.id) && !!seen.add(l.id));
}

export function searchAllLists(userId: number, query: string): { groups: SearchGroup[]; total: number } {
  const q = query.trim().toLowerCase();
  if (!q) return { groups: [], total: 0 };
  const lists = visibleLists(userId);
  const homes = new Map<number, ListWithOwner | undefined>(lists.map((l) => [l.id, l]));
  const home = (id: number) => (homes.has(id) ? homes.get(id) : homes.set(id, getList(id)).get(id));
  const groups = new Map<number, SearchGroup>();
  let total = 0;
  for (const list of lists) {
    const recipient = isRecipient(userId, list);
    const own = all<Item>("SELECT * FROM items WHERE list_id = ? AND archived_at IS NULL", list.id);
    // Same rule as the list page: unapproved wishes stay with whoever manages the wish's own list
    // (and whoever suggested it), and surprises stay hidden from the list's own person.
    const canManage = (it: Item) => { const h = home(it.list_id); return !!h && isManager(userId, h); };
    const items = [...own, ...sharedInto(list.id)].filter((it) =>
      (canManage(it) || !it.needs_approval || mySuggestion(userId, it)) && !(recipient && it.surprise) && matchesQuery(it, q));
    if (!items.length) continue;
    const g = groups.get(list.profile_id) ?? groups.set(list.profile_id, {
      profile_id: list.profile_id,
      name: list.profile_name,
      avatar: list.profile_avatar,
      mine: recipient,
      hits: [],
    }).get(list.profile_id)!;
    for (const item of items) {
      // A shared wish can sit on two of the same kid's lists' views; show it once per kid.
      if (g.hits.some((h) => h.item.id === item.id)) continue;
      g.hits.push({ item, list });
      total++;
    }
  }
  const out = [...groups.values()];
  // Bought wishes sink for shoppers, but the list's own person never learns what was bought.
  for (const g of out) g.hits.sort((a, b) => (g.mine ? 0 : a.item.purchased - b.item.purchased) || compareRank(a.item, b.item));
  // The person's own wishes first, then everyone else by name.
  out.sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name));
  return { groups: out, total };
}
