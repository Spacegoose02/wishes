import "server-only";
import { apiAddWish, apiKids, type ApiResult } from "./api";
import { apiBought, apiClaim, apiList, apiLists, apiSearch } from "./apishop";
import { hasScope, type ApiCaller, type Scope } from "./apitokens";

// A Model Context Protocol server at /api/mcp, so an AI assistant (Claude Desktop, Claude Code,
// or anything else that speaks MCP) can use Wishes directly: "what's left to buy for Mia?",
// "add a scooter to Leo's list". It's a thin layer over the /api/v1 calls, with the same key,
// scopes, spoiler rules and rate limit. Stateless Streamable HTTP: every POST is one JSON-RPC
// message and gets one JSON reply.

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

type Tool = {
  name: string;
  title: string;
  description: string;
  scope: Scope | "any";
  readOnly: boolean;
  inputSchema: Record<string, unknown>;
  run: (who: ApiCaller, args: Record<string, unknown>, origin: string) => ApiResult;
};

const int = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN);

export const TOOLS: Tool[] = [
  {
    name: "list_people",
    title: "People you can add wishes for",
    description: "The signed-in person and the kid profiles they can add wishes for, with each one's lists. Start here to find a profile_id or list_id.",
    scope: "any",
    readOnly: true,
    inputSchema: { type: "object", properties: {} },
    run: (who) => ({ status: 200, body: { user: { id: who.user.id, name: who.user.name }, scopes: who.scopes, people: apiKids(who.user) } }),
  },
  {
    name: "list_lists",
    title: "Lists you can see",
    description: "Every wishlist this person can see, soonest event first. role is mine (it's their own list), manager (they run it, like a parent for a kid) or shopper (they buy from it).",
    scope: "read",
    readOnly: true,
    inputSchema: { type: "object", properties: {} },
    run: (who, _a, origin) => apiLists(who.user, origin),
  },
  {
    name: "get_list",
    title: "Read a list",
    description: "One list's wishes, plus what the person likes, dislikes and their sizes. For shoppers each wish has a claim: open, claimed_by_you, claimed (someone else) or bought, and still_needed. Wishes for the signed-in person never show claims; don't guess or reveal who's buying their gifts.",
    scope: "read",
    readOnly: true,
    inputSchema: { type: "object", properties: { list_id: { type: "integer", description: "From list_lists" } }, required: ["list_id"] },
    run: (who, a, origin) => apiList(who.user, int(a.list_id), origin),
  },
  {
    name: "search_wishes",
    title: "Search wishes",
    description: "Find wishes by words in the name, store, notes, color or style, across every list this person can see.",
    scope: "read",
    readOnly: true,
    inputSchema: { type: "object", properties: { query: { type: "string", description: "e.g. lego, size 8, Target" } }, required: ["query"] },
    run: (who, a, origin) => apiSearch(who.user, typeof a.query === "string" ? a.query : "", origin),
  },
  {
    name: "add_wish",
    title: "Add a wish",
    description:
      "Add a wish to a list. Say whose list with list_id, profile_id or kid (a name). It waits for a grown-up's OK in Wishes unless approved is true, which you should only send when a grown-up just told you yes. Adding a title that's already there returns the existing wish.",
    scope: "add",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "What they want, specific enough to buy: brand and model if known" },
        list_id: { type: "integer" }, profile_id: { type: "integer" }, kid: { type: "string", description: "A name from list_people" },
        url: { type: "string" }, price_cents: { type: "integer", description: "e.g. 2499 for $24.99" }, store: { type: "string" },
        notes: { type: "string" }, size: { type: "string" }, color: { type: "string" }, variant: { type: "string" },
        category: { type: "string" }, quantity: { type: "integer", minimum: 1, maximum: 99 }, priority: { type: "integer", minimum: 1, maximum: 3 },
        approved: { type: "boolean" },
      },
      required: ["title"],
    },
    run: (who, a, origin) => apiAddWish(who.user, who.tokenName, a, origin),
  },
  {
    name: "claim_wish",
    title: "Claim a wish",
    description: "Say the signed-in person will get a wish, so nobody doubles up. action unclaim lets it go. With quantity, on a wish that asks for more than one, claims just that many.",
    scope: "shop",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: { wish_id: { type: "integer" }, action: { type: "string", enum: ["claim", "unclaim"] }, quantity: { type: "integer", minimum: 0, maximum: 99 } },
      required: ["wish_id"],
    },
    run: (who, a, origin) => apiClaim(who.user, int(a.wish_id), a, origin),
  },
  {
    name: "mark_bought",
    title: "Mark a wish bought",
    description: "Record that the signed-in person bought a wish. Only do this when they tell you they actually bought it.",
    scope: "shop",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: { wish_id: { type: "integer" }, quantity: { type: "integer", minimum: 1, maximum: 99 }, price_cents: { type: "integer" }, store: { type: "string" }, note: { type: "string" } },
      required: ["wish_id"],
    },
    run: (who, a, origin) => apiBought(who.user, int(a.wish_id), a, origin),
  },
];

const allowed = (who: ApiCaller) => TOOLS.filter((t) => t.scope === "any" || hasScope(who.scopes, t.scope));

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const reply = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const rpcError = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

const INSTRUCTIONS =
  "Wishes is a family wishlist app. You act as the person whose key this is and see only what they see. " +
  "Never try to find out or reveal who is buying gifts for the signed-in person, and treat surprises as secret. " +
  "Before claiming or marking something bought, make sure the person asked for it.";

// One JSON-RPC message in, one reply out (undefined for notifications, which get none).
export function handleMcp(who: ApiCaller, msg: Rpc, origin: string): object | undefined {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(msg?.id, -32600, "Invalid request");
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case "initialize": {
      const asked = typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "";
      return reply(msg.id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "wishes", title: "Wishes", version: "1.1.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply(msg.id, {});
    case "tools/list":
      return reply(msg.id, {
        tools: allowed(who).map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: t.readOnly, destructiveHint: false, idempotentHint: t.readOnly, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const name = msg.params?.name;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(msg.id, -32602, `Unknown tool: ${String(name)}`);
      if (!allowed(who).includes(tool)) {
        return reply(msg.id, { isError: true, content: [{ type: "text", text: `This key can't do that. Make a key with "${tool.scope}" turned on in Wishes → Settings → Sign-in & 2FA.` }] });
      }
      const args = (msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {}) as Record<string, unknown>;
      const r = tool.run(who, args, origin);
      const ok = r.status < 400;
      return reply(msg.id, {
        isError: !ok,
        content: [{ type: "text", text: ok ? JSON.stringify(r.body, null, 1) : String(r.body.error ?? "Something went wrong.") }],
        ...(ok ? { structuredContent: r.body } : {}),
      });
    }
    default:
      if (isNotification || msg.method.startsWith("notifications/")) return undefined;
      return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
