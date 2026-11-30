import { getUser } from "@/lib/auth";
import { extensionAvailable, extensionVersion, extensionZip } from "@/lib/extension";
import { siteOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";

// Download the browser extension, already pointed at this Wishes.
export async function GET() {
  if (!(await getUser())) return new Response("Sign in first.", { status: 401 });
  if (!extensionAvailable()) return new Response("The browser extension isn't included in this copy of Wishes.", { status: 404 });
  const zip = extensionZip(await siteOrigin());
  return new Response(new Blob([new Uint8Array(zip)]), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="add-to-wishes-${extensionVersion() || "1"}.zip"`,
      "cache-control": "no-store",
    },
  });
}
