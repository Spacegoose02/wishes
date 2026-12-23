import { apiBought } from "@/lib/apishop";
import { siteOrigin } from "@/lib/origin";
import { authorize, jsonBody } from "../../../_auth";

export const dynamic = "force-dynamic";

// POST /api/v1/wishes/{id}/bought. See docs/api.md.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = authorize(req, "shop");
  if (who instanceof Response) return who;
  const body = await jsonBody(req);
  if (body instanceof Response) return body;
  const r = apiBought(who.user, Number((await params).id), body, await siteOrigin());
  return Response.json(r.body, { status: r.status });
}
