import { apiList } from "@/lib/apishop";
import { siteOrigin } from "@/lib/origin";
import { authorize } from "../../_auth";

export const dynamic = "force-dynamic";

// GET /api/v1/lists/{id}: one list and its wishes, as the key's person sees it.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = authorize(req, "read");
  if (who instanceof Response) return who;
  const r = apiList(who.user, Number((await params).id), await siteOrigin());
  return Response.json(r.body, { status: r.status });
}
