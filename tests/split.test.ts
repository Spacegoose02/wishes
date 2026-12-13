import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import { shareFor, shareWord, splitAmong, splitCents } from "@/lib/split";
import type * as Views from "@/lib/shopviews";
import type * as Shopping from "@/lib/shopping";

let t: Awaited<ReturnType<typeof testDb>>;
let v: typeof Views;
let sh: typeof Shopping;

beforeAll(async () => {
  t = await testDb();
  v = await import("@/lib/shopviews");
  sh = await import("@/lib/shopping");
});

describe("splitting a shared wish's cost", () => {
  it("splits into whole cents that add back up to the price", () => {
    expect(splitCents(11699, 2)).toEqual([5850, 5849]);
    expect(splitCents(1000, 3)).toEqual([334, 333, 333]);
    expect(splitCents(500, 1)).toEqual([500]);
    expect(splitCents(0, 2)).toEqual([0, 0]);
  });

  it("gives the whole price to one person, an even share to each sharer, and counts a kid once", () => {
    const home = { profile_id: 1, name: "Leo", avatar: "", list_id: 10, occasion: "" };
    expect(splitAmong(2000, home).map((s) => [s.name, s.cents, s.of])).toEqual([["Leo", 2000, 1]]);
    const mia = { ...home, profile_id: 2, name: "Mia", list_id: 11 };
    const leoAgain = { ...home, list_id: 12 };
    expect(splitAmong(2001, home, [home, mia, leoAgain]).map((s) => [s.name, s.cents, s.of])).toEqual([["Leo", 1001, 2], ["Mia", 1000, 2]]);
    expect(shareFor(2001, 2, [home, mia])).toBe(1000);
    expect(shareFor(2001, 3, [home, mia])).toBe(0);
    expect(shareFor(2001, 3, undefined)).toBe(2001);
    expect([2, 3, 4, 5].map(shareWord)).toEqual(["half", "a third", "a quarter", "1/5"]);
  });
});

// Leo and Mia's shared dollhouse, claimed (and later bought) by their aunt.
function dollhouse(tag: string) {
  const [mom, aunt] = [`${tag}mom`, `${tag}aunt`].map(t.user);
  t.family(`${tag}Fam`, mom, aunt);
  const leoP = t.profileOf(mom, `Leo${tag}`);
  const miaP = t.profileOf(mom, `Mia${tag}`);
  const leo = t.list(leoP, { occasion: "Christmas" });
  const mia = t.list(miaP, { occasion: "Christmas" });
  const house = t.item(leo.id, "Dollhouse", 11699);
  t.db.run("INSERT INTO item_shares (item_id, list_id) VALUES (?, ?)", house.id, mia.id);
  const kite = t.item(mia.id, "Kite", 1000);
  t.db.run("UPDATE items SET claimed_by = ? WHERE id IN (?, ?)", aunt.id, house.id, kite.id);
  return { mom, aunt, leoP, miaP, leo, mia, house, kite };
}

const buy = (itemId: number, listId: number, buyer: number, cents: number) =>
  t.db.run("INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name, price_cents) VALUES (?, ?, 'x', ?, 'x', ?)", itemId, listId, buyer, cents);

describe("per-person totals with a shared wish", () => {
  it("splits a claimed shared wish in the gift planner, keeping the grand total once", () => {
    const { aunt, leoP, miaP } = dollhouse("p");
    const year = new Date().getFullYear();
    t.db.run("INSERT INTO budgets (user_id, profile_id, occasion, year, amount_cents) VALUES (?, ?, '', ?, 10000)", aunt.id, miaP, year);
    const plan = v.giftPlan(aunt, year, []);
    const leo = plan.find((r) => r.profile_id === leoP)!;
    const mia = plan.find((r) => r.profile_id === miaP)!;
    expect([leo.planned_cents, leo.gifts]).toEqual([5850, 1]);
    expect([mia.planned_cents, mia.gifts, mia.left_cents]).toEqual([5849 + 1000, 2, 10000 - 6849]);
    expect(mia.planned.find((p) => p.title === "Dollhouse")!.share).toMatchObject({ of: 2, cents: 5849 });
    expect(plan.reduce((s, r) => s + r.planned_cents, 0)).toBe(11699 + 1000);
  });

  it("shows a shared claim under each kid in My claims with their share", () => {
    const { aunt, leoP, miaP } = dollhouse("c");
    const rows = v.myClaims(aunt);
    // Still one claim, so counts and "still to buy" don't double up.
    expect(rows.map((r) => r.title).sort()).toEqual(["Dollhouse", "Kite"]);
    const house = rows.find((r) => r.title === "Dollhouse")!;
    expect(v.claimShares(house).map((s) => [s.profile_id, s.cents])).toEqual([[leoP, 5850], [miaP, 5849]]);
  });

  it("splits spending and budgets once a shared wish is bought", () => {
    const { aunt, leoP, miaP, leo, house } = dollhouse("s");
    const year = new Date().getFullYear();
    t.db.run("UPDATE items SET purchased = 1 WHERE id = ?", house.id);
    buy(house.id, leo.id, aunt.id, 11699);
    t.db.run("INSERT INTO budgets (user_id, profile_id, occasion, year, amount_cents) VALUES (?, ?, 'christmas', ?, 5000)", aunt.id, miaP, year);
    const spend = sh.spendByPerson(aunt.id, year);
    expect(spend.map((s) => [s.profile_id, s.spent_cents, s.gifts])).toEqual([[leoP, 5850, 1], [miaP, 5849, 1]]);
    const b = sh.budgetsFor(aunt.id, year).find((x) => x.profile_id === miaP)!;
    expect([b.spent_cents, b.over]).toEqual([5849, true]);
    // The bought dollhouse is no longer "to buy"; only Mia's kite is claimed for her now.
    expect(sh.claimedFor(sh.toBuy(aunt), miaP)).toBe(1000);
    expect(sh.claimedFor(sh.toBuy(aunt), leoP)).toBe(0);
    const bought = v.myClaims(aunt).find((r) => r.title === "x")!;
    expect(v.claimShares(bought).map((s) => s.cents)).toEqual([5850, 5849]);
  });

  it("counts only each sibling's share when comparing them", () => {
    const { aunt, leo, mia } = dollhouse("k");
    const side = (l: typeof leo) => {
      const items = v.shopItems(aunt, l);
      return v.sideStats(items, aunt.id, v.myBoughtCents(aunt.id, items, l.profile_id), l.profile_id);
    };
    const a = side(leo);
    const b = side(mia);
    expect([a.mineCents, a.coveredCents, a.sharedCount]).toEqual([5850, 5850, 1]);
    expect([b.mineCents, b.coveredCents, b.sharedCount]).toEqual([5849 + 1000, 5849 + 1000, 1]);
  });
});
