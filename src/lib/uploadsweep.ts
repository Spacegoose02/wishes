import "server-only";
import fs from "node:fs";
import path from "node:path";
import { all, dataDir } from "./db";

// Photos nobody points at any more (a wish deleted, a picture replaced) are removed, so the
// uploads folder and every nightly backup stop growing forever. A file is only removed once it's
// a couple of days old: a photo picked on a form, or cut out of a screenshot, lives in uploads/
// before the wish that uses it is saved.

const NAME = /\/uploads\/([A-Za-z0-9_-]{20,64}\.(?:png|jpg|webp|gif))/g;
export const ORPHAN_GRACE_MS = 2 * 86_400_000;

// Every uploads/ file named anywhere in the database, in any text column of any table.
export function referencedUploads(): Set<string> {
  const used = new Set<string>();
  const tables = all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
  for (const { name: t } of tables) {
    const cols = all<{ name: string; type: string }>(`PRAGMA table_info("${t.replace(/"/g, '""')}")`)
      .filter((c) => !c.type || /CHAR|CLOB|TEXT/i.test(c.type));
    for (const { name: c } of cols) {
      const col = `"${c.replace(/"/g, '""')}"`;
      for (const r of all<{ v: string }>(`SELECT ${col} AS v FROM "${t.replace(/"/g, '""')}" WHERE ${col} LIKE '%/uploads/%'`)) {
        for (const m of String(r.v).matchAll(NAME)) used.add(m[1]);
      }
    }
  }
  return used;
}

export function sweepUploads(now = Date.now()): number {
  const dir = path.join(dataDir(), "uploads");
  if (!fs.existsSync(dir)) return 0;
  const used = referencedUploads();
  let removed = 0;
  for (const f of fs.readdirSync(dir)) {
    if (used.has(f) || !/^[A-Za-z0-9_-]{20,64}\.(png|jpg|webp|gif)$/.test(f)) continue;
    const full = path.join(dir, f);
    try {
      if (now - fs.statSync(full).mtimeMs < ORPHAN_GRACE_MS) continue;
      fs.rmSync(full);
      removed++;
    } catch {
      /* already gone */
    }
  }
  return removed;
}
