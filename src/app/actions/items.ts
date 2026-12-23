"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run, tx } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canEditProfile, getList, isManager, isRecipient, listManagers } from "@/lib/access";
import { fetchHtml, fetchProduct, parseProduct, type ProductInfo } from "@/lib/scrape";
import { clipParams } from "@/lib/clip";
import { compareItem } from "@/lib/compare";
import { formatMoney, parseMoney } from "@/lib/format";
import { notify } from "@/lib/notify";
import { approveItem, archiveWish, clearRanks, peopleBuying, restoreWish, setMustHave, setRanks } from "@/lib/wishes";
import { award } from "@/lib/rewards";
import { checkWatches, setWatch } from "@/lib/watches";
import { announceWishes } from "@/lib/fresh";
import { amazonListUrl, MAX_IMPORT, parseAmazonList, wishesFromCsv, type ImportedWish } from "@/lib/importer";
import { answerQuestion, askQuestion, deleteQuestion, questionOnList } from "@/lib/questions";
import type { Item, Profile } from "@/lib/types";
import { noSpoil, s, n, ownList, viewList, doAutofill, doReadScreenshot, itemFields, insertItem, recomputePurchased, withPicture, pageFor, isForThem, saveShares, backTo, backWithMsg } from "./_shared";
import { unshare } from "@/lib/sharedwishes";
import { guessCategory, validCategory } from "@/lib/categories";
import { extractUrls, mapLimit } from "@/lib/links";
import { storeFromHost } from "@/lib/scrape/stores";
import { suggestWish, suggestionApproved, withdrawSuggestion } from "@/lib/suggest";
import { setShare, sharesOf } from "@/lib/claimshares";

const MAX_BULK_LINKS = 15;

export async function autofill(url: string): Promise<{ ok: true; info: ProductInfo & { category: string } } | { ok: false; error: string }> {
  await requireUser();
  return doAutofill(url);
}

// "Fill in from a screenshot" for wishes without a link to read.
export async function readScreenshot(form: FormData) {
  const user = await requireUser();
  return doReadScreenshot(form, "user:" + user.id);
}

// The "Add to Wishes" bookmark sends the product page the person has open; this reads it and
// says where the add form lives, already filled in.
// The page arrives as a file in the form: React refuses a plain string argument over about 1 MB,
// and most store pages are bigger than that.
export async function clipPage(form: FormData): Promise<{ ok: true; next: string } | { ok: false; error: string }> {
  await requireUser();
  const url = form.get("url");
  const page = form.get("html");
  if (typeof url !== "string" || !(page instanceof Blob)) return { ok: false, error: "Nothing came through from that page." };
  try {
    const html = await page.text();
    const info = parseProduct(url, html);
    return { ok: true, next: `/share?${clipParams({ ...info, category: guessCategory(info.title ?? "", info.store) })}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function addItem(form: FormData) {
  const { user, list } = await ownList(n(form, "list_id"));
  const f = await withPicture(form, itemFields(form), `/lists/${list.id}`);
  if (!f.title) redirect(`/lists/${list.id}?error=Every+wish+needs+a+name`);
  const id = insertItem(list.id, f, null, false, { addedBy: user.id });
  saveShares(form, { id, list_id: list.id, surprise: 0 }, user.id);
  announceWishes(list, 1, user.id);
  award(user.id, "first_wish");
  redirect(`/lists/${list.id}?ok=Added`);
}

export async function updateItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await ownList(item.list_id);
  noSpoil(item, user, list);
  const f = await withPicture(form, itemFields(form), `/lists/${list.id}`);
  if (f.price && f.price !== item.price_cents) {
    run("INSERT INTO price_history (item_id, price_cents, store) VALUES (?, ?, ?)", item.id, f.price, `${f.store} (edited)`);
  }
  run(
    "UPDATE items SET title = ?, url = ?, store = ?, price_cents = ?, image_url = ?, notes = ?, priority = ?, quantity = ?, category = ?, variant = ?, color = ?, size = ?, kind = ? WHERE id = ?",
    f.title || item.title, f.url, f.store, f.price, f.image_url, f.notes, f.priority, f.quantity, f.category, f.variant, f.color, f.size, f.kind, item.id,
  );
  recomputePurchased(item.id);
  saveShares(form, item, user.id);
  redirect(`${pageFor(form, item, list)}?ok=Updated#item-${item.id}`);
}

export async function deleteItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await ownList(item.list_id);
  noSpoil(item, user, list);
  // Let anyone getting it know, so a removed wish doesn't just vanish from their shopping.
  const tell = peopleBuying(item).filter((uid) => uid !== user.id && !isForThem(uid, item, list));
  const page = pageFor(form, item, list);
  run("DELETE FROM items WHERE id = ?", item.id);
  for (const uid of tell) {
    notify(uid, "unwanted", `${item.title} was taken off ${list.profile_name}'s list "${list.title}". If you already got it, check with them.`, `/lists/${list.id}`);
  }
  revalidatePath(page);
}

export async function claimItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (isForThem(user.id, item, list)) redirect(pageFor(form, item, list));
  const action = s(form, "action");
  // The item was read before the access check awaited, so someone else may have claimed it since:
  // only take it if it's still free, and say so when it isn't.
  const taken = () => {
    const now = get<Pick<Item, "claimed_name">>("SELECT claimed_name FROM items WHERE id = ?", item.id);
    const msg = `${now?.claimed_name ?? item.claimed_name ?? "Someone"} just said they'll get ${item.title}, so it's taken. Pick another wish?`;
    backWithMsg(backTo(form, pageFor(form, item, list)), "error", msg, `#item-${item.id}`);
  };
  if (action === "claim" && sharesOf(item.id).some((x) => x.user_id !== user.id)) {
    backWithMsg(backTo(form, pageFor(form, item, list)), "error", `Others are each getting some of ${item.title}. Say how many you'll get instead.`, `#item-${item.id}`);
  }
  if (action === "claim" && !item.claimed_by && !item.needs_approval) {
    run("DELETE FROM claim_shares WHERE item_id = ? AND user_id = ?", item.id, user.id);
    const r = run(
      "UPDATE items SET claimed_by = ?, claimed_name = ?, claimed_at = unixepoch(), claim_nudged_at = NULL WHERE id = ? AND claimed_by IS NULL",
      user.id, user.name, item.id,
    );
    if (!Number(r.changes) && get<{ claimed_by: number | null }>("SELECT claimed_by FROM items WHERE id = ?", item.id)?.claimed_by !== user.id) taken();
  } else if (action === "claim" && item.claimed_by && item.claimed_by !== user.id) {
    // Two people tapped at about the same time: say so instead of quietly flipping back.
    taken();
  } else if (action === "unclaim" && item.claimed_by === user.id) {
    run("UPDATE items SET claimed_by = NULL, claimed_name = NULL, claimed_at = NULL, claim_nudged_at = NULL WHERE id = ?", item.id);
  }
  revalidatePath(pageFor(form, item, list));
  revalidatePath(`${pageFor(form, item, list)}/shop`);
  revalidatePath(backTo(form, pageFor(form, item, list)).split("?")[0]);
}

// "I'll get some": take part of a wish that asks for more than one. 0 lets the share go.
export async function splitClaim(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (isForThem(user.id, item, list)) redirect(pageFor(form, item, list));
  const r = setShare(item, user, n(form, "quantity"));
  const page = backTo(form, pageFor(form, item, list));
  if (!r.ok) backWithMsg(page, "error", r.error, `#item-${item.id}`);
  backWithMsg(page, "ok", r.quantity ? `You're getting ${r.quantity} of ${item.title}` : "Let your share go", `#item-${item.id}`);
}

export async function refreshItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item || !item.url) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  const back = (key: "ok" | "error", msg: string) => redirect(`${pageFor(form, item, list)}?${key}=${encodeURIComponent(msg)}#item-${item.id}`);
  let info: ProductInfo;
  try {
    info = await fetchProduct(item.url);
  } catch {
    return back("error", "Couldn't reach that store right now. Try again in a bit.");
  }
  run("UPDATE items SET price_checked_at = unixepoch() WHERE id = ?", item.id);
  const kept = item.price_cents ? ` Kept ${formatMoney(item.price_cents)}.` : "";
  if (info.problem === "blocked") return back("error", `${info.store} blocked the price check.${kept} You can update the price by editing the wish, or try Compare stores.`);
  if (info.problem === "missing") return back("error", `That ${info.store} page doesn't exist anymore.${kept} Try Compare stores to find it somewhere else.`);
  if (info.problem === "unavailable") return back("error", `${info.store} lists it as currently unavailable, so there's no price to read.${kept}`);
  if (!info.price_cents) return back("error", `Couldn't find a price on that ${info.store} page.${kept}`);
  run("INSERT INTO price_history (item_id, price_cents, store) VALUES (?, ?, ?)", item.id, info.price_cents, info.store);
  run(
    "UPDATE items SET price_cents = ?, image_url = CASE WHEN image_url = '' THEN ? ELSE image_url END WHERE id = ?",
    info.price_cents, info.image_url ?? "", item.id,
  );
  checkWatches(item.id, info.price_cents);
  if (item.price_cents === info.price_cents) return back("ok", `${info.store} still has it for ${formatMoney(info.price_cents)}.`);
  if (item.price_cents && info.price_cents < item.price_cents) {
    for (const uid of listManagers(list)) if (!isRecipient(uid, list)) notify(uid, "deal", `Price drop on ${item.title}: ${formatMoney(info.price_cents)}`, `/lists/${list.id}#item-${item.id}`);
  }
  back("ok", item.price_cents
    ? `Updated from ${formatMoney(item.price_cents)} to ${formatMoney(info.price_cents)} (${info.store}).`
    : `${info.store} price: ${formatMoney(info.price_cents)}.`);
}

// Move a wish (with its purchases and price history) to another list the user manages.
export async function moveItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list: from } = await ownList(item.list_id);
  noSpoil(item, user, from);
  const to = getList(n(form, "to_list_id"));
  if (!to || !isManager(user.id, to)) redirect(`/lists/${from.id}?error=Pick+a+list+you+manage#item-${item.id}`);
  tx(() => {
    run("UPDATE items SET list_id = ? WHERE id = ?", to.id, item.id);
    run("UPDATE purchases SET list_id = ? WHERE item_id = ?", to.id, item.id);
    unshare(item.id, to.id);
  });
  redirect(`/lists/${from.id}?ok=${encodeURIComponent(`Moved to ${to.title}`)}`);
}

export async function compareStores(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  let count = 0;
  try {
    count = (await compareItem(item)).length;
  } catch {
    redirect(`${pageFor(form, item, list)}?error=${encodeURIComponent("Couldn't search the stores right now.")}#item-${item.id}`);
  }
  const msg = count ? `Found it at ${count} other store${count === 1 ? "" : "s"}.` : "No close matches at Walmart or Amazon.";
  redirect(`${pageFor(form, item, list)}?ok=${encodeURIComponent(msg)}#item-${item.id}`);
}

export async function toggleMustHave(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await ownList(item.list_id);
  noSpoil(item, user, list);
  const r = setMustHave(item, s(form, "action") === "star");
  if (!r.ok) redirect(`${pageFor(form, item, list)}?error=${encodeURIComponent(r.error)}#item-${item.id}`);
  revalidatePath(pageFor(form, item, list));
}

// Kid mode: a wish typed (or drawn) by a kid on a parent's device. It waits for a parent's OK.
export async function kidAddItem(form: FormData) {
  const user = await requireUser();
  const list = getList(n(form, "list_id"));
  const profile = list && get<Profile>("SELECT * FROM profiles WHERE id = ?", list.profile_id);
  if (!list || !profile || profile.is_primary || !canEditProfile(user.id, profile)) redirect("/");
  const back = `/kid/${profile.id}?list=${list.id}`;
  const title = s(form, "title").slice(0, 200);
  if (!title) redirect(`${back}&error=${encodeURIComponent("Tell us what you wish for!")}`);
  const f = await withPicture(form, { ...itemFields(form), title, category: validCategory(s(form, "category")) || "other" }, back);
  const id = insertItem(list.id, f, null, true, { addedBy: user.id });
  for (const uid of listManagers(list)) {
    notify(uid, "approval", `${profile.name} wished for ${title}. Approve it so shoppers can see it.`, `/lists/${list.id}#item-${id}`);
  }
  redirect(`${back}&ok=${encodeURIComponent("Wish sent! A grown-up will check it.")}`);
}

export async function approveWish(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await ownList(item.list_id);
  noSpoil(item, user, list);
  if (item.needs_approval) announceWishes(list, 1, user.id);
  suggestionApproved(item, user, list);
  approveItem(item.id);
  redirect(`${pageFor(form, item, list)}?ok=Approved#item-${item.id}`);
}

// Paste a pile of links; each one is looked up and added as its own wish.
export async function bulkAddItems(form: FormData) {
  const { user, list } = await ownList(n(form, "list_id"));
  const urls = extractUrls(s(form, "links"), MAX_BULK_LINKS);
  if (!urls.length) redirect(`/lists/${list.id}?error=${encodeURIComponent("No links found in that text.")}`);
  const found = await mapLimit(urls, 3, (u) => doAutofill(u));
  let thin = 0;
  urls.forEach((url, i) => {
    const r = found[i];
    const info = r.ok ? r.info : undefined;
    const store = info?.store || storeFromHost(new URL(url).hostname).name;
    if (!info?.title || !info.price_cents) thin++;
    insertItem(list.id, {
      title: (info?.title || `Wish from ${store || new URL(url).hostname}`).slice(0, 200),
      url, store,
      price: info?.price_cents ?? null,
      image_url: info?.image_url && /^https?:\/\//.test(info.image_url) ? info.image_url : "",
      notes: "", priority: 2, quantity: 1,
      category: info?.category || guessCategory(info?.title ?? "", store),
      variant: "", color: "", size: "",
    }, null, false, { addedBy: user.id });
  });
  announceWishes(list, urls.length, user.id);
  award(user.id, "first_wish");
  const msg = `Added ${urls.length} ${urls.length === 1 ? "wish" : "wishes"}${thin ? `; ${thin} need a name or price filled in` : ""}`;
  redirect(`/lists/${list.id}?ok=${encodeURIComponent(msg)}`);
}

// "Got it" or "don't want it anymore": the wish moves to the past-gifts archive.
export async function archiveItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await ownList(item.list_id);
  noSpoil(item, user, list);
  const reason = s(form, "reason") === "unwanted" ? "unwanted" : "received";
  for (const uid of archiveWish(item, reason)) {
    notify(uid, "unwanted", `${list.profile_name} doesn't want ${item.title} anymore, so no need to get it.`, "/purchases");
  }
  redirect(`${pageFor(form, item, list)}?ok=${encodeURIComponent(reason === "received" ? "Yay! Moved to past gifts" : "Moved to past gifts")}`);
}

export async function restoreItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await ownList(item.list_id);
  noSpoil(item, user, list);
  restoreWish(item.id);
  redirect(`/lists/${list.id}?ok=Back+on+the+list#item-${item.id}`);
}

// Watch a wish's price; an empty target stops watching.
export async function watchPrice(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (item.needs_approval && !isManager(user.id, list)) redirect(`/lists/${list.id}`);
  const target = form.get("stop") ? null : parseMoney(form.get("target"));
  setWatch(user.id, item.id, target);
  if (target && item.price_cents && item.price_cents <= target) checkWatches(item.id, item.price_cents);
  redirect(`${pageFor(form, item, list)}?ok=${encodeURIComponent(target ? `We'll tell you when it's ${formatMoney(target)} or less` : "Stopped watching")}#item-${item.id}`);
}

// A surprise gift: a shopper adds something that isn't on the list (so others don't buy the
// same thing). Everyone who can see the list sees it, except the person it's for.
export async function addSurprise(form: FormData) {
  const { user, list } = await viewList(n(form, "list_id"));
  if (isRecipient(user.id, list)) redirect(`/lists/${list.id}`);
  const f = await withPicture(form, itemFields(form), `/lists/${list.id}`);
  if (!f.title) redirect(`/lists/${list.id}?error=${encodeURIComponent("Give the surprise a name")}`);
  const id = insertItem(list.id, f, null, false, { addedBy: user.id, surprise: true });
  if (form.get("claim")) run("UPDATE items SET claimed_by = ?, claimed_name = ?, claimed_at = unixepoch(), claim_nudged_at = NULL WHERE id = ?", user.id, user.name, id);
  redirect(`/lists/${list.id}?ok=${encodeURIComponent(`Surprise added. ${list.profile_name} won't see it.`)}#item-${id}`);
}

// Suggest a wish for a list you can see but don't manage. It waits for a manager's OK.
export async function suggestItem(form: FormData) {
  const { user, list } = await viewList(n(form, "list_id"));
  if (isManager(user.id, list)) redirect(`/lists/${list.id}`);
  const f = await withPicture(form, itemFields(form), `/lists/${list.id}`);
  if (!f.title) redirect(`/lists/${list.id}?error=${encodeURIComponent("Give the wish a name")}`);
  const id = suggestWish(user, list, f);
  const who = list.profile_is_primary ? list.profile_name : `one of ${list.profile_name}'s grown-ups`;
  redirect(`/lists/${list.id}?ok=${encodeURIComponent(`Suggestion sent. It shows up once ${who} approves it.`)}#item-${id}`);
}

export async function withdrawSuggestedItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  if (!withdrawSuggestion(user.id, item.id)) redirect(`/lists/${list.id}`);
  redirect(`/lists/${list.id}?ok=Suggestion+taken+back`);
}

// Whoever added a surprise can take it back off (managers can too, through Remove).
export async function removeSurprise(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item || !item.surprise) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (item.added_by !== user.id && !isManager(user.id, list)) redirect(`/lists/${list.id}`);
  const tell = peopleBuying(item).filter((uid) => uid !== user.id && !isRecipient(uid, list));
  run("DELETE FROM items WHERE id = ?", item.id);
  for (const uid of tell) notify(uid, "unwanted", `${user.name} took the surprise "${item.title}" off ${list.profile_name}'s list.`, `/lists/${list.id}`);
  redirect(`/lists/${list.id}?ok=Surprise+removed`);
}

// Ask about a wish without saying who's asking.
export async function askAboutItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (item.needs_approval && !isManager(user.id, list)) redirect(`/lists/${list.id}`);
  const id = askQuestion(item, list, user.id, s(form, "question"));
  redirect(`${pageFor(form, item, list)}?${id ? `ok=${encodeURIComponent("Asked! You'll get an alert when they answer.")}` : `error=${encodeURIComponent("Type a question first.")}`}#item-${item.id}`);
}

export async function answerAboutItem(form: FormData) {
  const { list } = await ownList(n(form, "list_id"));
  const ok = answerQuestion(n(form, "question_id"), list, s(form, "answer"));
  redirect(`/lists/${list.id}?${ok ? "ok=Answered" : "error=Type+an+answer+first"}#item-${n(form, "item_id")}`);
}

// The asker can take a question back; the list's people can clear one away.
export async function removeQuestion(form: FormData) {
  const { user, list } = await viewList(n(form, "list_id"));
  const q = questionOnList(n(form, "question_id"), list.id);
  if (q && (q.asker_id === user.id || isManager(user.id, list))) deleteQuestion(q.id);
  revalidatePath(`/lists/${list.id}`);
}

// Import a public Amazon wish list, or a spreadsheet (CSV), into this list.
export async function importWishes(form: FormData) {
  const { user, list } = await ownList(n(form, "list_id"));
  const back = (key: "ok" | "error", msg: string) => redirect(`/lists/${list.id}?${key}=${encodeURIComponent(msg)}`);
  const link = s(form, "amazon");
  const file = form.get("csv");
  let wishes: ImportedWish[] = [];
  if (link) {
    const start = amazonListUrl(link);
    if (!start) return back("error", "That isn't an Amazon wish list link. Open the list on Amazon, tap Share, and copy the link.");
    let next: URL | undefined = start;
    try {
      for (let page = 0; next && page < 10 && wishes.length < MAX_IMPORT; page++) {
        const { html, status }: { html: string; status: number } = await fetchHtml(next);
        if (status >= 400) break;
        const r = parseAmazonList(html, next);
        wishes.push(...r.wishes);
        next = r.next;
      }
    } catch {
      return back("error", "Couldn't reach Amazon right now. Try again in a bit.");
    }
    if (!wishes.length) return back("error", "Couldn't read any wishes from that list. Make sure it's set to Public or Shared on Amazon, or download it as a spreadsheet and import that.");
  } else if (file instanceof File && file.size > 0) {
    if (file.size > 2_000_000) return back("error", "That file is too big. Keep it under 2 MB.");
    wishes = wishesFromCsv(await file.text());
    if (!wishes.length) return back("error", "Couldn't find any wishes in that file. The first row should have column names like Name, Link and Price.");
  } else {
    return back("error", "Paste an Amazon wish list link or pick a spreadsheet file.");
  }
  wishes = wishes.slice(0, MAX_IMPORT);
  tx(() => {
    for (const w of wishes) {
      let url = "";
      try { url = w.url ? new URL(w.url).toString() : ""; } catch { /* leave it off */ }
      const store = url ? storeFromHost(new URL(url).hostname).name : "";
      insertItem(list.id, {
        title: w.title, url, store, price: w.price_cents, image_url: w.image_url, notes: w.notes,
        priority: w.priority, quantity: w.quantity, category: w.category || guessCategory(w.title, store),
        variant: w.variant, color: w.color, size: w.size,
      }, null, false, { addedBy: user.id });
    }
  });
  announceWishes(list, wishes.length, user.id);
  award(user.id, "first_wish");
  back("ok", `Imported ${wishes.length} ${wishes.length === 1 ? "wish" : "wishes"}`);
}

export async function saveRanks(form: FormData) {
  const { list } = await ownList(n(form, "list_id"));
  if (form.get("clear")) {
    clearRanks(list.id);
    redirect(`/lists/${list.id}?ok=${encodeURIComponent("Back to sorting by stars")}`);
  }
  const ids = s(form, "order").split(",").map(Number).filter((x) => Number.isInteger(x) && x > 0);
  setRanks(list.id, ids);
  redirect(`/lists/${list.id}?ok=${encodeURIComponent("Order saved")}`);
}
