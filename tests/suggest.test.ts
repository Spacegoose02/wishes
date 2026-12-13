import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Suggest from "@/lib/suggest";
import type { Item } from "@/lib/types";
import type { WishFields } from "@/lib/wishes";

let t: Awaited<ReturnType<typeof testDb>>;
let sg: typeof Suggest;

beforeAll(async () => {
  t = await testDb();
  sg = await import("@/lib/suggest");
});

const wish = (title: string): WishFields => ({
  title, url: "", store: "", price: 2500, image_url: "", notes: "", priority: 2, quantity: 1,
  category: "other", variant: "", color: "", size: "",
});
const load = (id: number) => t.db.get<Item>("SELECT * FROM items WHERE id = ?", id)!;

describe("suggest a wish", () => {
  it("waits for the list's owner, who gets a note, and stays out of the shoppers' count", () => {
    const me = t.user("hubby");
    const wife = t.user("wifey");
    t.family("home", me, wife);
    const hers = t.list(t.profileOf(wife));
    const id = sg.suggestWish(me, hers, wish("Kayak"));
    const it = load(id);
    expect(it.needs_approval).toBe(1);
    expect(it.suggested).toBe(1);
    expect(it.added_by).toBe(me.id);
    expect(t.access.getList(hers.id)!.item_count).toBe(0);
    expect(t.notes(wife)).toEqual([`hubby suggested "Kayak" for your list. Approve it to add it.`]);
    expect(t.notes(me)).toEqual([]);
  });

  it("goes to every grown-up managing a kid's list, but not to the suggester", () => {
    const mom = t.user("mom");
    const dad = t.user("dad");
    const gran = t.user("gran");
    t.family("kids", mom, dad, gran);
    const kid = t.list(t.profileOf(mom, "Leo"));
    t.db.run("INSERT INTO list_owners (list_id, user_id) VALUES (?, ?)", kid.id, dad.id);
    sg.suggestWish(gran, t.access.getList(kid.id)!, wish("Lego"));
    expect(t.notes(mom)).toEqual([`gran suggested "Lego" for Leo's list. Approve it to add it.`]);
    expect(t.notes(dad)).toHaveLength(1);
    expect(t.notes(gran)).toEqual([]);
  });

  it("only the suggester sees and can take back their pending suggestion", () => {
    const a = t.user("sug-a");
    const b = t.user("sug-b");
    const c = t.user("sug-c");
    t.family("trio", a, b, c);
    const l = t.list(t.profileOf(b));
    const id = sg.suggestWish(a, l, wish("Scarf"));
    expect(sg.mySuggestion(a.id, load(id))).toBe(true);
    expect(sg.mySuggestion(c.id, load(id))).toBe(false);
    expect(sg.withdrawSuggestion(c.id, id)).toBe(false);
    expect(sg.withdrawSuggestion(a.id, id)).toBe(true);
    expect(t.db.get("SELECT 1 FROM items WHERE id = ?", id)).toBeUndefined();
  });

  it("tells the suggester when it's approved, and can't be taken back after", () => {
    const a = t.user("ok-a");
    const b = t.user("ok-b");
    t.family("pair", a, b);
    const l = t.list(t.profileOf(b));
    const id = sg.suggestWish(a, l, wish("Mug"));
    sg.suggestionApproved(load(id), b, l);
    t.db.run("UPDATE items SET needs_approval = 0 WHERE id = ?", id);
    expect(t.notes(a)).toEqual([`ok-b added your suggestion "Mug" to ok-b's list.`]);
    expect(sg.withdrawSuggestion(a.id, id)).toBe(false);
    expect(sg.isPendingSuggestion(load(id))).toBe(false);
  });

  it("kid-mode wishes aren't suggestions", () => {
    const p = t.user("kidmode");
    const l = t.list(t.profileOf(p, "Mia"));
    const it = t.item(l.id, "Drawing");
    t.db.run("UPDATE items SET needs_approval = 1, added_by = ? WHERE id = ?", p.id, it.id);
    expect(sg.isPendingSuggestion(load(it.id))).toBe(false);
  });
});
