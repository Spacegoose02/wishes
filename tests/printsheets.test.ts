import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Sheets from "@/lib/printsheets";
import type { ClaimRow } from "@/lib/shopviews";

let p: typeof Sheets;

beforeAll(async () => {
  await testDb();
  p = await import("@/lib/printsheets");
});

let n = 0;
const row = (o: Partial<ClaimRow>): ClaimRow => ({
  key: `k${++n}`, item_id: n, purchase_id: null, list_id: 1, title: "Gift", url: "", image_url: "", price_cents: 1000, quantity: 1,
  store: "", list_title: "Christmas", list_emoji: "🎄", event_date: null, for_profile_id: 1, for_name: "Leo", for_avatar: "fox",
  status: "tobuy", pending: false, tracking: "", carrier: "", expected_at: null, hiding_spot: "", ...o,
});

describe("print sheets", () => {
  const leoMia = [
    { profile_id: 1, name: "Leo", avatar: "fox", list_id: 1, occasion: "" },
    { profile_id: 2, name: "Mia", avatar: "owl", list_id: 2, occasion: "" },
  ];
  const rows = [
    row({ title: "Kite", store: "Target", price_cents: 2000, quantity: 2 }),
    row({ title: "Lego", url: "https://www.amazon.com/dp/1", price_cents: 5000 }),
    row({ title: "Socks" }),
    row({ title: "Bike", status: "bought", store: "Target", tracking: "1Z999", carrier: "UPS", purchase_id: 9 }),
    row({ title: "Puzzle", status: "arrived", for_profile_id: 2, for_name: "Mia", for_avatar: "owl", price_cents: 3000 }),
    row({ title: "Trampoline", status: "wrapped", price_cents: 4001, people: leoMia, hiding_spot: "Garage" }),
  ];

  it("falls back to the shopping list for an unknown sheet", () => {
    expect(p.sheetId("arrivals")).toBe("arrivals");
    expect(p.sheetId("nope")).toBe("shopping");
    expect(p.sheetId(undefined)).toBe("shopping");
  });

  it("shopping list: only gifts still to buy, by store, no-store last", () => {
    const s = p.buildSheet("shopping", rows);
    expect(s.count).toBe(3);
    expect(s.cents).toBe(2000 * 2 + 5000 + 1000);
    expect(s.groups.map((g) => [g.label, g.lines.map((l) => l.row.title)])).toEqual([
      ["Amazon", ["Lego"]],
      ["Target", ["Kite"]],
      ["No store or link", ["Socks"]],
    ]);
    expect(s.groups[1].cents).toBe(4000);
  });

  it("arrival checklist: only bought gifts that haven't arrived", () => {
    const s = p.buildSheet("arrivals", rows);
    expect(s.groups.flatMap((g) => g.lines.map((l) => l.row.title))).toEqual(["Bike"]);
    expect(s.groups[0].lines[0].forNames).toBe("Leo");
  });

  it("bought gifts: by person, a shared gift under each kid with their share", () => {
    const s = p.buildSheet("bought", rows);
    expect(s.count).toBe(3);
    // The whole sheet counts the shared gift once.
    expect(s.cents).toBe(1000 + 3000 + 4001);
    expect(s.groups.map((g) => [g.label, g.lines.map((l) => [l.row.title, l.cents])])).toEqual([
      ["Leo", [["Bike", 1000], ["Trampoline", 2001]]],
      ["Mia", [["Puzzle", 3000], ["Trampoline", 2000]]],
    ]);
    const tramp = s.groups[1].lines[1];
    expect(tramp.shareNote).toBe("half of the total");
    expect(tramp.forNames).toBe("Leo & Mia");
  });
});
