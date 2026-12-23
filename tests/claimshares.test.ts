import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Shares from "@/lib/claimshares";
import type * as Views from "@/lib/shopviews";

let t: Awaited<ReturnType<typeof testDb>>;
let cs: typeof Shares;
let sv: typeof Views;

beforeAll(async () => {
  t = await testDb();
  cs = await import("@/lib/claimshares");
  sv = await import("@/lib/shopviews");
});

describe("splitting a wish between shoppers", () => {
  it("lets several people each take some, and never more than is left", () => {
    const mom = t.user("cs-mom"), gran = t.user("cs-gran"), uncle = t.user("cs-uncle");
    t.family("cs-fam", mom, gran, uncle);
    const list = t.list(t.profileOf(mom, "Mia"));
    const it = t.item(list.id, "Card packs");
    t.db.run("UPDATE items SET quantity = 3 WHERE id = ?", it.id);
    const item = { ...it, quantity: 3 };

    expect(cs.setShare(item, gran, 2)).toEqual({ ok: true, quantity: 2 });
    expect(cs.setShare(item, uncle, 5)).toEqual({ ok: true, quantity: 1 }); // only 1 left
    expect(cs.openQty(item)).toBe(0);
    expect(cs.setShare(item, mom, 1).ok).toBe(false);
    expect(cs.shareLine(cs.sharesOf(it.id), gran.id, 0)).toBe("You're getting 2, cs-uncle is getting 1");

    // Fully covered counts as claimed in the shopping views; your own share counts as yours.
    const full = sv.shopItems(mom, list).find((i) => i.id === it.id)!;
    expect(full.state).toBe("taken");
    expect(sv.shopItems(gran, list).find((i) => i.id === it.id)!.state).toBe("mine");

    // Buying comes off the share; letting a share go frees it up.
    cs.shareBought(it.id, gran.id, 1);
    expect(cs.sharesOf(it.id).find((s) => s.user_id === gran.id)?.quantity).toBe(1);
    expect(cs.setShare(item, uncle, 0)).toEqual({ ok: true, quantity: 0 });
    expect(cs.openQty(item)).toBe(2);
  });

  it("doesn't split a wish someone claimed whole, or one asking for just one", () => {
    const a = t.user("cs-a"), b = t.user("cs-b");
    const list = t.list(t.profileOf(a));
    const one = t.item(list.id, "Bike");
    expect(cs.canSplit(one)).toBe(false);
    const many = { ...t.item(list.id, "Socks"), quantity: 4, claimed_by: a.id };
    expect(cs.setShare(many, b, 1).ok).toBe(false);
  });
});
