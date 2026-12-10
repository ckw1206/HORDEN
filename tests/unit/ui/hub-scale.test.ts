/** The camp is drawn at 1440×900 and zoomed as one piece (design system, CampScreen). */
import { describe, expect, it } from "vitest";
import { hubScale } from "@/ui/hub";

describe("hubScale", () => {
  it("is 1 at the design size", () => {
    expect(hubScale(1440, 900)).toBe(1);
  });

  it("zooms by the tighter axis: 1.6 at 2560×1440, 1.41 at 2560×1266", () => {
    expect(hubScale(2560, 1440)).toBeCloseTo(1.6, 5);
    expect(hubScale(2560, 1266)).toBeCloseTo(1.4067, 3);
  });

  it("leaves the stacked phone layout (under 900 px wide) at the UI-scale step alone", () => {
    expect(hubScale(390, 844)).toBe(1);
    expect(hubScale(800, 600, 1.25)).toBe(1.25);
  });

  it("never goes under 0.8 or over 2, then multiplies the UI-scale step", () => {
    expect(hubScale(960, 540)).toBe(0.8);
    expect(hubScale(7680, 4320)).toBe(2);
    expect(hubScale(1440, 900, 1.25)).toBe(1.25);
    expect(hubScale(7680, 4320, 1.5)).toBe(3);
  });
});
