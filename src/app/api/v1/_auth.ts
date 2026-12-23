import "server-only";
import { apiCaller, hasScope, rateLimited, type ApiCaller, type Scope } from "@/lib/apitokens";

// Every /api/v1 call needs "Authorization: Bearer wsh_..." with a key made in Settings → Sign-in & 2FA.
export function caller(req: Request) {
  return apiCaller(req.headers.get("authorization"));
}

export const unauthorized = () =>
  Response.json({ error: "Missing or unknown API key. Send it as: Authorization: Bearer wsh_..." }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });

export const MAX_BODY = 16_000;

// The caller, or the response to send instead: no key, a key without this scope, or too many calls.
export function authorize(req: Request, scope: Scope): ApiCaller | Response {
  const who = caller(req);
  if (!who) return unauthorized();
  if (rateLimited(who.tokenId)) {
    return Response.json({ error: "Too many calls. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  if (!hasScope(who.scopes, scope)) {
    return Response.json(
      { error: `This key can't ${scope === "add" ? "add wishes" : scope === "read" ? "read lists" : "claim or mark things bought"}. Make a key with that turned on in Settings → Sign-in & 2FA.` },
      { status: 403 },
    );
  }
  return who;
}

// The JSON body of a POST, or the response to send instead.
export async function jsonBody(req: Request): Promise<unknown | Response> {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "That request is too big." }, { status: 413 });
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return Response.json({ error: "Send the body as JSON." }, { status: 400 });
  }
}
