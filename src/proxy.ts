import { NextResponse, type NextRequest } from "next/server";
import { PATH_HEADER, SESSION_COOKIE, SESSION_DAYS } from "@/lib/next";

// Tells pages which address was asked for, so a sign-in can return there afterwards, and
// keeps the sign-in cookie alive while someone uses the app (the database decides whether
// the sign-in itself is still good).
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  const res = NextResponse.next({ request: { headers } });
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  // Sign-in pages set their own cookie, so they are left alone.
  if (token && request.method === "GET" && !/^\/(auth|login|register|reset|forgot)(\/|$)/.test(request.nextUrl.pathname)) {
    const secure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : request.headers.get("x-forwarded-proto") === "https";
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: SESSION_DAYS * 86400 });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/|api/|uploads/|brand/|calendar/|favicon|icon|apple-touch-icon|manifest).*)"],
};
