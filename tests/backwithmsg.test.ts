import { beforeAll, describe, expect, it, vi } from "vitest";
import { testDb } from "./helpers";

const revalidated: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidated.push(p) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

let shared: typeof import("@/app/actions/_shared");
beforeAll(async () => {
  await testDb();
  shared = await import("@/app/actions/_shared");
});

describe("going back with a message", () => {
  // Two quick "Mark bought" taps redirect to addresses that only differ after the #, which the
  // browser treats as the same page. Refreshing the page first makes the second one show.
  it("refreshes the page before redirecting to it", () => {
    let to = "";
    try {
      shared.backWithMsg("/purchases/claims?show=tobuy", "ok", "Marked bought", "#item-4");
    } catch (e) {
      to = (e as { to: string }).to;
    }
    expect(revalidated).toEqual(["/purchases/claims"]);
    expect(to).toBe("/purchases/claims?show=tobuy&ok=Marked%20bought#item-4");
  });
});
