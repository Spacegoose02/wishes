import "server-only";
import { get, run } from "./db";
import { isManager, listManagers, type ListWithOwner } from "./access";
import { notify } from "./notify";
import { insertItem, type WishFields } from "./wishes";
import type { Item, User } from "./types";

// "Suggest a wish": someone who can see a list but doesn't manage it puts a wish on it.
// It waits, like a kid-mode wish, until one of the list's managers approves it. Only the
// managers and the person who suggested it can see it until then.
export function suggestWish(user: Pick<User, "id" | "name">, list: ListWithOwner, f: WishFields): number {
  const id = insertItem(list.id, f, null, true, { addedBy: user.id, suggested: true });
  const forWho = list.profile_is_primary ? "your list" : `${list.profile_name}'s list`;
  for (const uid of listManagers(list)) {
    if (uid === user.id) continue;
    notify(uid, "suggestion", `${user.name} suggested "${f.title}" for ${forWho}. Approve it to add it.`, `/lists/${list.id}#item-${id}`);
  }
  return id;
}

export function isPendingSuggestion(item: Pick<Item, "suggested" | "needs_approval">): boolean {
  return !!item.suggested && !!item.needs_approval;
}

// The person who suggested a wish can see it while it waits, and take it back.
export function mySuggestion(userId: number, item: Pick<Item, "suggested" | "needs_approval" | "added_by">): boolean {
  return isPendingSuggestion(item) && item.added_by === userId;
}

// Let the suggester know their idea made it onto the list.
export function suggestionApproved(item: Item, approver: Pick<User, "id" | "name">, list: ListWithOwner) {
  if (!isPendingSuggestion(item) || !item.added_by || item.added_by === approver.id) return;
  if (isManager(item.added_by, list)) return;
  notify(item.added_by, "suggestion", `${approver.name} added your suggestion "${item.title}" to ${list.profile_name}'s list.`, `/lists/${list.id}#item-${item.id}`);
}

export function withdrawSuggestion(userId: number, itemId: number): boolean {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", itemId);
  if (!item || !mySuggestion(userId, item)) return false;
  run("DELETE FROM items WHERE id = ?", item.id);
  return true;
}
