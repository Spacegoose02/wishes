import { openApiSpec } from "@/lib/openapi";
import { siteOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";

// GET /api/v1/openapi.json: the API described for tools and AI assistants. No key needed.
export async function GET() {
  return Response.json(openApiSpec(await siteOrigin()), { headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
}
