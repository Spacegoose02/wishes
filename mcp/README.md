# Use Wishes from Claude (MCP)

Wishes has a built-in [Model Context Protocol](https://modelcontextprotocol.io) server, so an AI
assistant like Claude can read your family's lists and help you shop: "What's still left to buy for
Mia?", "Add the blue LEGO Technic car to Leo's list", "I got the scooter at Target for $49, mark it
bought."

It's at `https://your-wishes-address/api/mcp` and uses the same API keys as the rest of the API.

## 1. Make a key

In Wishes, open **Settings → Sign-in & 2FA → Connected apps**, name the key (say `Claude`), tick
what it may do, and press **Make a key**. Copy it: it's only shown once.

| Tick | Claude can |
| --- | --- |
| Add wishes | add wishes (to kids' lists they wait for your OK unless you say yes in the chat) |
| Read lists | read every list you can see, and search them |
| Claim and mark bought | also claim wishes and mark them bought for you |

The key sees only what you see. On your own lists it never learns who's buying what.

## 2. Connect it

**Claude Code**

```bash
claude mcp add --transport http wishes https://wishes.example.com/api/mcp \
  --header "Authorization: Bearer wsh_your_key"
```

**Claude Desktop, or any MCP client that takes a JSON config**

```json
{
  "mcpServers": {
    "wishes": {
      "type": "http",
      "url": "https://wishes.example.com/api/mcp",
      "headers": { "Authorization": "Bearer wsh_your_key" }
    }
  }
}
```

If a client can only start local (stdio) servers, bridge it with `mcp-remote`:

```json
{ "mcpServers": { "wishes": { "command": "npx", "args": ["-y", "mcp-remote", "https://wishes.example.com/api/mcp", "--header", "Authorization: Bearer wsh_your_key"] } } }
```

Wishes has to be reachable from wherever the assistant runs. For a server at home, that means your
public address (behind your reverse proxy), or running the assistant on your home network.

## Tools

| Tool | Needs | Does |
| --- | --- | --- |
| `list_people` | any key | You and the kids you can add for, with their lists |
| `list_lists` | Read lists | Every list you can see, soonest first |
| `get_list` | Read lists | One list's wishes, claims, and the person's likes and sizes |
| `search_wishes` | Read lists | Find wishes across every list |
| `add_wish` | Add wishes | Add a wish to someone's list |
| `claim_wish` | Claim and mark bought | Claim a wish, a few of one, or let it go |
| `mark_bought` | Claim and mark bought | Mark a wish bought |

Calls are limited to 120 a minute per key. Revoke the key in Settings to cut the assistant off.

## For developers

The server is stateless Streamable HTTP (`POST` a JSON-RPC message, get JSON back; no SSE
stream). Code: `src/lib/mcp.ts` and `src/app/api/mcp/route.ts`. The tools call the same functions
as `/api/v1` (`src/lib/api.ts`, `src/lib/apishop.ts`), described in `/api/v1/openapi.json`.
