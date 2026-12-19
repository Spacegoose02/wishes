import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Search from "@/lib/search";
import type * as Shared from "@/lib/sharedwishes";

let t: Awaited<ReturnType<typeof testDb>>;
let s: typeof Search;
let sh: typeof Shared;

beforeAll(async () => {
  t = await testDb();
  s = await import("@/lib/search");
  sh = await import("@/lib/sharedwishes");
});

const titles = (r: ReturnType<typeof Search.searchAllLists>) =>
  Object.fromEntries(r.groups.map((g) => [g.name, g.hits.map((h) => h.item.title)]));

describe("search all lists", () => {
  it("finds wishes on every list the person can see, grouped by kid", () => {
    const mom = t.user("smom");
    const gran = t.user("sgran");
    const other = t.user("sstranger");
    t.family("sfam", mom, gran);
    const leo = t.list(t.profileOf(mom, "Leo"));
    const mia = t.list(t.profileOf(mom, "Mia"));
    const strangerList = t.list(t.profileOf(other, "Zed"));
    t.item(leo.id, "LEGO castle");
    t.item(leo.id, "Bike");
    const blocks = t.item(mia.id, "Blocks");
    t.db.run("UPDATE items SET store = 'Lego Store', color = 'red' WHERE id = ?", blocks.id);
    t.item(strangerList.id, "LEGO rocket");

    // Gran shops from both kids' lists, and never sees a stranger's.
    expect(titles(s.searchAllLists(gran.id, "lego"))).toEqual({ Leo: ["LEGO castle"], Mia: ["Blocks"] });
    expect(titles(s.searchAllLists(gran.id, "RED"))).toEqual({ Mia: ["Blocks"] });
    expect(s.searchAllLists(gran.id, "  ").total).toBe(0);
    // Mom manages them.
    expect(s.searchAllLists(mom.id, "lego").total).toBe(2);
  });

  it("hides surprises from the list's own person and unapproved wishes from shoppers", () => {
    const me = t.user("sme");
    const aunt = t.user("saunt");
    t.family("sfam2", me, aunt);
    const mine = t.list(t.profileOf(me));
    const surprise = t.item(mine.id, "Secret drone");
    t.db.run("UPDATE items SET surprise = 1 WHERE id = ?", surprise.id);
    const pending = t.item(mine.id, "Drone pending");
    t.db.run("UPDATE items SET needs_approval = 1 WHERE id = ?", pending.id);

    expect(titles(s.searchAllLists(me.id, "drone"))).toEqual({ sme: ["Drone pending"] });
    expect(s.searchAllLists(me.id, "drone").groups[0].mine).toBe(true);
    expect(titles(s.searchAllLists(aunt.id, "drone"))).toEqual({ sme: ["Secret drone"] });
  });

  it("shows a shared wish under each kid it's for", () => {
    const dad = t.user("sdad");
    const ava = t.list(t.profileOf(dad, "Ava"));
    const ben = t.list(t.profileOf(dad, "Ben"));
    const tramp = t.item(ava.id, "Trampoline");
    sh.setShares(tramp, [ben.id], dad.id);
    expect(titles(s.searchAllLists(dad.id, "tramp"))).toEqual({ Ava: ["Trampoline"], Ben: ["Trampoline"] });
  });
});
