import { describe, expect, it } from "vitest";
import { classifySwipe } from "@/lib/swipe";

describe("classifySwipe (#1872 R17)", () => {
  it.each([
    [-40, 0, "next"],
    [-120, 30, "next"],
    [40, 0, "previous"],
    [90, -20, "previous"],
    [-39, 0, null],
    [39, 0, null],
    [0, 0, null],
    [0, -200, null],
  ] as const)("dx %d, dy %d gives %s", (dx, dy, expected) => {
    expect(classifySwipe(dx, dy)).toBe(expected);
  });

  it("a diagonal more vertical than horizontal never changes the offer", () => {
    expect(classifySwipe(-60, 80)).toBeNull();
    expect(classifySwipe(60, -61)).toBeNull();
    expect(classifySwipe(-60, 60)).toBeNull();
  });
});
