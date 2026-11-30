import { getUser } from "@/lib/auth";
import { findByUrl } from "@/lib/lookup";

export const dynamic = "force-dynamic";

// For the "Add to Wishes" browser extension: which of your lists already have this page.
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to Wishes first." }, { status: 401 });
  const url = new URL(req.url).searchParams.get("url") ?? "";
  return Response.json({ matches: findByUrl(user, url.slice(0, 2000)) }, { headers: { "cache-control": "no-store" } });
}
