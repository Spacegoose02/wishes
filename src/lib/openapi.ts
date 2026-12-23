// The /api/v1 description in OpenAPI 3.1, served at /api/v1/openapi.json so other apps and AI
// assistants can find every call without reading docs/api.md. Keep it in step with the routes.

const err = { description: "Something readable went wrong", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
const json = (ref: string, description = "OK") => ({ description, content: { "application/json": { schema: { $ref: `#/components/schemas/${ref}` } } } });
const idParam = (what: string) => ({ name: "id", in: "path", required: true, description: `The ${what}'s id`, schema: { type: "integer" } });
const common = { "401": err, "403": err, "429": err };

export function openApiSpec(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Wishes API",
      version: "1.1.0",
      description:
        "Family wishlists. A key acts as the person who made it and sees only what they'd see in Wishes: " +
        "nobody learns who's getting the wishes that are for them, and surprises stay hidden from the person they're for. " +
        "Keys have scopes: add (add wishes), read (read lists and search), shop (read, claim and mark bought). " +
        "Calls are limited to 120 a minute per key.",
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ bearer: [] }],
    paths: {
      "/kids": {
        get: {
          operationId: "listKids",
          summary: "Who this key can add wishes for (any scope)",
          description: "The key's person and the kid profiles they can add wishes for, each with their lists. default_list_id is where a wish goes when you name the kid but not the list.",
          responses: { "200": json("Kids"), "401": err, "429": err },
        },
      },
      "/wishes": {
        post: {
          operationId: "addWish",
          summary: "Add a wish (scope: add)",
          description: "Say whose list with one of list_id, profile_id or kid (a name). Wishes wait for a grown-up's OK unless approved is true. Sending a title that's already on the list returns the existing wish with duplicate: true.",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/NewWish" } } } },
          responses: { "200": json("AddedWish", "Already on the list"), "201": json("AddedWish", "Added"), "400": err, "404": err, "409": err, "413": err, ...common },
        },
      },
      "/lists": {
        get: {
          operationId: "listLists",
          summary: "Every list this person can see (scope: read)",
          description: "Upcoming events first. role is mine (it's for the key's person), manager (they run it, like a parent) or shopper.",
          responses: { "200": json("Lists"), ...common },
        },
      },
      "/lists/{id}": {
        get: {
          operationId: "getList",
          summary: "One list and its wishes (scope: read)",
          description: "Shoppers and managers get each wish's claim: open, claimed_by_you, claimed or bought, and how many are still needed. On the key's own list there are no claims and no surprises.",
          parameters: [idParam("list")],
          responses: { "200": json("ListDetail"), "404": err, ...common },
        },
      },
      "/search": {
        get: {
          operationId: "searchWishes",
          summary: "Search wishes on every list this person can see (scope: read)",
          parameters: [{ name: "q", in: "query", required: true, description: "Words to look for in the name, store, notes, color or style", schema: { type: "string" } }],
          responses: { "200": json("SearchResult"), "400": err, ...common },
        },
      },
      "/wishes/{id}/claim": {
        post: {
          operationId: "claimWish",
          summary: "Say you'll get a wish, or let it go (scope: shop)",
          description: "action claim (default) or unclaim. With quantity, on a wish that asks for more than one, claims that many so others can get the rest; unclaim with any quantity lets your share go.",
          parameters: [idParam("wish")],
          requestBody: { content: { "application/json": { schema: { type: "object", properties: { action: { type: "string", enum: ["claim", "unclaim"] }, quantity: { type: "integer", minimum: 0, maximum: 99 } } } } } },
          responses: { "200": json("WishResult"), "404": err, "409": err, ...common },
        },
      },
      "/wishes/{id}/bought": {
        post: {
          operationId: "markWishBought",
          summary: "Mark a wish bought (scope: shop)",
          description: "Records a purchase by the key's person. On lists that review purchases, it waits for a manager (pending_review: true).",
          parameters: [idParam("wish")],
          requestBody: {
            content: { "application/json": { schema: { type: "object", properties: { quantity: { type: "integer", minimum: 1, maximum: 99 }, price_cents: { type: "integer", description: "Price paid each, in cents" }, store: { type: "string" }, note: { type: "string" } } } } },
          },
          responses: { "201": json("BoughtResult"), "404": err, "409": err, ...common },
        },
      },
    },
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "A wsh_... key from Settings → Sign-in & 2FA → Connected apps" } },
      schemas: {
        Error: { type: "object", properties: { error: { type: "string" } }, required: ["error"] },
        ListRef: { type: "object", properties: { list_id: { type: "integer" }, title: { type: "string" }, emoji: { type: "string" }, occasion: { type: "string" }, event_date: { type: ["string", "null"], format: "date" } } },
        Kids: {
          type: "object",
          properties: {
            user: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" } } },
            scopes: { type: "array", items: { type: "string", enum: ["add", "read", "shop"] } },
            kids: { type: "array", items: { type: "object", properties: { profile_id: { type: "integer" }, name: { type: "string" }, avatar: { type: "string" }, is_kid: { type: "boolean" }, default_list_id: { type: ["integer", "null"] }, lists: { type: "array", items: { $ref: "#/components/schemas/ListRef" } } } } },
          },
        },
        NewWish: {
          type: "object",
          required: ["title"],
          properties: {
            title: { type: "string", maxLength: 200 }, list_id: { type: "integer" }, profile_id: { type: "integer" }, kid: { type: "string" },
            notes: { type: "string", maxLength: 1000 }, url: { type: "string" }, price_cents: { type: "integer" }, store: { type: "string" },
            image_url: { type: "string", description: "https only" }, category: { type: "string" }, kind: { type: "string", enum: ["product", "experience", "gift_card", "fund"] },
            size: { type: "string" }, color: { type: "string" }, variant: { type: "string" },
            quantity: { type: "integer", minimum: 1, maximum: 99 }, priority: { type: "integer", minimum: 1, maximum: 3 }, approved: { type: "boolean" },
          },
        },
        AddedWish: {
          type: "object",
          properties: { duplicate: { type: "boolean" }, wish: { type: "object", properties: { id: { type: "integer" }, title: { type: "string" }, list_id: { type: "integer" }, list_title: { type: "string" }, profile_id: { type: "integer" }, profile_name: { type: "string" }, needs_approval: { type: "boolean" }, link: { type: "string" } } } },
        },
        ListSummary: {
          type: "object",
          properties: {
            list_id: { type: "integer" }, title: { type: "string" }, emoji: { type: "string" }, occasion: { type: "string" }, event_date: { type: ["string", "null"], format: "date" },
            for: { type: "object", properties: { profile_id: { type: "integer" }, name: { type: "string" } } },
            role: { type: "string", enum: ["mine", "manager", "shopper"] }, wish_count: { type: "integer" }, url: { type: "string" },
          },
        },
        Lists: { type: "object", properties: { lists: { type: "array", items: { $ref: "#/components/schemas/ListSummary" } } } },
        Claim: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["open", "claimed_by_you", "claimed", "bought"] }, claimed_by: { type: ["string", "null"] },
            bought: { type: "integer" }, still_needed: { type: "integer" },
            shares: { type: "array", items: { type: "object", properties: { name: { type: "string" }, quantity: { type: "integer" }, you: { type: "boolean" } } } },
          },
        },
        Wish: {
          type: "object",
          properties: {
            id: { type: "integer" }, title: { type: "string" }, url: { type: ["string", "null"] }, store: { type: ["string", "null"] }, price_cents: { type: ["integer", "null"] },
            image_url: { type: ["string", "null"] }, notes: { type: ["string", "null"] }, category: { type: "string" }, kind: { type: "string" },
            size: { type: ["string", "null"] }, color: { type: ["string", "null"] }, variant: { type: ["string", "null"] },
            quantity: { type: "integer" }, priority: { type: "integer", description: "1 to 3 stars" }, must_have: { type: "boolean" }, rank: { type: ["integer", "null"] },
            needs_approval: { type: "boolean" }, surprise: { type: "boolean" }, link: { type: "string" },
            claim: { $ref: "#/components/schemas/Claim", description: "Missing on wishes that are for the key's person" },
          },
        },
        ListDetail: {
          type: "object",
          properties: {
            list: { allOf: [{ $ref: "#/components/schemas/ListSummary" }, { type: "object", properties: { description: { type: ["string", "null"] }, about: { type: ["object", "null"], description: "Age, likes, dislikes, sizes and gift notes for the person" } } }] },
            wishes: { type: "array", items: { $ref: "#/components/schemas/Wish" } },
          },
        },
        SearchResult: { type: "object", properties: { total: { type: "integer" }, wishes: { type: "array", items: { allOf: [{ $ref: "#/components/schemas/Wish" }, { type: "object", properties: { list_id: { type: "integer" }, list_title: { type: "string" }, for: { type: "string" } } }] } } } },
        WishResult: { type: "object", properties: { wish: { $ref: "#/components/schemas/Wish" } } },
        BoughtResult: { type: "object", properties: { pending_review: { type: "boolean" }, wish: { $ref: "#/components/schemas/Wish" } } },
      },
    },
  };
}
