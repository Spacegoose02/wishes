// Where to send someone after they sign in: the page they were heading to, if it's a page
// inside Wishes. Anything else (other sites, sign-in pages themselves) goes home.

export const PATH_HEADER = "x-wishes-path";

// The sign-in cookie, and how long a sign-in lasts after the last visit.
export const SESSION_COOKIE = "wishes_session";
export const SESSION_DAYS = 30;
// How long the browser keeps the cookie. The database decides whether the sign-in is still
// good (30 days from the last visit), so the cookie just has to outlast that. 400 days is the
// most browsers allow.
export const SESSION_COOKIE_DAYS = 400;

export function safeNext(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/";
  if (/^\/(login|register|auth|api)(\/|\?|$)/.test(raw)) return "/";
  return raw.slice(0, 1000);
}

// "?next=..." for a sign-in link, or "" when it would just lead home.
export function nextQuery(raw: unknown, join: "?" | "&" = "?"): string {
  const next = safeNext(raw);
  return next === "/" ? "" : `${join}next=${encodeURIComponent(next)}`;
}

// A same-site path to go back to after a form, or the fallback ("//elsewhere" is another site).
export function localBack(raw: string, fallback: string): string {
  return raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : fallback;
}
