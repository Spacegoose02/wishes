import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
import type * as Mcp from "@/lib/mcp";
import type { ApiCaller } from "@/lib/apitokens";

let t: Awaited<ReturnType<typeof testDb>>;
let mcp: typeof Mcp;
const ORIGIN = "https://wishes.test";

beforeAll(async () => {
  t = await testDb();
  mcp = await import("@/lib/mcp");
});

type Res = { result?: { tools?: { name: string }[]; isError?: boolean; content?: { text: string }[]; structuredContent?: Record<string, unknown>; protocolVersion?: string }; error?: { code: number } };

describe("MCP server", () => {
  it("speaks JSON-RPC: initialize, tools by scope, calls, unknown methods", () => {
    const mom = t.user("mcp-mom");
    const kid = t.profileOf(mom, "Ava");
    const list = t.list(kid);
    const addOnly: ApiCaller = { user: mom, tokenId: 1, tokenName: "Den Duty", scopes: ["add"] };
    const all: ApiCaller = { user: mom, tokenId: 2, tokenName: "Claude", scopes: ["add", "shop"] };

    const init = mcp.handleMcp(all, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, ORIGIN) as Res;
    expect(init.result?.protocolVersion).toBe("2025-06-18");
    expect(mcp.handleMcp(all, { jsonrpc: "2.0", method: "notifications/initialized" }, ORIGIN)).toBeUndefined();

    const names = (who: ApiCaller) => ((mcp.handleMcp(who, { jsonrpc: "2.0", id: 2, method: "tools/list" }, ORIGIN) as Res).result?.tools ?? []).map((x) => x.name);
    expect(names(addOnly)).toEqual(["list_people", "add_wish"]);
    expect(names(all)).toContain("claim_wish");
    expect(names(all)).toContain("get_list");

    const added = mcp.handleMcp(all, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "add_wish", arguments: { kid: "Ava", title: "Scooter" } } }, ORIGIN) as Res;
    expect(added.result?.isError).toBe(false);
    expect(t.db.get("SELECT 1 FROM items WHERE list_id = ? AND title = 'Scooter'", list.id)).toBeTruthy();

    const blocked = mcp.handleMcp(addOnly, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_list", arguments: { list_id: list.id } } }, ORIGIN) as Res;
    expect(blocked.result?.isError).toBe(true);

    const missing = mcp.handleMcp(all, { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "get_list", arguments: { list_id: 999999 } } }, ORIGIN) as Res;
    expect(missing.result?.isError).toBe(true);

    expect((mcp.handleMcp(all, { jsonrpc: "2.0", id: 6, method: "resources/list" }, ORIGIN) as Res).error?.code).toBe(-32601);
    expect((mcp.handleMcp(all, { id: 7, method: "ping" }, ORIGIN) as Res).error?.code).toBe(-32600);
  });
});
