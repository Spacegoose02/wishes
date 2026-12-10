import "server-only";
import { all, run } from "./db";
import { MAX_UPLOAD_BYTES, saveImage } from "./uploads";
import { safeFetch } from "./scrape/net";

// Store photos are copied onto this server, so lists load fast, work offline, and keep their
// pictures after a store changes or drops its image link. The store's address is kept in
// image_source. Photos that can't be copied stay linked to the store and are retried weekly.

const RETRY_SECONDS = 7 * 86400;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// Downloads one picture into uploads/. Returns its /uploads/ address, or null if it isn't a
// usable picture (not public, not an image, too big, or the store said no).
export async function downloadImage(raw: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  try {
    const res = await safeFetch(url, {
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
      headers: { "user-agent": UA, accept: "image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5" },
    });
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      return null;
    }
    if (Number(res.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) {
      await res.body.cancel();
      return null;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_UPLOAD_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    const saved = saveImage(Buffer.concat(chunks));
    return saved.ok ? saved.url : null;
  } catch {
    return null;
  }
}

let running: Promise<number> | null = null;

// Copies up to `max` store photos. Wishes sharing one picture (copied lists, the same product)
// share one file. Returns how many wishes now use a local copy.
export function cacheStorePhotos(max = 40): Promise<number> {
  running ??= sweep(max).finally(() => {
    running = null;
  });
  return running;
}

async function sweep(max: number): Promise<number> {
  const urls = all<{ image_url: string }>(
    `SELECT image_url FROM items
     WHERE image_url LIKE 'http%' AND (image_cache_tried_at IS NULL OR image_cache_tried_at < unixepoch() - ?)
     GROUP BY image_url ORDER BY MAX(id) DESC LIMIT ?`,
    RETRY_SECONDS,
    max,
  );
  let changed = 0;
  for (const { image_url } of urls) {
    // Reuse a copy made earlier for the same picture.
    const known = all<{ image_url: string }>(
      "SELECT image_url FROM items WHERE image_source = ? AND image_url LIKE '/uploads/%' LIMIT 1",
      image_url,
    )[0]?.image_url;
    const local = known ?? (await downloadImage(image_url));
    if (local) {
      // Only wishes still showing that store picture, so an edit made meanwhile wins.
      changed += Number(
        run("UPDATE items SET image_url = ?, image_source = ?, image_cache_tried_at = unixepoch() WHERE image_url = ?", local, image_url, image_url).changes,
      );
    } else {
      run("UPDATE items SET image_cache_tried_at = unixepoch() WHERE image_url = ?", image_url);
    }
  }
  return changed;
}
