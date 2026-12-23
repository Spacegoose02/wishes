import { apiLists } from "@/lib/apishop";
import { siteOrigin } from "@/lib/origin";
import { authorize } from "../_auth";

export const dynamic = "force-dynamic";

// GET /api/v1/lists: every list this key's person can see.
export async function GET(req: Request) {
  const who = authorize(req, "read");
  if (who instanceof Response) return who;
  const r = apiLists(who.user, await siteOrigin());
  return Response.json(r.body, { status: r.status });
}
