import { apiSearch } from "@/lib/apishop";
import { siteOrigin } from "@/lib/origin";
import { authorize } from "../_auth";

export const dynamic = "force-dynamic";

// GET /api/v1/search?q=lego: wishes on every list the key's person can see.
export async function GET(req: Request) {
  const who = authorize(req, "read");
  if (who instanceof Response) return who;
  const r = apiSearch(who.user, new URL(req.url).searchParams.get("q") ?? "", await siteOrigin());
  return Response.json(r.body, { status: r.status });
}
