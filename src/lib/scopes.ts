// What a key may do:
//   add  - see the kids it can add for, and add wishes (what every older key can do)
//   read - read the lists its person can see, as they'd see them in Wishes, and search them
//   shop - read, plus claim wishes and mark them bought
export const SCOPES = ["add", "read", "shop"] as const;
export type Scope = (typeof SCOPES)[number];
export const SCOPE_LABELS: Record<Scope, string> = {
  add: "Add wishes",
  read: "Read lists",
  shop: "Claim and mark bought",
};

export function cleanScopes(raw: unknown[]): Scope[] {
  const picked = SCOPES.filter((s) => raw.includes(s));
  return picked.length ? picked : ["add"];
}

// "shop" includes "read".
export function hasScope(scopes: Scope[], need: Scope): boolean {
  return scopes.includes(need) || (need === "read" && scopes.includes("shop"));
}
