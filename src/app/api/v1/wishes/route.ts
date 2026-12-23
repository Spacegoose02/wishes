import { apiAddWish } from "@/lib/api";
import { siteOrigin } from "@/lib/origin";
import { authorize, jsonBody } from "../_auth";

export const dynamic = "force-dynamic";

// POST /api/v1/wishes: add a wish to a kid's list. See docs/api.md.
export async function POST(req: Request) {
  const who = authorize(req, "add");
  if (who instanceof Response) return who;
  const body = await jsonBody(req);
  if (body instanceof Response) return body;
  const r = apiAddWish(who.user, who.tokenName, body, await siteOrigin());
  return Response.json(r.body, { status: r.status });
}
