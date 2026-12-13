import "server-only";
import { headers } from "next/headers";
import { getSetting } from "./db";

// The site's public address for links that leave the app (QR codes, calendar feeds, reset emails).
//
// APP_URL wins, then the site address saved under Settings → Server → Email. Only when neither is
// set does it fall back to the request's Host. X-Forwarded-Host is ignored: Nginx Proxy Manager
// passes it through from the browser untouched, so anyone could point a password-reset email
// at their own site with it. Host can't be faked that way, since the proxy only answers for
// the names it's set up for.
export async function siteOrigin(): Promise<string> {
  const fixed = process.env.APP_URL || getSetting("site_url");
  if (fixed) return fixed.replace(/\/+$/, "");
  const h = await headers();
  return originFromHeaders(h);
}

export function originFromHeaders(h: Pick<Headers, "get">): string {
  const host = h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto === "http" ? "http" : "https"}://${host}`;
}

// The address a request came from, for rate limits. X-Real-IP is set by the proxy itself; the
// first X-Forwarded-For entry is whatever the browser claimed, so only the last one is used.
export function clientAddress(h: Pick<Headers, "get">): string {
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  const hops = (h.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return hops[hops.length - 1] || "local";
}
