"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getList } from "@/lib/access";
import { parseMoney } from "@/lib/format";
import { normalizeUrl } from "@/lib/scrape";
import { storeFromHost } from "@/lib/scrape/stores";
import { guessCategory } from "@/lib/categories";
import { addIdea, canUseList, getIdea, removeIdea } from "@/lib/ideajar";
import { insertItem, s, n } from "./_shared";
import { run } from "@/lib/db";

const back = (profileId: number, msg: string, kind: "ok" | "error" = "ok") =>
  `/ideas?${profileId ? `who=${profileId}&` : ""}${kind}=${encodeURIComponent(msg)}`;

export async function saveIdea(form: FormData) {
  const user = await requireUser();
  const who = n(form, "profile_id");
  const r = addIdea(user.id, who, { title: s(form, "title"), url: s(form, "url"), price_cents: parseMoney(form.get("price")), notes: s(form, "notes") });
  if (!r.ok) redirect(back(who, r.error, "error"));
  redirect(back(who, "Into the jar. Only you can see it."));
}

export async function dropIdea(form: FormData) {
  const user = await requireUser();
  removeIdea(user.id, n(form, "idea_id"));
  redirect(back(n(form, "profile_id"), "Idea removed"));
}

// Turn an idea into a surprise gift on one of their lists, claimed by you, so other shoppers
// know it's taken. The idea leaves the jar.
export async function ideaToSurprise(form: FormData) {
  const user = await requireUser();
  const idea = getIdea(user.id, n(form, "idea_id"));
  if (!idea) redirect("/ideas?error=Idea+not+found");
  const listId = n(form, "list_id");
  if (!canUseList(user, listId, idea.profile_id)) redirect(back(idea.profile_id, "Pick one of their lists", "error"));
  const list = getList(listId)!;
  const url = idea.url ? normalizeUrl(idea.url)?.toString() ?? "" : "";
  const store = url ? storeFromHost(new URL(url).hostname).name : "";
  const id = insertItem(list.id, {
    title: idea.title, url, store, price: idea.price_cents, image_url: "", notes: idea.notes,
    priority: 2, quantity: 1, category: guessCategory(idea.title, store), variant: "", color: "", size: "",
  }, null, false, { addedBy: user.id, surprise: true });
  run("UPDATE items SET claimed_by = ?, claimed_name = ?, claimed_at = unixepoch() WHERE id = ?", user.id, user.name, id);
  removeIdea(user.id, idea.id);
  redirect(`/lists/${list.id}?ok=${encodeURIComponent(`Added as your surprise gift. ${list.profile_name} won't see it.`)}#item-${id}`);
}
