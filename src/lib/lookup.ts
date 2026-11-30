import "server-only";
import { all } from "./db";
import { isManager, isRecipient, myLists, sharedWithMe } from "./access";
import { sharedWithUser } from "./sharedwishes";
import { urlKey } from "./urlkey";
import type { User } from "./types";

// "Is this page already on a list?" for the browser extension. Only lists the person can see,
// and nothing about who's buying what.
export type Found = { item_id: number; list_id: number; list_title: string; emoji: string; profile_name: string; mine: boolean };

export function findByUrl(user: User, url: string): Found[] {
  const key = urlKey(url);
  if (!key) return [];
  const lists = new Map([...myLists(user.id), ...sharedWithMe(user.id)].map((l) => [l.id, l]));
  if (!lists.size) return [];
  const ids = [...lists.keys()];
  const rows = all<{ id: number; list_id: number; url: string; surprise: number; needs_approval: number }>(
    `SELECT id, list_id, url, surprise, needs_approval FROM items
     WHERE url != '' AND archived_at IS NULL AND list_id IN (${ids.map(() => "?").join(",")})`,
    ...ids,
  );
  const out: Found[] = [];
  for (const r of rows) {
    if (urlKey(r.url) !== key) continue;
    const l = lists.get(r.list_id)!;
    const manager = isManager(user.id, l);
    if (r.needs_approval && !manager) continue;
    if (r.surprise && (isRecipient(user.id, l) || sharedWithUser(r.id, user.id))) continue;
    out.push({ item_id: r.id, list_id: l.id, list_title: l.title, emoji: l.emoji, profile_name: l.profile_name, mine: manager });
  }
  return out;
}
