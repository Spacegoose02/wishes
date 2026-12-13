import { getUser } from "@/lib/auth";
import { readBackup } from "@/lib/backup";

// Download one backup (admins only).
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const user = await getUser();
  if (!user?.is_admin) return new Response("Only admins can download backups.", { status: 403 });
  const { name } = await params;
  const bytes = readBackup(name);
  if (!bytes) return new Response("No such backup.", { status: 404 });
  return new Response(new Blob([new Uint8Array(bytes)]), {
    headers: {
      "content-type": "application/x-tar",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
