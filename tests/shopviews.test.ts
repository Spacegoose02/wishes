import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Views from "@/lib/shopviews";
import { safeBack, withMsg } from "@/lib/back";

let t: Awaited<ReturnType<typeof testDb>>;
let v: typeof Views;

beforeAll(async () => {
  t = await testDb();
  v = await import("@/lib/shopviews");
});

const set = (id: number, sql: string, ...args: number[]) => t.db.run(`UPDATE items SET ${sql} WHERE id = ?`, ...args, id);

describe("who can use the shopping views", () => {
  it("keeps the list's own person out and drops shared wishes that are for the viewer", () => {
    const [mom, aunt, teen] = ["vmom", "vaunt", "vteen"].map(t.user);
    t.family("VFam", mom, aunt, teen);
    const teenList = t.list(t.profileOf(teen));
    const leo = t.list(t.profileOf(mom, "Leo"));
    const kite = t.item(teenList.id, "Kite");
    const bike = t.item(leo.id, "Bike");
    // The bike lives on Leo's list and is shared into the teen's list too.
    t.db.run("INSERT INTO item_shares (item_id, list_id) VALUES (?, ?)", bike.id, teenList.id);
    set(kite.id, "claimed_by = ?, claimed_name = 'vaunt'", aunt.id);

    expect(v.canShop(teen, teenList)).toBe(false);
    expect(v.shopItems(teen, teenList)).toEqual([]);
    // The teen can shop Leo's list, but not for the bike that's partly theirs.
    expect(v.shopItems(teen, leo).map((i) => i.title)).toEqual([]);

    const auntView = v.shopItems(aunt, teenList);
    expect(auntView.map((i) => [i.title, i.state]).sort()).toEqual([["Bike", "open"], ["Kite", "mine"]]);
    expect(auntView.find((i) => i.title === "Bike")!.from).toBe(teenList.id);
    expect(v.shopItems(mom, teenList).find((i) => i.title === "Kite")!.state).toBe("taken");
  });

  it("leaves out wishes still waiting for approval and archived ones", () => {
    const [a, b] = ["va", "vb"].map(t.user);
    t.family("VF2", a, b);
    const l = t.list(t.profileOf(a));
    t.item(l.id, "Keep");
    set(t.item(l.id, "Pending").id, "needs_approval = 1");
    set(t.item(l.id, "Old").id, "archived_at = 1");
    expect(v.shopItems(b, l).map((i) => i.title)).toEqual(["Keep"]);
  });

  it("splits bought wishes into mine and other people's", () => {
    const [kid, dad, mom, gran] = ["sbkid", "sbdad", "sbmom", "sbgran"].map(t.user);
    t.family("SBFam", kid, dad, mom, gran);
    const l = t.list(t.profileOf(kid));
    const buy = (title: string, ...who: [number, string][]) => {
      const it = t.item(l.id, title);
      set(it.id, "purchased = 1");
      for (const [uid, name] of who) t.db.run("INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name) VALUES (?, ?, ?, ?, ?)", it.id, l.id, title, uid, name);
    };
    buy("Mine", [dad.id, "sbdad"]);
    buy("Theirs", [mom.id, "sbmom"], [gran.id, "sbgran"]);
    buy("Both", [dad.id, "sbdad"], [mom.id, "sbmom"]);
    const items = v.shopItems(dad, l);
    const by = (title: string) => items.find((i) => i.title === title)!;
    expect(items.filter(v.boughtByMe).map((i) => i.title).sort()).toEqual(["Both", "Mine"]);
    expect(items.filter(v.boughtByOthers).map((i) => i.title)).toEqual(["Theirs"]);
    expect(by("Theirs").bought_by.sort()).toEqual(["sbgran", "sbmom"]);
    expect(by("Both")).toMatchObject({ mine_qty: 1, bought_by: ["sbmom"], bought_qty: 2 });
    expect(by("Mine").bought_by).toEqual([]);
  });
});

const fake = (o: Partial<Views.ShopItem>) => ({
  id: 1, title: "x", state: "open" as Views.ShopState, rank: null, must_have: 0, priority: 2, created_at: 0,
  price_cents: 1000 as number | null, quantity: 1, store: "", url: "", ...o,
});

describe("orders and groups", () => {
  it("puts open wishes first, then mine, then taken, then bought", () => {
    const items = [fake({ title: "b", state: "bought" }), fake({ title: "t", state: "taken" }), fake({ title: "m", state: "mine" }), fake({ title: "o", state: "open" })];
    expect(v.shoppingOrder(items).map((i) => i.title)).toEqual(["o", "m", "t", "b"]);
  });

  it("groups by priority with must-haves first", () => {
    const g = v.byPriority([fake({ title: "low", priority: 1 }), fake({ title: "must", must_have: 1, priority: 1 }), fake({ title: "top", priority: 3 })]);
    expect(g.map((x) => [x.id, x.items.map((i) => i.title)])).toEqual([["must", ["must"]], ["3", ["top"]], ["1", ["low"]]]);
  });

  it("works out the store from the wish or its link", () => {
    expect(v.storeOf({ store: "Target", url: "" })).toBe("Target");
    expect(v.storeOf({ store: "", url: "https://www.amazon.com/dp/1" })).toBe("Amazon");
    expect(v.storeOf({ store: "", url: "" })).toBe(v.NO_STORE);
  });

  it("groups by store, busiest first and no store last, with what's still to buy", () => {
    const g = v.byStore([
      fake({ title: "a", store: "", url: "" }),
      fake({ title: "b", store: "Target", state: "taken" }),
      fake({ title: "c", store: "Amazon" }),
      fake({ title: "d", store: "amazon", price_cents: 500, quantity: 2 }),
    ]);
    expect(g.map((x) => [x.label, x.openCount, x.openCents])).toEqual([["Amazon", 2, 2000], ["Target", 0, 0], [v.NO_STORE, 1, 1000]]);
  });

  it("puts prices in bands, cheapest first, no price last", () => {
    expect([999, 2500, 4999, 5000, 10000, null].map(v.bandOf)).toEqual(["u25", "25-50", "25-50", "50-100", "100+", "none"]);
    const g = v.byBudget([fake({ title: "big", price_cents: 20000 }), fake({ title: "none", price_cents: null }), fake({ title: "small", price_cents: 900 })], (id) => id);
    expect(g.map((x) => x.key)).toEqual(["u25", "100+", "none"]);
  });
});

describe("across lists", () => {
  it("lists my claims to buy and bought gifts by stage, leaving out things I got myself", () => {
    const [me, sis] = ["cme", "csis"].map(t.user);
    t.family("CFam", me, sis);
    const l = t.list(t.profileOf(sis));
    const mine = t.list(t.profileOf(me));
    const a = t.item(l.id, "Claimed");
    const b = t.item(l.id, "Wrapped one");
    set(a.id, "claimed_by = ?", me.id);
    set(b.id, "claimed_by = ?, purchased = 1", me.id);
    t.db.run("INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name, price_cents, stage) VALUES (?, ?, 'Wrapped one', ?, 'cme', 1500, 'wrapped')", b.id, l.id, me.id);
    t.db.run("INSERT INTO purchases (list_id, item_title, buyer_user_id, buyer_name) VALUES (?, 'For me', ?, 'cme')", mine.id, me.id);
    expect(v.myClaims(me).map((r) => [r.title, r.status, r.for_name])).toEqual([["Claimed", "tobuy", "csis"], ["Wrapped one", "wrapped", "csis"]]);
  });

  it("plans budgets with spent and claimed counted against them", () => {
    const [me, bro] = ["pme", "pbro"].map(t.user);
    t.family("PFam", me, bro);
    const broP = t.profileOf(bro);
    const l = t.list(broP);
    const year = new Date().getFullYear();
    t.db.run("INSERT INTO budgets (user_id, profile_id, occasion, year, amount_cents) VALUES (?, ?, '', ?, 5000)", me.id, broP, year);
    set(t.item(l.id, "Claimed", 2000).id, "claimed_by = ?", me.id);
    t.db.run("INSERT INTO purchases (list_id, item_title, buyer_user_id, buyer_name, price_cents) VALUES (?, 'Done', ?, 'pme', 4000)", l.id, me.id);
    const row = v.giftPlan(me, year, [{ id: broP, name: "pbro", avatar: "" }]).find((r) => r.profile_id === broP)!;
    expect([row.budget_cents, row.spent_cents, row.planned_cents, row.left_cents, row.over]).toEqual([5000, 4000, 2000, -1000, true]);
  });

  it("pairs siblings' lists for comparing", () => {
    const [mom, other] = ["smom", "sother"].map(t.user);
    t.family("SFam", mom, other);
    const leo = t.list(t.profileOf(mom, "Leo"), { occasion: "Christmas" });
    const mia = t.list(t.profileOf(mom, "Mia"), { occasion: "Christmas" });
    t.list(t.profileOf(other), { occasion: "Birthday" });
    const lists = v.comparableLists(other);
    expect(v.defaultPair(lists)!.map((l) => l.id).sort()).toEqual([leo.id, mia.id].sort());
    // Mom's own grown-up list isn't one she can shop.
    expect(v.comparableLists(mom).some((l) => l.profile_is_primary && l.owner_user_id === mom.id)).toBe(false);
  });

  it("groups all of a household's kids for comparing, one list each", () => {
    const [mom, other] = ["gmom", "gother"].map(t.user);
    t.family("GFam", mom, other);
    const leo = t.list(t.profileOf(mom, "Leo"), { occasion: "Christmas" });
    const mia = t.list(t.profileOf(mom, "Mia"), { occasion: "Christmas" });
    const avaP = t.profileOf(mom, "Ava");
    const ava = t.list(avaP, { occasion: "Christmas" });
    // Ava's birthday list is the same kid again, so it stays out of the first group.
    t.list(avaP, { occasion: "Birthday" });
    t.list(t.profileOf(other), { occasion: "Christmas" });
    const group = v.defaultGroup(v.comparableLists(other));
    expect(group.map((l) => l.id).sort()).toEqual([leo.id, mia.id, ava.id].sort());
    // The person a list is for never gets it to compare.
    expect(v.comparableLists(t.user("gnobody")).length).toBe(0);
  });

  it("says which other kids a shared wish is also for", () => {
    const side = (id: number, name: string, items: number[]) => ({ list: { id, profile_name: name }, items: items.map((i) => ({ id: i })) });
    const m = v.alsoOn([side(1, "Leo", [10, 11]), side(2, "Mia", [10, 12]), side(3, "Ava", [10, 11, 13])]);
    expect([...m.keys()].sort()).toEqual([10, 11]);
    expect(m.get(10)!.get(1)).toEqual(["Mia", "Ava"]);
    expect(m.get(11)!.get(3)).toEqual(["Leo"]);
    expect(m.get(11)!.has(2)).toBe(false);
  });
});

describe("going back to a shopping view", () => {
  it("only allows the shopping pages", () => {
    expect(safeBack("/lists/12/shop?view=store")).toBe("/lists/12/shop?view=store");
    expect(safeBack("/purchases/compare?a=1&b=2")).toBe("/purchases/compare?a=1&b=2");
    expect(safeBack("/purchases/compare?l=1&l=2&l=3")).toBe("/purchases/compare?l=1&l=2&l=3");
    expect(safeBack("/purchases/planner")).toBe("/purchases/planner");
    for (const bad of ["//evil.com", "https://evil.com/lists/1/shop", "/lists/1", "/purchases/../admin", "/lists/1/shop#x", "/purchases?x=<"]) {
      expect(safeBack(bad)).toBeUndefined();
    }
    expect(withMsg("/purchases/claims?show=tobuy", "ok", "Marked bought", "#item-3")).toBe("/purchases/claims?show=tobuy&ok=Marked%20bought#item-3");
  });
});
