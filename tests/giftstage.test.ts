import { describe, expect, it } from "vitest";
import { cleanHidingSpot, closetSummary, stageInfo, validStage } from "@/lib/giftstage";

describe("gift closet", () => {
  it("knows the stages and falls back to bought", () => {
    expect(validStage("wrapped")).toBe("wrapped");
    expect(validStage("lost")).toBeUndefined();
    expect(stageInfo("nope").id).toBe("bought");
  });

  it("sums up what's left to do", () => {
    expect(closetSummary([{ stage: "bought" }, { stage: "arrived" }, { stage: "arrived" }, { stage: "wrapped" }]))
      .toBe("1 on the way · 2 to wrap · 1 wrapped and ready");
    expect(closetSummary([])).toBe("");
  });

  it("tidies hiding spots", () => {
    expect(cleanHidingSpot("  top   shelf\n of the closet ")).toBe("top shelf of the closet");
    expect(cleanHidingSpot("x".repeat(500))).toHaveLength(120);
  });
});
