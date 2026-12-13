import { describe, expect, it } from "vitest";
import { tidySpokenWish } from "@/lib/spoken";

describe("spoken wishes", () => {
  it.each([
    ["um I really want a red bike please", "Red bike"],
    ["I wish for the Lego fire station", "Lego fire station"],
    ["can I have some slime", "Slime"],
    ["Baxter, I would like an owl plushie. Thank you!", "Owl plushie"],
    ["dinosaur pajamas", "Dinosaur pajamas"],
    ["please", ""],
  ])("%s -> %s", (said, wish) => {
    expect(tidySpokenWish(said)).toBe(wish);
  });
});
