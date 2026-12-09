/** R-30.8: the dash row shows a drain bar while the player is stunned, and none otherwise. */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FlashSlotView } from "@/ui/hud";

const DASH = { charges: 2, chargesMax: 3, rechargeLeft: 1, rechargeMax: 2 };
const html = (stun: { left: number; max: number } | null = null): string =>
  renderToString(<FlashSlotView dash={DASH} stun={stun} />);

describe("H14 stun drain bar", () => {
  it("R-30.8: is absent with no stun and at left 0", () => {
    expect(html()).not.toContain("hud-stun-bar");
    expect(html(null)).not.toContain("hud-stun-bar");
    expect(html({ left: 0, max: 0.6 })).not.toContain("hud-stun-bar");
  });

  it("R-30.8: drains with the share of the stun still to run", () => {
    expect(html({ left: 0.6, max: 0.6 })).toContain("--hz-stun:100");
    expect(html({ left: 0.3, max: 0.6 })).toContain("--hz-stun:50");
    expect(html({ left: 0.15, max: 0.6 })).toContain("--hz-stun:25");
  });
});
