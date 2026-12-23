import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Tokens from "@/lib/apitokens";
import type * as Shop from "@/lib/apishop";
import { openApiSpec } from "@/lib/openapi";

let t: Awaited<ReturnType<typeof testDb>>;
let tok: typeof Tokens;
let shop: typeof Shop;
const ORIGIN = "https://wishes.test";

beforeAll(async () => {
  t = await testDb();
  tok = await import("@/lib/apitokens");
  shop = await import("@/lib/apishop");
});

type W = { id: number; title: string; claim?: { status: string; claimed_by: string | null; still_needed: number } };

describe("API key scopes and limits", () => {
  it("old keys can only add; shop includes read; unknown scopes fall back to add", () => {
    const u = t.user("scoper");
    const r = tok.createApiToken(u.id, "Claude", ["read", "shop"]);
    if (!r.ok) throw new Error(r.error);
    const who = tok.apiCaller(`Bearer ${r.token}`)!;
    expect(who.scopes).toEqual(["read", "shop"]);
    expect(tok.hasScope(who.scopes, "add")).toBe(false);
    expect(tok.hasScope(["shop"], "read")).toBe(true);
    expect(tok.cleanScopes(["admin"])).toEqual(["add"]);
    const plain = tok.createApiToken(u.id, "Den Duty");
    if (!plain.ok) throw new Error(plain.error);
    expect(tok.apiCaller(`Bearer ${plain.token}`)!.scopes).toEqual(["add"]);
  });

  it("rate-limits each key on its own", () => {
    const now = 1_000_000;
    for (let i = 0; i < 3; i++) expect(tok.rateLimited(9991, now, 3)).toBe(false);
    expect(tok.rateLimited(9991, now, 3)).toBe(true);
    expect(tok.rateLimited(9992, now, 3)).toBe(false);
    expect(tok.rateLimited(9991, now + 61_000, 3)).toBe(false);
  });
});

describe("reading and shopping through the API", () => {
  it("shows shoppers the claims, and keeps the list's own person in the dark", () => {
    const mom = t.user("as-mom"), gran = t.user("as-gran");
    t.family("as-fam", mom, gran);
    const momList = t.list(t.profileOf(mom), { eventDate: "2099-12-25" });
    const bike = t.item(momList.id, "Bike");
    const surprise = t.item(momList.id, "Secret scarf");
    t.db.run("UPDATE items SET surprise = 1, added_by = ? WHERE id = ?", gran.id, surprise.id);

    // Gran claims the bike.
    expect(shop.apiClaim(gran, bike.id, {}, ORIGIN).status).toBe(200);
    expect(shop.apiClaim(gran, bike.id, {}, ORIGIN).status).toBe(200); // again: still hers

    const granView = shop.apiList(gran, momList.id, ORIGIN).body as { wishes: W[]; list: { role: string } };
    expect(granView.list.role).toBe("shopper");
    expect(granView.wishes.find((w) => w.id === bike.id)?.claim?.status).toBe("claimed_by_you");
    expect(granView.wishes.some((w) => w.id === surprise.id)).toBe(true);

    const momView = shop.apiList(mom, momList.id, ORIGIN).body as { wishes: W[]; list: { role: string } };
    expect(momView.list.role).toBe("mine");
    expect(momView.wishes.map((w) => w.id)).toEqual([bike.id]);
    expect(momView.wishes[0].claim).toBeUndefined();

    // Mom can't claim her own wish, and can't find the surprise.
    expect(shop.apiClaim(mom, bike.id, {}, ORIGIN).status).toBe(403);
    expect(shop.apiClaim(mom, surprise.id, {}, ORIGIN).status).toBe(404);
    expect(shop.apiBought(mom, surprise.id, {}, ORIGIN).status).toBe(404);

    // Search hides claims on wishes for the searcher.
    const s = shop.apiSearch(mom, "bike", ORIGIN).body as { wishes: W[] };
    expect(s.wishes[0].claim).toBeUndefined();
    const g = shop.apiSearch(gran, "bike", ORIGIN).body as { wishes: W[] };
    expect(g.wishes[0].claim?.status).toBe("claimed_by_you");

    // Lists: soonest event first, roles right.
    const lists = (shop.apiLists(gran, ORIGIN).body as { lists: { list_id: number; role: string }[] }).lists;
    expect(lists.find((l) => l.list_id === momList.id)?.role).toBe("shopper");
  });

  it("claims, splits and marks bought like the app does", () => {
    const dad = t.user("as-dad"), aunt = t.user("as-aunt"), uncle = t.user("as-uncle");
    t.family("as-fam2", dad, aunt, uncle);
    const kidList = t.list(t.profileOf(dad, "Leo"));
    const lego = t.item(kidList.id, "Lego");
    const cards = t.item(kidList.id, "Cards");
    t.db.run("UPDATE items SET quantity = 3 WHERE id = ?", cards.id);

    expect(shop.apiClaim(aunt, lego.id, {}, ORIGIN).status).toBe(200);
    const taken = shop.apiClaim(uncle, lego.id, {}, ORIGIN);
    expect(taken.status).toBe(409);
    expect(String(taken.body.error)).toContain("as-aunt");

    expect(shop.apiClaim(aunt, cards.id, { quantity: 2 }, ORIGIN).status).toBe(200);
    const part = shop.apiClaim(uncle, cards.id, { quantity: 2 }, ORIGIN).body as { wish: W };
    expect(part.wish.claim?.status).toBe("claimed_by_you");
    expect(part.wish.claim?.still_needed).toBe(0);
    expect(shop.apiClaim(dad, cards.id, {}, ORIGIN).status).toBe(409); // whole claim blocked by shares

    const bought = shop.apiBought(aunt, lego.id, { price_cents: 4999, store: "LEGO" }, ORIGIN);
    expect(bought.status).toBe(201);
    expect((bought.body as { wish: W }).wish.claim?.status).toBe("bought");
    expect(shop.apiBought(aunt, lego.id, {}, ORIGIN).status).toBe(409);
    // Dad runs Leo's list, so he sees the purchase as a manager.
    const dadView = shop.apiList(dad, kidList.id, ORIGIN).body as { wishes: W[]; list: { role: string } };
    expect(dadView.list.role).toBe("manager");
    expect(dadView.wishes.find((w) => w.id === lego.id)?.claim?.status).toBe("bought");
  });

  it("describes every route in the OpenAPI spec", () => {
    const spec = openApiSpec(ORIGIN);
    expect(spec.servers[0].url).toBe(`${ORIGIN}/api/v1`);
    expect(Object.keys(spec.paths).sort()).toEqual(["/kids", "/lists", "/lists/{id}", "/search", "/wishes", "/wishes/{id}/bought", "/wishes/{id}/claim"]);
  });
});
