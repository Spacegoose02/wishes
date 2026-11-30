import "server-only";
import fs from "node:fs";
import path from "node:path";
import { makeZip, type ZipEntry } from "./zip";

// The "Add to Wishes" browser extension, zipped on request with this server's address filled in.

const DIR = path.join(process.cwd(), "browser-extension");

export function extensionAvailable(): boolean {
  return fs.existsSync(path.join(DIR, "manifest.json"));
}

export function extensionVersion(): string {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8")).version ?? "";
  } catch {
    return "";
  }
}

function walk(dir: string, base = ""): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name), `${base}${d.name}/`) : d.name.startsWith(".") || d.name === "README.md" ? [] : [`${base}${d.name}`],
  ).sort();
}

export function extensionZip(origin: string): Uint8Array {
  const enc = new TextEncoder();
  const entries: ZipEntry[] = walk(DIR).map((name) => ({
    name,
    data: name === "preset.js"
      ? enc.encode(`// The Wishes address this copy was downloaded from.\nglobalThis.WISHES_PRESET_SERVER = ${JSON.stringify(origin)};\n`)
      : new Uint8Array(fs.readFileSync(path.join(DIR, name))),
  }));
  return makeZip(entries);
}
