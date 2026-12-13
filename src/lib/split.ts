// Shared wishes are one gift for several kids, so per-person totals (gift planner, budgets,
// spend per person, compare siblings, my claims) split the cost evenly between them. Totals
// across everyone still count the gift once: the shares always add back up to the full price.

// One kid a shared wish is for. A kid with two lists the wish shows on still counts once.
export type Sharer = {
  profile_id: number;
  name: string;
  avatar: string;
  list_id: number;
  occasion: string;
  // The giver's own grown-up profile: never counted as someone they spent on.
  self?: boolean;
};

export type Share = Sharer & { cents: number; of: number };

// Split `cents` into `n` whole-cent shares that add up exactly. Leftover cents go to the
// first shares (the wish's own list comes first).
export function splitCents(cents: number, n: number): number[] {
  if (n <= 1) return [cents];
  const base = Math.floor(cents / n);
  const extra = cents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

// Drop repeat kids (same person, another list), keeping the first.
export function dedupeSharers<T extends { profile_id: number }>(people: T[]): T[] {
  const seen = new Set<number>();
  return people.filter((p) => !seen.has(p.profile_id) && !!seen.add(p.profile_id));
}

// Who pays what of a gift: the whole thing for its own person, or an even share each
// when it's a shared wish.
export function splitAmong(cents: number, home: Sharer, people?: Sharer[]): Share[] {
  const who = people && people.length > 1 ? dedupeSharers(people) : [home];
  const parts = splitCents(cents, who.length);
  return who.map((p, i) => ({ ...p, cents: parts[i], of: who.length }));
}

// One person's share of a gift (0 if it isn't for them).
export function shareFor(cents: number, profileId: number, people?: { profile_id: number }[]): number {
  if (!people || people.length < 2) return cents;
  const who = dedupeSharers(people);
  const i = who.findIndex((p) => p.profile_id === profileId);
  return i < 0 ? 0 : splitCents(cents, who.length)[i];
}

// "half", "a third", "a quarter", "1/5".
export function shareWord(of: number): string {
  return of === 2 ? "half" : of === 3 ? "a third" : of === 4 ? "a quarter" : `1/${of}`;
}
