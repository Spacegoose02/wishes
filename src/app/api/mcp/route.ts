import { handleMcp } from "@/lib/mcp";
import { siteOrigin } from "@/lib/origin";
import { caller, unauthorized } from "../v1/_auth";
import { rateLimited } from "@/lib/apitokens";

export const dynamic = "force-dynamic";

const MAX_BODY = 64_000;

// The MCP server for AI assistants (see mcp/README.md). Stateless Streamable HTTP: POST one
// JSON-RPC message (or a batch), get JSON back. There's no server-to-client stream, so GET says no.
export async function POST(req: Request) {
  const who = caller(req);
  if (!who) return unauthorized();
  if (rateLimited(who.tokenId)) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Too many calls. Wait a minute." } }, { status: 429, headers: { "Retry-After": "60" } });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too big" } }, { status: 413 });
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const origin = await siteOrigin();
  const out = Array.isArray(msg)
    ? msg.map((m) => handleMcp(who, m, origin)).filter(Boolean)
    : handleMcp(who, msg as Parameters<typeof handleMcp>[1], origin);
  if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202 });
  return Response.json(out, { headers: { "cache-control": "no-store" } });
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
