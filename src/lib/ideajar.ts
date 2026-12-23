import "server-only";
import { all, get, run } from "./db";
import { getList, isRecipient, listAccess, sharedWithMe, myLists } from "./access";
import { budgetPeople } from "./shopping";
import type { User } from "./types";
import { localToday } from "./format";

// The idea jar: gift ideas a giver jots down for someone, all year, that nobody else sees.
// Not the person it's for, not other shoppers, not Baxter. When it's time, an idea becomes a
// surprise gift on one of that person's lists (so other shoppers know it's taken).

export type Idea = {
  id: number;
  user_id: number;
  profile_id: number;
  title: string;
  url: string;
  price_cents: number | null;
  notes: string;
  created_at: number;
};

export type JarPerson = { id: number; name: string; avatar: string };

export const MAX_IDEAS = 200;

// People a giver can keep ideas for: everyone they could shop for, minus themselves.
export function jarPeople(userId: number): JarPerson[] {
  const seen = new Set<number>();
  return budgetPeople(userId)
    .filter((p) => !seen.has(p.id) && seen.add(p.id))
    .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar }));
}

export function ideasFor(userId: number, profileId?: number): Idea[] {
  return profileId
    ? all<Idea>("SELECT * FROM gift_ideas WHERE user_id = ? AND profile_id = ? ORDER BY created_at DESC, id DESC", userId, profileId)
    : all<Idea>("SELECT * FROM gift_ideas WHERE user_id = ? ORDER BY created_at DESC, id DESC", userId);
}

export function ideaCount(userId: number, profileId: number): number {
  return get<{ n: number }>("SELECT COUNT(*) AS n FROM gift_ideas WHERE user_id = ? AND profile_id = ?", userId, profileId)!.n;
}

export function getIdea(userId: number, id: number): Idea | undefined {
  return get<Idea>("SELECT * FROM gift_ideas WHERE id = ? AND user_id = ?", id, userId);
}

export function addIdea(
  userId: number,
  profileId: number,
  f: { title: string; url: string; price_cents: number | null; notes: string },
): { ok: true; id: number } | { ok: false; error: string } {
  const title = f.title.trim().slice(0, 200);
  if (!title) return { ok: false, error: "Give the idea a name." };
  if (!jarPeople(userId).some((p) => p.id === profileId)) return { ok: false, error: "Pick someone from your families." };
  if (get<{ n: number }>("SELECT COUNT(*) AS n FROM gift_ideas WHERE user_id = ?", userId)!.n >= MAX_IDEAS) {
    return { ok: false, error: `The jar is full (${MAX_IDEAS} ideas). Clear out a few old ones first.` };
  }
  const url = /^https?:\/\//i.test(f.url.trim()) ? f.url.trim().slice(0, 2000) : "";
  const r = run(
    "INSERT INTO gift_ideas (user_id, profile_id, title, url, price_cents, notes) VALUES (?, ?, ?, ?, ?, ?)",
    userId, profileId, title, url, f.price_cents, f.notes.trim().slice(0, 600),
  );
  return { ok: true, id: Number(r.lastInsertRowid) };
}

export function removeIdea(userId: number, id: number): boolean {
  return Number(run("DELETE FROM gift_ideas WHERE id = ? AND user_id = ?", id, userId).changes) > 0;
}

// Lists for this person the giver can add a surprise to (not the giver's own), soonest event first.
export function surpriseTargets(user: User, profileId: number) {
  const lists = [...sharedWithMe(user.id), ...myLists(user.id)]
    .filter((l, i, xs) => l.profile_id === profileId && xs.findIndex((x) => x.id === l.id) === i)
    .filter((l) => listAccess(user, l) !== "none" && !isRecipient(user.id, l));
  const today = localToday();
  const rank = (d: string | null) => (d && d >= today ? d : d ? `9${d}` : "8");
  return lists.sort((a, b) => rank(a.event_date).localeCompare(rank(b.event_date)));
}

export function canUseList(user: User, listId: number, profileId: number): boolean {
  const l = getList(listId);
  return !!l && l.profile_id === profileId && listAccess(user, l) !== "none" && !isRecipient(user.id, l);
}
