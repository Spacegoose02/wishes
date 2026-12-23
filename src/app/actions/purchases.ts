"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run } from "@/lib/db";
import { isManager, isRecipient, listManagers } from "@/lib/access";
import { formatMoney, parseMoney } from "@/lib/format";
import { notify } from "@/lib/notify";
import { pledgers, setPledge } from "@/lib/pledges";
import { revealOpen, sendThanks } from "@/lib/reveal";
import { award } from "@/lib/rewards";
import { isRepeatPurchase, setBudget } from "@/lib/shopping";
import { canSeeTracking, cleanTracking, detectCarrier } from "@/lib/tracking";
import { requireUser } from "@/lib/auth";
import type { Item } from "@/lib/types";
import { sharedListIds } from "@/lib/sharedwishes";
import { cleanHidingSpot, validStage } from "@/lib/giftstage";
import { shareBought, sharesOf } from "@/lib/claimshares";
import { noSpoil, s, n, ownList, viewList, recomputePurchased, pageFor, isForThem, backTo, backWithMsg } from "./_shared";

export async function recordPurchase(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (item.needs_approval && !isManager(user.id, list)) redirect(`/lists/${list.id}`);
  const self = isForThem(user.id, item, list); // the list's own person marking "I got it myself"
  const manager = isManager(user.id, list);
  const pending = !!list.review_purchases && !manager && !self;
  const qty = Math.min(99, Math.max(1, n(form, "quantity") || 1));
  const dest = self ? pageFor(form, item, list) : backTo(form, pageFor(form, item, list));
  if (isRepeatPurchase(item, user.id)) backWithMsg(dest, "ok", self ? "Already marked as got it" : "Already marked bought", `#item-${item.id}`);
  run(
    "INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name, quantity, price_cents, store, note, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    item.id, list.id, item.title, user.id, user.name, qty, parseMoney(form.get("price")) ?? item.price_cents, s(form, "store") || item.store,
    s(form, "note").slice(0, 300), pending ? "pending" : "confirmed",
  );
  if (!self) shareBought(item.id, user.id, qty);
  if (!item.claimed_by && !self && !sharesOf(item.id).some((x) => x.user_id !== user.id)) run("UPDATE items SET claimed_by = ?, claimed_name = ?, claimed_at = unixepoch(), claim_nudged_at = NULL WHERE id = ? AND claimed_by IS NULL", user.id, user.name, item.id);
  recomputePurchased(item.id);
  if (!self) award(user.id, "first_gift");
  if (pending) {
    for (const uid of listManagers(list)) {
      if (!isRecipient(uid, list)) notify(uid, "purchase", `${user.name} bought ${item.title}. Please review it.`, `/lists/${list.id}/purchases`);
    }
  }
  const msg = pending ? "Marked bought. A list manager will review it." : self ? "Marked as got it" : "Marked bought";
  backWithMsg(dest, "ok", msg, `#item-${item.id}`);
}

export async function reviewPurchase(form: FormData) {
  const p = get<{ id: number; list_id: number; item_id: number | null; buyer_user_id: number | null; item_title: string }>(
    "SELECT * FROM purchases WHERE id = ?", n(form, "purchase_id"),
  );
  if (!p) redirect("/");
  const { user, list } = await ownList(p.list_id);
  if (isRecipient(user.id, list)) redirect(`/lists/${list.id}`);
  const approve = s(form, "decision") === "approve";
  run("UPDATE purchases SET status = ?, reviewed_by = ? WHERE id = ?", approve ? "confirmed" : "rejected", user.id, p.id);
  if (p.item_id) recomputePurchased(p.item_id);
  if (!approve && p.buyer_user_id) notify(p.buyer_user_id, "purchase", `${user.name} didn't confirm your purchase of ${p.item_title}.`, `/lists/${list.id}`);
  revalidatePath(`/lists/${list.id}/purchases`);
}

export async function undoPurchase(form: FormData) {
  const p = get<{ id: number; list_id: number; item_id: number | null; buyer_user_id: number | null }>("SELECT * FROM purchases WHERE id = ?", n(form, "purchase_id"));
  if (!p) redirect("/");
  const { user, list } = await viewList(p.list_id);
  if (p.buyer_user_id !== user.id && !(isManager(user.id, list) && !isRecipient(user.id, list))) redirect(`/lists/${list.id}`);
  run("DELETE FROM purchases WHERE id = ?", p.id);
  if (p.item_id) recomputePurchased(p.item_id);
  revalidatePath(`/lists/${list.id}`);
  revalidatePath(`/lists/${list.id}/purchases`);
  // A shared wish shows on the siblings' lists too.
  for (const id of p.item_id ? sharedListIds(p.item_id) : []) revalidatePath(`/lists/${id}`);
}

// Chip in toward a group gift. An empty or zero amount withdraws your pledge.
export async function pledgeToItem(form: FormData) {
  const item = get<Item>("SELECT * FROM items WHERE id = ?", n(form, "item_id"));
  if (!item) redirect("/");
  const { user, list } = await viewList(item.list_id);
  noSpoil(item, user, list);
  if (isForThem(user.id, item, list)) redirect(pageFor(form, item, list));
  const back = (key: "ok" | "error", msg: string) => redirect(`${pageFor(form, item, list)}?${key}=${encodeURIComponent(msg)}#item-${item.id}`);
  if (!item.price_cents || item.purchased || item.needs_approval) return back("error", "This wish can't take pledges right now.");
  const { amount, progress, justFunded } = setPledge(item, user.id, parseMoney(form.get("amount")) ?? 0);
  if (justFunded) {
    for (const uid of pledgers(item.id)) {
      notify(uid, "pledge", `${item.title} is fully funded for ${list.profile_name}! Decide who buys it.`, `/lists/${list.id}#item-${item.id}`);
    }
  }
  back("ok", amount ? `You're chipping in ${formatMoney(amount)}${progress.full ? ". Fully funded!" : ` (${formatMoney(progress.remaining)} to go)`}` : "Pledge withdrawn");
}

// A sticker and a short note back to whoever gave a gift, once the gifts are opened.
export async function thankGiver(form: FormData) {
  const { user, list } = await ownList(n(form, "list_id"));
  const back = `/lists/${list.id}/reveal`;
  if (!revealOpen(list)) redirect(`/lists/${list.id}`);
  const r = sendThanks(list, n(form, "purchase_id"), user.id, s(form, "sticker"), s(form, "note"));
  if (r.ok) award(user.id, "thank_you");
  redirect(`${back}?${r.ok ? "ok=Thank-you+sent!" : `error=${encodeURIComponent(r.error)}`}`);
}

// Set (or with no amount, clear) a budget for someone this year.
export async function saveBudget(form: FormData) {
  const user = await requireUser();
  const ok = setBudget(user.id, n(form, "profile_id"), s(form, "occasion"), new Date().getFullYear(), parseMoney(form.get("amount")));
  const back = backTo(form, "/purchases");
  backWithMsg(back, ok ? "ok" : "error", ok ? "Budget saved" : "Pick someone from your families", back === "/purchases" ? "#budgets" : "");
}

// Tracking number and expected arrival, set by the buyer or a list manager.
export async function saveTracking(form: FormData) {
  const p = get<{ id: number; list_id: number; buyer_user_id: number | null }>("SELECT * FROM purchases WHERE id = ?", n(form, "purchase_id"));
  if (!p) redirect("/");
  const { user, list } = await viewList(p.list_id);
  if (!canSeeTracking(p, user.id, isManager(user.id, list) && !isRecipient(user.id, list))) redirect(`/lists/${list.id}`);
  const tracking = cleanTracking(s(form, "tracking"));
  const expected = /^\d{4}-\d{2}-\d{2}$/.test(s(form, "expected_at")) ? s(form, "expected_at") : null;
  run("UPDATE purchases SET tracking = ?, carrier = ?, expected_at = ? WHERE id = ?", tracking, detectCarrier(tracking), expected, p.id);
  const back = s(form, "back");
  redirect(`${back.startsWith("/") && !back.startsWith("//") ? back : `/lists/${list.id}`}${back.includes("?") ? "&" : "?"}ok=Shipping+saved`);
}

// The buyer moves a gift along (bought, arrived, wrapped, given) and notes where it's hidden.
export async function saveGiftStage(form: FormData) {
  const user = await requireUser();
  const p = get<{ id: number; buyer_user_id: number | null; stage: string; hiding_spot: string }>("SELECT * FROM purchases WHERE id = ?", n(form, "purchase_id"));
  if (!p || p.buyer_user_id !== user.id) redirect("/purchases?error=That+isn't+one+of+your+gifts");
  const stage = validStage(s(form, "stage")) ?? p.stage;
  const spot = form.has("hiding_spot") ? cleanHidingSpot(s(form, "hiding_spot")) : p.hiding_spot;
  run("UPDATE purchases SET stage = ?, hiding_spot = ? WHERE id = ?", stage, stage === "given" ? "" : spot, p.id);
  const back = backTo(form, "/purchases");
  backWithMsg(back, "ok", stage === "given" ? "Given! 🎉" : "Saved", back === "/purchases" ? "#closet" : "");
}
