import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { closeDb, dataDir, getSetting, schemaVersion, vacuumInto } from "./db";
import { readTar, writeTarFile, type TarEntry } from "./tar";

// Backups: the database plus uploaded photos, bundled as one .tar in DATA_DIR/backups.
// One is made every night (the newest few are kept) and admins can make, download and
// restore them from Settings → Server.

export const DEFAULT_KEEP = 7;
const NAME = /^wishes-\d{8}-\d{6}(-[a-z]+)?\.tar$/;
const UPLOAD_NAME = /^[A-Za-z0-9_-]{20,64}\.(png|jpg|webp|gif)$/;
const SQLITE_MAGIC = "SQLite format 3\0";

export type BackupFile = { name: string; size: number; created: number; kind: "auto" | "manual" | "before-restore" };

export function backupDir(): string {
  return path.join(dataDir(), "backups");
}

export function keepCount(): number {
  const n = Number(getSetting("backup_keep"));
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : DEFAULT_KEEP;
}

export function isBackupName(name: string): boolean {
  return NAME.test(name);
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

export function listBackups(): BackupFile[] {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(isBackupName)
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      const kind = name.includes("-auto") ? "auto" : name.includes("-before") ? "before-restore" : "manual";
      return { name, size: st.size, created: Math.floor(st.mtimeMs / 1000), kind } as BackupFile;
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

// The bundle itself: wishes.db, then every uploaded photo under uploads/, read one at a time.
function* backupEntries(dbFile: string): Generator<TarEntry> {
  yield { name: "wishes.db", data: fs.readFileSync(dbFile) };
  const up = path.join(dataDir(), "uploads");
  if (!fs.existsSync(up)) return;
  for (const f of fs.readdirSync(up).sort()) {
    if (!UPLOAD_NAME.test(f)) continue;
    const full = path.join(up, f);
    try {
      yield { name: `uploads/${f}`, data: fs.readFileSync(full), mtime: fs.statSync(full).mtimeMs / 1000 };
    } catch {
      /* removed while the backup ran */
    }
  }
}

// Writes a backup to `file`, streaming photos so memory use stays flat however many there are.
export function writeBackup(file: string) {
  const tmp = path.join(dataDir(), `.backup-${process.pid}-${Date.now()}.db`);
  try {
    vacuumInto(tmp);
    const fd = fs.openSync(file, "w");
    try {
      writeTarFile(fd, backupEntries(tmp), (f, b) => fs.writeSync(f, b));
    } finally {
      fs.closeSync(fd);
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

export function backupBytes(): Uint8Array {
  const out = path.join(dataDir(), `.bundle-${process.pid}-${Date.now()}.tar`);
  try {
    writeBackup(out);
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(out, { force: true });
  }
}

export function makeBackup(kind: BackupFile["kind"] = "manual", now = new Date()): BackupFile {
  fs.mkdirSync(backupDir(), { recursive: true });
  const suffix = kind === "auto" ? "-auto" : kind === "before-restore" ? "-before" : "";
  let name = `wishes-${stamp(now)}${suffix}.tar`;
  // Two in the same second (a double tap): nudge the stamp along.
  for (let i = 1; fs.existsSync(path.join(backupDir(), name)); i++) name = `wishes-${stamp(new Date(now.getTime() + i * 1000))}${suffix}.tar`;
  const file = path.join(backupDir(), name);
  writeBackup(`${file}.part`);
  fs.renameSync(`${file}.part`, file);
  return listBackups().find((b) => b.name === name)!;
}

// Keep the newest `keep` nightly backups. Ones made by hand (or just before a restore) stay until
// an admin deletes them.
export function pruneBackups(keep = keepCount()) {
  for (const b of listBackups().filter((x) => x.kind === "auto").slice(keep)) fs.rmSync(path.join(backupDir(), b.name), { force: true });
}

// Hourly sweep: one automatic backup a day.
export function nightlyBackup(now = new Date()): BackupFile | undefined {
  if (getSetting("backup_auto") === "0") return undefined;
  const last = listBackups().find((b) => b.kind === "auto");
  if (last && now.getTime() / 1000 - last.created < 20 * 3600) return undefined;
  const made = makeBackup("auto", now);
  pruneBackups();
  return made;
}

export function deleteBackup(name: string): boolean {
  if (!isBackupName(name)) return false;
  const file = path.join(backupDir(), name);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file);
  return true;
}

export function readBackup(name: string): Uint8Array | undefined {
  if (!isBackupName(name)) return undefined;
  const file = path.join(backupDir(), name);
  return fs.existsSync(file) ? fs.readFileSync(file) : undefined;
}

type Unpacked = { db: Uint8Array; uploads: TarEntry[] };

const isSqlite = (b: Uint8Array) => b.length > 100 && new TextDecoder().decode(b.subarray(0, 16)) === SQLITE_MAGIC;

// A backup .tar from Wishes, or a bare wishes.db.
export function unpackBackup(bytes: Uint8Array): { ok: true; value: Unpacked } | { ok: false; error: string } {
  if (isSqlite(bytes)) return { ok: true, value: { db: bytes, uploads: [] } };
  const entries = readTar(bytes);
  if (!entries) return { ok: false, error: "That isn't a Wishes backup. Pick a .tar made by Wishes, or a wishes.db file." };
  const db = entries.find((e) => e.name === "wishes.db");
  if (!db || !isSqlite(db.data)) return { ok: false, error: "That backup has no database in it." };
  const uploads = entries.filter((e) => e.name.startsWith("uploads/") && UPLOAD_NAME.test(e.name.slice(8)));
  return { ok: true, value: { db: db.data, uploads } };
}

// Opens the database copy on its own to check it's a Wishes database this version can run.
export function checkDatabase(file: string): { ok: true; people: number } | { ok: false; error: string } {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const v = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    if (v > schemaVersion()) return { ok: false, error: "That backup is from a newer Wishes. Update Wishes first, then restore." };
    const ok = (db.prepare("PRAGMA quick_check").get() as Record<string, string>)?.quick_check;
    if (ok !== "ok") return { ok: false, error: "That database is damaged." };
    const people = (db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
    if (!people) return { ok: false, error: "That backup has nobody in it." };
    return { ok: true, people };
  } catch {
    return { ok: false, error: "That isn't a Wishes database." };
  } finally {
    db?.close();
  }
}

// Swap in a backup. The current data is saved as a backup first, so a restore can be undone.
// Photos from the backup are added back; photos added since are left alone.
export function restoreBackup(bytes: Uint8Array): { ok: true; safety: string; people: number } | { ok: false; error: string } {
  const u = unpackBackup(bytes);
  if (!u.ok) return u;
  const dir = dataDir();
  const incoming = path.join(dir, `.restore-${process.pid}-${Date.now()}.db`);
  fs.writeFileSync(incoming, u.value.db);
  try {
    const check = checkDatabase(incoming);
    if (!check.ok) return check;
    const safety = makeBackup("before-restore");
    closeDb();
    const live = path.join(dir, "wishes.db");
    for (const f of [`${live}-wal`, `${live}-shm`]) fs.rmSync(f, { force: true });
    fs.renameSync(incoming, live);
    const up = path.join(dir, "uploads");
    fs.mkdirSync(up, { recursive: true });
    for (const e of u.value.uploads) {
      const dest = path.join(up, e.name.slice(8));
      if (!fs.existsSync(dest)) fs.writeFileSync(dest, e.data);
    }
    return { ok: true, safety: safety.name, people: check.people };
  } finally {
    fs.rmSync(incoming, { force: true });
  }
}
