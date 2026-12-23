import { apiKids } from "@/lib/api";
import { caller, unauthorized } from "../_auth";
import { rateLimited } from "@/lib/apitokens";

export const dynamic = "force-dynamic";

// GET /api/v1/kids: who this key can add wishes for, and their lists (default list first).
// Any key can ask: adding needs it, and reading keys use it to find people.
export function GET(req: Request) {
  const who = caller(req);
  if (!who) return unauthorized();
  if (rateLimited(who.tokenId)) return Response.json({ error: "Too many calls. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });
  return Response.json({
    user: { id: who.user.id, name: who.user.name },
    scopes: who.scopes,
    kids: apiKids(who.user),
  });
}
