import { describe, expect, it } from "vitest";
import { ACTION_BINDINGS, ACTION_IDS, classifyPad, PAD_GLYPH_FAMILIES } from "@/services/input";

// R-33.9: `Gamepad.id` to a vendor and a glyph family, with a tolerant parser.

describe("R-33.9 classifyPad", () => {
  const CASES: readonly (readonly [string, string, string])[] = [
    // Firefox form
    ["054c-09cc-Wireless Controller", "sony", "plain"],
    ["045e-02ea-Microsoft X-Box One pad", "microsoft", "letters"],
    // Chrome form
    ["Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)", "sony", "plain"],
    ["Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", "nintendo", "swapped"],
    // Windows XInput: no vendor, name match
    ["Xbox 360 Controller (XInput STANDARD GAMEPAD)", "microsoft", "letters"],
    // Safari's trimmed hex
    ["57e-2009-Pro Controller", "nintendo", "swapped"],
    // macOS style with no vendor: name match only
    ["DualSense Wireless Controller", "sony", "plain"],
    ["Xbox Wireless Controller", "microsoft", "letters"],
    // unknown standard pads and junk read as letters
    ["1234-abcd-Some Third Party Pad", "unknown", "letters"],
    ["", "unknown", "letters"],
    ["💥 not a pad ((((", "unknown", "letters"],
  ];

  it.each(CASES)("R-33.9: %s is %s and draws %s", (id, vendor, family) => {
    const profile = classifyPad(id);
    expect(profile.vendor).toBe(vendor);
    expect(profile.family).toBe(family);
  });

  it("R-33.9: the vendor id wins over a misleading name, and ids parse as numbers", () => {
    const sonyNamedXbox = classifyPad("054c-09cc-Xbox Style Pad");
    expect(sonyNamedXbox.vendor).toBe("sony");
    expect(sonyNamedXbox.vendorId).toBe(0x054c);
    expect(sonyNamedXbox.productId).toBe(0x09cc);
    expect(classifyPad("57e-2009-Pro Controller").vendorId).toBe(0x57e);
  });

  it("R-33.9: the name is the product name the browser reported, without the id decoration", () => {
    expect(classifyPad("054c-09cc-Wireless Controller").name).toBe("Wireless Controller");
    expect(
      classifyPad("Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)").name,
    ).toBe("Wireless Controller");
  });

  it("R-33.9: every pad family classifyPad can return is one of the three drawn families", () => {
    for (const [id] of CASES) expect(PAD_GLYPH_FAMILIES).toContain(classifyPad(id).family);
  });

  it("R-33.11: every action has a keyboard binding or a pad button for the prompt to draw", () => {
    for (const id of ACTION_IDS) {
      const b = ACTION_BINDINGS[id];
      expect(b.keyboard.length + b.pad.length, id).toBeGreaterThan(0);
      // Movement is the left stick on the pad (no button), and up and down focus has no key.
      if (!/^move/.test(id)) expect(b.pad.length, id).toBeGreaterThan(0);
      if (id !== "navUp" && id !== "navDown") expect(b.keyboard.length, id).toBeGreaterThan(0);
    }
  });
});
