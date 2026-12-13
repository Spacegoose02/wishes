import { getUser } from "@/lib/auth";
import { readBackup, restoreBackup } from "@/lib/backup";

const MAX_RESTORE_BYTES = 2_000_000_000;

// A relative address, so it works behind a reverse proxy too.
const back = (_req: Request, kind: "ok" | "error", msg: string) =>
  new Response(null, { status: 303, headers: { location: `/settings?tab=admin&${kind}=${encodeURIComponent(msg)}#backups` } });

// Restore from an uploaded backup file, or from one already on the server (admins only).
// A route rather than a server action so big backups aren't held to the form size limit.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user?.is_admin) return new Response("Only admins can restore backups.", { status: 403 });
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin && origin !== process.env.APP_URL?.replace(/\/$/, "")) {
    return new Response("Restore from the Wishes settings page.", { status: 403 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return back(req, "error", "Pick a backup to restore.");
  let bytes: Uint8Array | undefined;
  const name = String(form.get("name") ?? "");
  const file = form.get("file");
  if (name) bytes = readBackup(name);
  else if (file instanceof Blob && file.size) {
    if (file.size > MAX_RESTORE_BYTES) return back(req, "error", "That file is too big to be a Wishes backup.");
    bytes = new Uint8Array(await file.arrayBuffer());
  }
  if (!bytes) return back(req, "error", "Pick a backup to restore.");
  if (String(form.get("confirm") ?? "") !== "RESTORE") return back(req, "error", "Type RESTORE to confirm.");
  const r = restoreBackup(bytes);
  if (!r.ok) return back(req, "error", r.error);
  return back(req, "ok", `Restored (${r.people} ${r.people === 1 ? "person" : "people"}). Your data from before is saved as ${r.safety}. You may need to sign in again.`);
}
