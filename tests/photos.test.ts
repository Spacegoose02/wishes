import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testDb } from "./helpers";
import type * as Photos from "@/lib/photos";

// Pretend store: answers from this table instead of the internet.
const store = new Map<string, () => Response>();
vi.mock("@/lib/scrape/net", () => ({
  safeFetch: async (url: URL) => (store.get(url.toString()) ?? (() => new Response("nope", { status: 404 })))(),
}));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const png = () => new Response(PNG, { headers: { "content-type": "image/png" } });

let t: Awaited<ReturnType<typeof testDb>>;
let photos: typeof Photos;
let listId: number;

beforeAll(async () => {
  t = await testDb();
  photos = await import("@/lib/photos");
  listId = t.list(t.profileOf(t.user("Mia"))).id;
});
beforeEach(() => store.clear());

function wish(image: string): number {
  const id = t.item(listId).id;
  t.db.run("UPDATE items SET image_url = ? WHERE id = ?", image, id);
  return id;
}
const row = (id: number) =>
  t.db.get<{ image_url: string; image_source: string; image_cache_tried_at: number | null }>(
    "SELECT image_url, image_source, image_cache_tried_at FROM items WHERE id = ?", id)!;

describe("store photos", () => {
  it("copies a store picture onto the server and remembers where it came from", async () => {
    store.set("https://shop.example/a.png", png);
    const a = wish("https://shop.example/a.png");
    const b = wish("https://shop.example/a.png");
    expect(await photos.cacheStorePhotos()).toBe(2);
    expect(row(a).image_url).toMatch(/^\/uploads\/.+\.png$/);
    expect(row(a).image_source).toBe("https://shop.example/a.png");
    expect(row(b).image_url).toBe(row(a).image_url); // one file for both
  });

  it("reuses an earlier copy for the same picture", async () => {
    const first = row(wish("https://shop.example/a.png"));
    expect(first.image_url).toMatch(/^https:/);
    await photos.cacheStorePhotos(); // store is empty now, so this must come from the earlier copy
    const ids = t.db.all<{ image_url: string }>("SELECT DISTINCT image_url FROM items WHERE image_source = 'https://shop.example/a.png'");
    expect(ids).toHaveLength(1);
  });

  it("leaves pictures it can't use linked, and doesn't retry them every time", async () => {
    store.set("https://shop.example/page.html", () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    const page = wish("https://shop.example/page.html");
    const gone = wish("https://shop.example/gone.png");
    store.set("https://shop.example/huge.png", () => new Response(new Uint8Array(2_000_000)));
    const huge = wish("https://shop.example/huge.png");
    await photos.cacheStorePhotos();
    for (const id of [page, gone, huge]) {
      expect(row(id).image_url).toMatch(/^https:/);
      expect(row(id).image_cache_tried_at).not.toBeNull();
    }
    store.set("https://shop.example/gone.png", png);
    await photos.cacheStorePhotos();
    expect(row(gone).image_url).toMatch(/^https:/); // waits a week before trying again
  });

  it("tries again right away when a wish gets a new picture", async () => {
    const id = wish("https://shop.example/old.png");
    await photos.cacheStorePhotos();
    expect(row(id).image_cache_tried_at).not.toBeNull();
    store.set("https://shop.example/new.png", png);
    t.db.run("UPDATE items SET image_url = 'https://shop.example/new.png' WHERE id = ?", id);
    await photos.cacheStorePhotos();
    expect(row(id).image_url).toMatch(/^\/uploads\//);
  });
});
