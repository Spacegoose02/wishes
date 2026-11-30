import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import { sameProduct, urlKey } from "@/lib/urlkey";
import { crc32, makeZip } from "@/lib/zip";
import { canSeeAddress } from "@/lib/profile";
import type * as Reminders from "@/lib/reminders";
import type * as IdeaJar from "@/lib/ideajar";
import type * as Lookup from "@/lib/lookup";

let t: Awaited<ReturnType<typeof testDb>>;
let rm: typeof Reminders;
let jar: typeof IdeaJar;
let lookup: typeof Lookup;

beforeAll(async () => {
  t = await testDb();
  rm = await import("@/lib/reminders");
  jar = await import("@/lib/ideajar");
  lookup = await import("@/lib/lookup");
});

const DAY = 86400;

describe("claim nudges", () => {
  it("asks about claims left unbought for two weeks, then waits two weeks to ask again", () => {
    const [kid, aunt, uncle] = ["cn-kid", "cn-aunt", "cn-uncle"].map(t.user);
    t.family("ClaimFam", kid, aunt, uncle);
    const l = t.list(t.profileOf(kid));
    const [kite, drum, yoyo] = ["Kite", "Drum", "Yo-yo"].map((n) => t.item(l.id, n));
    const now = Date.now();
    const ago = (days: number) => Math.floor(now / 1000) - days * DAY;
    t.db.run("UPDATE items SET claimed_by = ?, claimed_at = ? WHERE id = ?", aunt.id, ago(20), kite.id);
    t.db.run("UPDATE items SET claimed_by = ?, claimed_at = ? WHERE id = ?", aunt.id, ago(3), drum.id);
    // Bought already: no nudge.
    t.db.run("UPDATE items SET claimed_by = ?, claimed_at = ? WHERE id = ?", uncle.id, ago(30), yoyo.id);
    t.db.run("INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name) VALUES (?, ?, 'Yo-yo', ?, 'cn-uncle')", yoyo.id, l.id, uncle.id);

    expect(rm.sendClaimNudges(now)).toBe(1);
    expect(t.notes(aunt)).toEqual(["Did you get Kite? You said you'd get it a while ago. Mark it bought, or unclaim it so someone else can."]);
    expect(t.notes(uncle)).toEqual([]);
    expect(t.notes(kid)).toEqual([]);
    expect(rm.sendClaimNudges(now + DAY * 1000)).toBe(0);
    // Two weeks on, both are old enough.
    expect(rm.sendClaimNudges(now + 15 * DAY * 1000)).toBe(1);
    expect(t.notes(aunt).at(-1)).toBe("Did you get these? Kite, Drum. Mark them bought, or unclaim the ones you won't get so someone else can.");
  });
});

describe("shipping address", () => {
  it("is for managers and involved shoppers, never the person themselves", () => {
    expect(canSeeAddress({ recipient: true, manager: true, involved: true })).toBe(false);
    expect(canSeeAddress({ recipient: false, manager: true, involved: false })).toBe(true);
    expect(canSeeAddress({ recipient: false, manager: false, involved: true })).toBe(true);
    expect(canSeeAddress({ recipient: false, manager: false, involved: false })).toBe(false);
  });
});

describe("idea jar", () => {
  it("keeps ideas private to the giver and only for people they can shop for", () => {
    const [mom, gran, stranger] = ["ij-mom", "ij-gran", "ij-stranger"].map(t.user);
    t.family("JarFam", mom, gran);
    const momProfile = t.profileOf(mom);
    const gift = jar.addIdea(gran.id, momProfile, { title: " Blue scarf ", url: "https://shop.example/scarf", price_cents: 2500, notes: "" });
    expect(gift.ok).toBe(true);
    expect(jar.addIdea(gran.id, momProfile, { title: "  ", url: "", price_cents: null, notes: "" })).toEqual({ ok: false, error: "Give the idea a name." });
    expect(jar.addIdea(stranger.id, momProfile, { title: "x", url: "", price_cents: null, notes: "" })).toEqual({ ok: false, error: "Pick someone from your families." });
    // Not javascript: links.
    const bad = jar.addIdea(gran.id, momProfile, { title: "Odd", url: "javascript:alert(1)", price_cents: null, notes: "" });
    expect(bad.ok && jar.getIdea(gran.id, bad.id)!.url).toBe("");
    expect(jar.ideasFor(gran.id).map((i) => i.title)).toEqual(["Odd", "Blue scarf"]);
    expect(jar.ideasFor(mom.id)).toEqual([]);
    expect(jar.jarPeople(gran.id).some((p) => p.id === t.profileOf(gran))).toBe(false);
    // Only the giver can remove it.
    const id = (gift as { id: number }).id;
    expect(jar.removeIdea(mom.id, id)).toBe(false);
    expect(jar.removeIdea(gran.id, id)).toBe(true);
  });

  it("offers the person's lists as surprise targets, soonest first", () => {
    const [dad, kidGiver] = ["ij-dad", "ij-giver"].map(t.user);
    t.family("JarFam2", dad, kidGiver);
    const p = t.profileOf(dad);
    const later = t.list(p, { eventDate: "2099-12-25" });
    const soon = t.list(p, { eventDate: "2098-06-01" });
    expect(jar.surpriseTargets(kidGiver, p).map((l) => l.id)).toEqual([soon.id, later.id]);
    expect(jar.surpriseTargets(dad, p)).toEqual([]);
  });
});

describe("same product links", () => {
  it.each([
    ["https://www.amazon.com/Some-Slug/dp/B0ABCDEF12/ref=sr_1_1?th=1", "https://amazon.com/dp/b0abcdef12", true],
    ["https://www.target.com/p/lego-set/-/A-123?preselect=1#reviews", "https://target.com/p/lego-set/-/A-123/", true],
    ["https://shop.example/item?pid=42&utm_source=x", "https://shop.example/item?pid=43", false],
    ["https://a.example/thing", "https://b.example/thing", false],
  ])("%s vs %s", (a, b, same) => {
    expect(sameProduct(a, b)).toBe(same);
  });

  it("ignores things that aren't web links", () => {
    expect(urlKey("javascript:alert(1)")).toBe("");
    expect(urlKey("not a url")).toBe("");
  });

  it("finds a page on lists the person can see, but not surprises for them", () => {
    const [ava, ben] = ["lk-ava", "lk-ben"].map(t.user);
    t.family("LookFam", ava, ben);
    const l = t.list(t.profileOf(ava));
    const shoes = t.item(l.id, "Shoes");
    t.db.run("UPDATE items SET url = 'https://www.example-shoes.com/p/runner?utm=1' WHERE id = ?", shoes.id);
    const secret = t.item(l.id, "Secret");
    t.db.run("UPDATE items SET url = 'https://example-gifts.com/x', surprise = 1 WHERE id = ?", secret.id);
    expect(lookup.findByUrl(ben, "https://example-shoes.com/p/runner").map((f) => [f.item_id, f.mine])).toEqual([[shoes.id, false]]);
    expect(lookup.findByUrl(ava, "https://example-shoes.com/p/runner").map((f) => f.mine)).toEqual([true]);
    expect(lookup.findByUrl(ben, "https://example-gifts.com/x")).toHaveLength(1);
    expect(lookup.findByUrl(ava, "https://example-gifts.com/x")).toEqual([]);
    const outsider = t.user("lk-out");
    expect(lookup.findByUrl(outsider, "https://example-shoes.com/p/runner")).toEqual([]);
  });
});

describe("zip", () => {
  it("computes CRC-32 like everyone else", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
  });

  it("makes archives unzip can read", () => {
    const zip = makeZip([
      { name: "manifest.json", data: new TextEncoder().encode('{"a":1}') },
      { name: "icons/icon-16.png", data: new Uint8Array([1, 2, 3]) },
    ]);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "wishes-zip-")), "x.zip");
    fs.writeFileSync(file, zip);
    let out = "";
    try {
      out = execFileSync("unzip", ["-t", file], { encoding: "utf8" });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return; // no unzip here; CRC test above still runs
      throw e;
    }
    expect(out).toContain("No errors detected");
  });
});
