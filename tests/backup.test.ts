import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import { makeTar, readTar } from "@/lib/tar";
import type * as Backup from "@/lib/backup";

let t: Awaited<ReturnType<typeof testDb>>;
let bk: typeof Backup;

beforeAll(async () => {
  t = await testDb();
  bk = await import("@/lib/backup");
});

describe("tar", () => {
  it("round-trips files of any size", () => {
    const files = [
      { name: "wishes.db", data: new Uint8Array(1300).map((_, i) => i % 251) },
      { name: "uploads/empty.png", data: new Uint8Array(0) },
      { name: "uploads/x.gif", data: new TextEncoder().encode("GIF89a") },
    ];
    const tar = makeTar(files);
    expect(tar.length % 512).toBe(0);
    const back = readTar(tar)!;
    expect(back.map((e) => e.name)).toEqual(files.map((f) => f.name));
    expect(back.map((e) => Array.from(e.data))).toEqual(files.map((f) => Array.from(f.data)));
  });

  it("refuses things that aren't tar files", () => {
    const junk = new Uint8Array(1024).fill(7);
    expect(readTar(junk)).toBeNull();
    const tar = makeTar([{ name: "a", data: new Uint8Array(2000) }]);
    expect(readTar(tar.subarray(0, 1024))).toBeNull();
  });
});

describe("backups", () => {
  it("makes, lists, prunes and restores a backup with photos", () => {
    const ann = t.user("bk-ann");
    const up = path.join(t.db.dataDir(), "uploads");
    fs.mkdirSync(up, { recursive: true });
    const photo = "a".repeat(24) + ".png";
    fs.writeFileSync(path.join(up, photo), "png-bytes");

    const made = bk.makeBackup("manual");
    expect(bk.isBackupName(made.name)).toBe(true);
    expect(bk.listBackups().map((b) => b.name)).toContain(made.name);

    // Things change after the backup...
    t.db.run("UPDATE users SET name = 'Changed' WHERE id = ?", ann.id);
    fs.rmSync(path.join(up, photo));

    const r = bk.restoreBackup(bk.readBackup(made.name)!);
    expect(r.ok).toBe(true);
    // ...and the restore brings them back, after saving what was there.
    expect(t.db.get<{ name: string }>("SELECT name FROM users WHERE id = ?", ann.id)!.name).toBe("bk-ann");
    expect(fs.readFileSync(path.join(up, photo), "utf8")).toBe("png-bytes");
    expect(bk.listBackups().some((b) => b.kind === "before-restore")).toBe(true);
  });

  it("keeps only the newest nightly backups, and never prunes hand-made ones", () => {
    const start = new Date("2026-01-01T03:00:00Z").getTime();
    for (let d = 0; d < 4; d++) {
      const made = bk.nightlyBackup(new Date(start + d * 86400_000));
      // nightlyBackup uses file times to space them out; age each file to its pretend day.
      if (made) fs.utimesSync(path.join(bk.backupDir(), made.name), (start + d * 86400_000) / 1000, (start + d * 86400_000) / 1000);
    }
    bk.pruneBackups(2);
    const list = bk.listBackups();
    expect(list.filter((b) => b.kind === "auto")).toHaveLength(2);
    expect(list.some((b) => b.kind === "manual")).toBe(true);
  });

  it("won't restore something that isn't a Wishes backup", () => {
    const r = bk.restoreBackup(new TextEncoder().encode("hello"));
    expect(r.ok).toBe(false);
    const noDb = bk.restoreBackup(makeTar([{ name: "notes.txt", data: new Uint8Array(3) }]));
    expect(noDb).toEqual({ ok: false, error: "That backup has no database in it." });
  });
});
