import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Sweep from "@/lib/uploadsweep";
import type * as Uploads from "@/lib/uploads";

let t: Awaited<ReturnType<typeof testDb>>;
let sw: typeof Sweep;
let up: typeof Uploads;

beforeAll(async () => {
  t = await testDb();
  sw = await import("@/lib/uploadsweep");
  up = await import("@/lib/uploads");
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("unused photo sweep", () => {
  it("removes old photos nothing points at and keeps the rest", () => {
    const ann = t.user("sweep-ann");
    const list = t.list(t.profileOf(ann));
    const used = (up.saveImage(PNG) as { url: string }).url;
    const orphan = (up.saveImage(PNG) as { url: string }).url;
    const fresh = (up.saveImage(PNG) as { url: string }).url;
    t.db.run("UPDATE items SET image_url = ? WHERE id = ?", used, t.item(list.id, "Kite").id);
    const file = (u: string) => path.join(process.env.DATA_DIR!, "uploads", u.slice("/uploads/".length));
    const old = (Date.now() - sw.ORPHAN_GRACE_MS - 60_000) / 1000;
    fs.utimesSync(file(used), old, old);
    fs.utimesSync(file(orphan), old, old);

    expect(sw.referencedUploads().has(used.slice("/uploads/".length))).toBe(true);
    expect(sw.sweepUploads()).toBe(1);
    expect(fs.existsSync(file(used))).toBe(true);
    expect(fs.existsSync(file(orphan))).toBe(false);
    expect(fs.existsSync(file(fresh))).toBe(true); // too new: its wish may not be saved yet
  });
});
