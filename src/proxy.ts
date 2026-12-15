import { NextResponse, type NextRequest } from "next/server";
import { PATH_HEADER, SESSION_COOKIE } from "@/lib/next";

// Tells pages which address was asked for, so a sign-in can return there afterwards.
//
// This never sets the sign-in cookie. A page that carries someone's cookie can be kept by a
// cache in front of Wishes (Cloudflare, a proxy cache) and handed to the next person, who
// then lands in the wrong account, or gets an old sign-in and is thrown out. The cookie is
// only set when someone signs in, and pages are marked as never to be kept.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  const res = NextResponse.next({ request: { headers } });
  if (request.cookies.has(SESSION_COOKIE)) {
    res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
    res.headers.set("CDN-Cache-Control", "no-store");
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/|api/|uploads/|brand/|calendar/|favicon|icon|apple-touch-icon|manifest).*)"],
};
