import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Co from "@/lib/coparents";

let t: Awaited<ReturnType<typeof testDb>>;
let c: typeof Co;

beforeAll(async () => {
  t = await testDb();
  c = await import("@/lib/coparents");
});

const claim = (itemId: number, uid: number, name: string) => t.db.run("UPDATE items SET claimed_by = ?, claimed_name = ? WHERE id = ?", uid, name, itemId);
const buy = (itemId: number, listId: number, uid: number, name: string, cents = 1000) => {
  t.db.run("UPDATE items SET purchased = 1 WHERE id = ?", itemId);
  t.db.run("INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name, price_cents) VALUES (?, ?, 'x', ?, ?, ?)", itemId, listId, uid, name, cents);
};

describe("co-parents see their kids as one", () => {
  it("finds the kids each parent runs and who the other parent is", () => {
    const [dad, mom, gran] = ["cdad", "cmom", "cgran"].map(t.user);
    t.family("CoFam", dad, mom, gran);
    const leo = t.profileOf(dad, "Leo");
    const mia = t.profileOf(dad, "Mia");
    const leoList = t.list(leo);
    t.list(mia);
    // Mom co-owns Leo's list only.
    t.db.run("INSERT INTO list_owners (list_id, user_id) VALUES (?, ?)", leoList.id, mom.id);

    expect(c.managedKids(dad.id).map((k) => k.name)).toEqual(["Leo", "Mia"]);
    expect(c.managedKids(mom.id).map((k) => k.name)).toEqual(["Leo"]);
    expect(c.managedKids(mom.id)[0].parents.map((p) => p.name)).toEqual(["cdad", "cmom"]);
    expect(c.coParents(dad.id)).toEqual([{ id: mom.id, name: "cmom" }]);
    expect(c.managedKids(gran.id)).toEqual([]);
  });

  it("shows both parents' claims and purchases, and everyone else's, with per-kid totals", () => {
    const [dad, mom, gran] = ["tdad", "tmom", "tgran"].map(t.user);
    t.family("TFam", dad, mom, gran);
    const leo = t.list(t.profileOf(dad, "TLeo"));
    const mia = t.list(t.profileOf(dad, "TMia"));
    for (const l of [leo, mia]) t.db.run("INSERT INTO list_owners (list_id, user_id) VALUES (?, ?)", l.id, mom.id);
    const bike = t.item(leo.id, "Bike", 5000);
    const kite = t.item(leo.id, "Kite", 2000);
    const doll = t.item(mia.id, "Doll", 3000);
    const game = t.item(mia.id, "Game", 4000);
    t.item(mia.id, "Open", 999);
    claim(bike.id, dad.id, "tdad");
    buy(kite.id, leo.id, mom.id, "tmom", 2000);
    claim(doll.id, mom.id, "tmom");
    buy(game.id, mia.id, gran.id, "tgran", 4000);

    // Mom sees dad's claim too, and dad sees mom's: one view of the kids.
    for (const viewer of [dad, mom]) {
      const rows = c.kidsClaims(viewer);
      expect(rows.map((r) => [r.title, r.status, r.buyer_name]).sort()).toEqual([
        ["Bike", "tobuy", "tdad"], ["Doll", "tobuy", "tmom"], ["x", "bought", "tgran"], ["x", "bought", "tmom"],
      ]);
    }

    const totals = c.kidTotals(c.managedKids(mom.id), c.kidsClaims(mom));
    const leoT = totals.find((x) => x.kid.name === "TLeo")!;
    expect([leoT.spent_cents, leoT.planned_cents, leoT.gifts]).toEqual([2000, 5000, 2]);
    expect(leoT.by.map((b) => [b.name, b.parent, b.spent_cents, b.planned_cents])).toEqual([["tdad", true, 0, 5000], ["tmom", true, 2000, 0]]);
    const miaT = totals.find((x) => x.kid.name === "TMia")!;
    expect(miaT.by.map((b) => [b.name, b.parent])).toEqual([["tmom", true], ["tgran", false]]);
    expect(miaT.spent_cents + miaT.planned_cents).toBe(7000);

    // Gran isn't a parent: she has no kids' view.
    expect(c.kidsClaims(gran)).toEqual([]);
  });

  it("splits a wish shared between siblings and leaves out lists the parent can't open", () => {
    const [dad, mom] = ["sdad", "smom"].map(t.user);
    t.family("SFam", dad, mom);
    const leo = t.list(t.profileOf(dad, "SLeo"));
    const mia = t.list(t.profileOf(dad, "SMia"));
    const secret = t.list(t.profileOf(mom, "SBaby"));
    t.db.run("UPDATE lists SET visibility = 'private' WHERE id = ?", secret.id);
    const tramp = t.item(leo.id, "Trampoline", 10000);
    t.db.run("INSERT INTO item_shares (item_id, list_id) VALUES (?, ?)", tramp.id, mia.id);
    claim(tramp.id, dad.id, "sdad");
    claim(t.item(secret.id, "Rattle", 500).id, mom.id, "smom");

    const kids = c.managedKids(dad.id);
    const totals = c.kidTotals(kids, c.kidsClaims(dad, kids));
    expect(totals.map((x) => [x.kid.name, x.planned_cents])).toEqual([["SLeo", 5000], ["SMia", 5000]]);
    // Dad doesn't run SBaby and can't open her private list.
    expect(c.kidsClaims(dad).map((r) => r.title)).toEqual(["Trampoline"]);
  });
});
