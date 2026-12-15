import "server-only";
import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { get, run, tx } from "./db";
import { randomToken, sha256 } from "./crypto";
import type { User } from "./types";
import { nextQuery, PATH_HEADER, SESSION_COOKIE, SESSION_COOKIE_DAYS, SESSION_DAYS } from "./next";

const COOKIE = SESSION_COOKIE;

async function isSecure(): Promise<boolean> {
  if (process.env.COOKIE_SECURE) return process.env.COOKIE_SECURE === "true";
  const h = await headers();
  return h.get("x-forwarded-proto") === "https";
}

export async function createSession(userId: number, pending2fa = false) {
  const token = randomToken();
  const expires = Math.floor(Date.now() / 1000) + (pending2fa ? 600 : SESSION_DAYS * 86400);
  run("INSERT INTO sessions (id, user_id, pending_2fa, expires_at) VALUES (?, ?, ?, ?)", sha256(token), userId, pending2fa ? 1 : 0, expires);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await isSecure(),
    path: "/",
    maxAge: pending2fa ? 600 : SESSION_COOKIE_DAYS * 86400,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE id = ?", sha256(token));
  jar.delete(COOKIE);
}

async function sessionRow() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return undefined;
  const s = get<{ id: string; user_id: number; pending_2fa: number; expires_at: number }>(
    "SELECT * FROM sessions WHERE id = ? AND expires_at > unixepoch()",
    sha256(token),
  );
  // Sign-ins last 30 days from the last visit, not from signing in, so people who use the
  // app don't get signed out. Moved forward at most once a day to keep page loads read-only.
  if (s && !s.pending_2fa && s.expires_at < Date.now() / 1000 + (SESSION_DAYS - 1) * 86400) {
    run("UPDATE sessions SET expires_at = unixepoch() + ? WHERE id = ?", SESSION_DAYS * 86400, s.id);
  }
  return s;
}

export async function getUser(): Promise<User | undefined> {
  const s = await sessionRow();
  if (s && !s.pending_2fa) return get<User>("SELECT * FROM users WHERE id = ?", s.user_id);
  if (!s) return proxyHeaderUser();
  return undefined;
}

// Forward-auth support (Tinyauth, Authelia, Authentik proxy outposts): trust the email
// header set by the reverse proxy. Only enable when the app is unreachable except via the proxy.
//
// A reverse proxy passes along any header the browser sends unless it overwrites it, so on
// paths the proxy doesn't guard (guest links, the API) anyone could send the email header
// themselves. TRUSTED_PROXY_SECRET closes that: the proxy adds X-Wishes-Proxy-Secret with the
// same value, and the email header only counts when it's there.
export function proxySecretOk(sent: string | null, secret = process.env.TRUSTED_PROXY_SECRET): boolean {
  if (!secret) return true;
  if (!sent) return false;
  const a = Buffer.from(sha256(sent)), b = Buffer.from(sha256(secret));
  return crypto.timingSafeEqual(a, b);
}

async function proxyHeaderUser(): Promise<User | undefined> {
  const headerName = process.env.TRUSTED_EMAIL_HEADER;
  if (!headerName) return undefined;
  const h = await headers();
  if (!proxySecretOk(h.get("x-wishes-proxy-secret"))) return undefined;
  const email = h.get(headerName)?.trim().toLowerCase();
  if (!email || !email.includes("@")) return undefined;
  let u = get<User>("SELECT * FROM users WHERE email = ?", email);
  if (!u) {
    // Closed sign-ups stay closed for forward-auth too.
    if (!signupAllowed()) return undefined;
    const name = h.get(process.env.TRUSTED_NAME_HEADER || "remote-name") || email.split("@")[0];
    const id = createUser({ email, name });
    u = get<User>("SELECT * FROM users WHERE id = ?", id);
  }
  return u;
}

export async function getPending2faUser(): Promise<User | undefined> {
  const s = await sessionRow();
  if (!s || !s.pending_2fa) return undefined;
  return get<User>("SELECT * FROM users WHERE id = ?", s.user_id);
}

export async function requireUser(): Promise<User> {
  const u = await getUser();
  if (!u) {
    // Server actions post to the page they're on, so this is the page either way.
    const h = await headers();
    redirect(`/login${h.get("next-action") ? "" : nextQuery(h.get(PATH_HEADER))}`);
  }
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (!u.is_admin) redirect("/");
  return u;
}

export function userCount(): number {
  return get<{ n: number }>("SELECT COUNT(*) AS n FROM users")!.n;
}

export function signupAllowed(): boolean {
  if (userCount() === 0) return true; // first user bootstraps the instance as admin
  return (process.env.ALLOW_SIGNUP ?? "true") !== "false";
}

export function createUser(opts: { email: string; name: string; passwordHash?: string | null; oidcSub?: string | null; avatar?: string }): number {
  return tx(() => {
    const first = userCount() === 0;
    const r = run(
      "INSERT INTO users (email, name, password_hash, oidc_sub, avatar, is_admin) VALUES (?, ?, ?, ?, ?, ?)",
      opts.email.trim().toLowerCase(),
      opts.name.trim(),
      opts.passwordHash ?? null,
      opts.oidcSub ?? null,
      opts.avatar ?? "raccoon",
      first ? 1 : 0,
    );
    const id = Number(r.lastInsertRowid);
    run("INSERT INTO profiles (user_id, name, avatar, is_primary) VALUES (?, ?, ?, 1)", id, opts.name.trim(), opts.avatar ?? "raccoon");
    return id;
  });
}
