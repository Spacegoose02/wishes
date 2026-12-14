import { claimShares, NO_STORE, storeOf, type ClaimRow } from "./shopviews";
import { shareWord } from "./split";

// Printable sheets built from My claims: a shopping list to take to the store, a record of
// everything bought, and a checklist to tick off as packages arrive. All of it is the buyer's
// own claims, so it's only ever shown to the buyer.

export const SHEETS = {
  shopping: { icon: "🛒", label: "Shopping list", title: "Shopping list", hint: "Everything you still need to buy, grouped by store. Tick each one off in the store." },
  bought: { icon: "🛍️", label: "Bought gifts", title: "Gifts bought", hint: "Everything you've bought, by who it's for, with where it's at and where it's hidden." },
  arrivals: { icon: "📦", label: "Arrival checklist", title: "Arrival checklist", hint: "Gifts bought but not here yet. Tick each one as the package arrives, then mark it arrived in the app." },
} as const;

export type SheetId = keyof typeof SHEETS;

export function sheetId(v: unknown): SheetId {
  return typeof v === "string" && v in SHEETS ? (v as SheetId) : "shopping";
}

export type SheetLine = {
  key: string;
  row: ClaimRow;
  // Who the gift is for ("Leo & Mia" for a shared wish).
  forNames: string;
  // What it costs this group: the whole line, or this person's share of a shared gift.
  cents: number;
  // For a shared gift on the "bought" sheet: "half of $40.00".
  shareNote?: string;
};

export type SheetGroup = { key: string; label: string; avatar?: string; lines: SheetLine[]; cents: number };

export type Sheet = { id: SheetId; groups: SheetGroup[]; count: number; cents: number };

const lineCents = (r: ClaimRow) => (r.price_cents ?? 0) * Math.max(1, r.quantity);
const forNames = (r: ClaimRow) => claimShares(r).map((s) => s.name).join(" & ") || r.for_name;

function byStoreGroups(rows: ClaimRow[]): SheetGroup[] {
  const m = new Map<string, SheetGroup>();
  for (const r of rows) {
    const label = storeOf(r);
    const key = label.toLowerCase();
    if (!m.has(key)) m.set(key, { key, label, lines: [], cents: 0 });
    const g = m.get(key)!;
    g.lines.push({ key: r.key, row: r, forNames: forNames(r), cents: lineCents(r) });
    g.cents += lineCents(r);
  }
  return [...m.values()].sort((a, b) => Number(a.label === NO_STORE) - Number(b.label === NO_STORE) || b.lines.length - a.lines.length || a.label.localeCompare(b.label));
}

function byPersonGroups(rows: ClaimRow[]): SheetGroup[] {
  const m = new Map<number, SheetGroup>();
  for (const r of rows) {
    for (const s of claimShares(r)) {
      if (!m.has(s.profile_id)) m.set(s.profile_id, { key: `p${s.profile_id}`, label: s.name, avatar: s.avatar, lines: [], cents: 0 });
      const g = m.get(s.profile_id)!;
      g.lines.push({
        key: `${r.key}-${s.profile_id}`,
        row: r,
        forNames: forNames(r),
        cents: s.cents,
        shareNote: s.of > 1 && r.price_cents ? `${shareWord(s.of)} of the total` : undefined,
      });
      g.cents += s.cents;
    }
  }
  return [...m.values()];
}

export function buildSheet(id: SheetId, rows: ClaimRow[]): Sheet {
  let groups: SheetGroup[];
  let picked: ClaimRow[];
  if (id === "shopping") {
    picked = rows.filter((r) => r.status === "tobuy");
    groups = byStoreGroups(picked);
  } else if (id === "arrivals") {
    picked = rows.filter((r) => r.status === "bought");
    groups = byStoreGroups(picked);
  } else {
    picked = rows.filter((r) => r.status !== "tobuy");
    groups = byPersonGroups(picked);
  }
  return { id, groups, count: picked.length, cents: picked.reduce((s, r) => s + lineCents(r), 0) };
}
