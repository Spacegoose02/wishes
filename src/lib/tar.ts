// A tiny tar (ustar) writer and reader for backups: plain files only, no folders or links.
// Enough to bundle the database and the uploaded photos into one download any tar tool can open.

export type TarEntry = { name: string; data: Uint8Array; mtime?: number };

const BLOCK = 512;
const enc = new TextEncoder();
const dec = new TextDecoder();

function writeStr(buf: Uint8Array, off: number, len: number, s: string) {
  buf.set(enc.encode(s).subarray(0, len), off);
}

function writeOctal(buf: Uint8Array, off: number, len: number, n: number) {
  writeStr(buf, off, len, n.toString(8).padStart(len - 1, "0") + "\0");
}

function header(name: string, size: number, mtime: number): Uint8Array {
  if (enc.encode(name).length > 100) throw new Error(`Name too long for tar: ${name}`);
  const h = new Uint8Array(BLOCK);
  writeStr(h, 0, 100, name);
  writeOctal(h, 100, 8, 0o644);
  writeOctal(h, 108, 8, 0);
  writeOctal(h, 116, 8, 0);
  writeOctal(h, 124, 12, size);
  writeOctal(h, 136, 12, Math.floor(mtime));
  h.fill(0x20, 148, 156); // checksum counts as spaces while summing
  h[156] = 0x30; // "0": a regular file
  writeStr(h, 257, 6, "ustar\0");
  writeStr(h, 263, 2, "00");
  let sum = 0;
  for (const b of h) sum += b;
  writeStr(h, 148, 8, sum.toString(8).padStart(6, "0") + "\0 ");
  return h;
}

export function tarSize(entries: { size: number }[]): number {
  return entries.reduce((n, e) => n + BLOCK + Math.ceil(e.size / BLOCK) * BLOCK, 0) + 2 * BLOCK;
}

// Writes a tar straight to a file one entry at a time, so a big photo folder never has to fit in
// memory all at once. `entries` can be a generator that reads each file only when it's reached.
export function writeTarFile(fd: number, entries: Iterable<TarEntry>, write: (fd: number, b: Uint8Array) => void) {
  for (const e of entries) {
    write(fd, header(e.name, e.data.length, e.mtime ?? Date.now() / 1000));
    write(fd, e.data);
    const pad = Math.ceil(e.data.length / BLOCK) * BLOCK - e.data.length;
    if (pad) write(fd, new Uint8Array(pad));
  }
  write(fd, new Uint8Array(2 * BLOCK));
}

export function makeTar(entries: TarEntry[]): Uint8Array {
  const out = new Uint8Array(tarSize(entries.map((e) => ({ size: e.data.length }))));
  let off = 0;
  for (const e of entries) {
    out.set(header(e.name, e.data.length, e.mtime ?? Date.now() / 1000), off);
    off += BLOCK;
    out.set(e.data, off);
    off += Math.ceil(e.data.length / BLOCK) * BLOCK;
  }
  return out; // ends with two zero blocks already (the array starts zeroed)
}

function readOctal(buf: Uint8Array, off: number, len: number): number {
  const s = dec.decode(buf.subarray(off, off + len)).replace(/\0.*$/s, "").trim();
  return s ? parseInt(s, 8) : 0;
}

// Regular files in a tar, or null when it isn't one (bad checksum, truncated).
export function readTar(buf: Uint8Array): TarEntry[] | null {
  const out: TarEntry[] = [];
  let off = 0;
  while (off + BLOCK <= buf.length) {
    const h = buf.subarray(off, off + BLOCK);
    if (h.every((b) => b === 0)) return out;
    const want = readOctal(h, 148, 8);
    let sum = 0;
    for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : h[i];
    if (sum !== want) return null;
    const prefix = dec.decode(h.subarray(345, 500)).replace(/\0.*$/s, "");
    const base = dec.decode(h.subarray(0, 100)).replace(/\0.*$/s, "");
    const name = prefix ? `${prefix}/${base}` : base;
    const size = readOctal(h, 124, 12);
    const type = h[156];
    off += BLOCK;
    if (off + size > buf.length) return null;
    if (type === 0x30 || type === 0) out.push({ name: name.replace(/^\.\//, ""), data: buf.slice(off, off + size), mtime: readOctal(h, 136, 12) });
    off += Math.ceil(size / BLOCK) * BLOCK;
  }
  return out;
}
