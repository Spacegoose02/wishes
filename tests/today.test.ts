import { describe, expect, it } from "vitest";
import { localToday } from "@/lib/format";

describe("localToday", () => {
  it("uses the server's own date, not UTC's", () => {
    // 9 PM on Christmas Eve, local time: UTC may already be on the 25th.
    const eve = new Date(2026, 11, 24, 21, 0, 0).getTime();
    expect(localToday(eve)).toBe("2026-12-24");
    expect(localToday(new Date(2026, 0, 5, 0, 1).getTime())).toBe("2026-01-05");
  });
});
