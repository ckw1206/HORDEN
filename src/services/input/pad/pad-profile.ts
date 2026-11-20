/**
 * `services/input/pad/pad-profile` — `Gamepad.id` to a vendor and a glyph family (R-33.9).
 * The id format is not standardised, so the parser is tolerant: Chrome's
 * `Name (… Vendor: 054c Product: 09cc)`, Firefox's and Safari's `054c-09cc-Name` (hex not
 * always zero-padded), then a name match, then unknown.
 */

import {
  PAD_VENDOR_MICROSOFT,
  PAD_VENDOR_NINTENDO,
  PAD_VENDOR_SONY,
  type PAD_GLYPH_FAMILIES,
} from "../constants";

export type PadGlyphFamily = (typeof PAD_GLYPH_FAMILIES)[number];
export type PadVendor = "sony" | "microsoft" | "nintendo" | "unknown";

export interface PadProfile {
  readonly vendorId: number | null;
  readonly productId: number | null;
  readonly vendor: PadVendor;
  /** The family `Auto` picks: Sony `plain`, Nintendo `swapped`, everything else `letters`. */
  readonly family: PadGlyphFamily;
  /** The product name the browser reported, for display. */
  readonly name: string;
}

const CHROME_IDS = /Vendor:\s*([0-9a-f]{1,4})\s+Product:\s*([0-9a-f]{1,4})/i;
const FIREFOX_IDS = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i;

function vendorOfId(vendorId: number): PadVendor {
  if (vendorId === PAD_VENDOR_SONY) return "sony";
  if (vendorId === PAD_VENDOR_MICROSOFT) return "microsoft";
  if (vendorId === PAD_VENDOR_NINTENDO) return "nintendo";
  return "unknown";
}

function vendorOfName(name: string): PadVendor {
  if (/x-?box|xinput/i.test(name)) return "microsoft";
  if (/dualsense|dualshock|wireless controller|playstation|\bps[345]\b/i.test(name)) return "sony";
  if (/pro controller|joy-?con|switch/i.test(name)) return "nintendo";
  return "unknown";
}

function familyOf(vendor: PadVendor): PadGlyphFamily {
  if (vendor === "sony") return "plain";
  if (vendor === "nintendo") return "swapped";
  return "letters";
}

/** Classify one `Gamepad.id`. Never throws; junk gives `unknown` and `letters`. */
export function classifyPad(id: string): PadProfile {
  let vendorId: number | null = null;
  let productId: number | null = null;
  let name = id;
  const chrome = CHROME_IDS.exec(id);
  const firefox = FIREFOX_IDS.exec(id);
  if (chrome !== null) {
    vendorId = parseInt(chrome[1]!, 16);
    productId = parseInt(chrome[2]!, 16);
    const paren = id.indexOf(" (");
    name = (paren > 0 ? id.slice(0, paren) : id).trim();
  } else if (firefox !== null) {
    vendorId = parseInt(firefox[1]!, 16);
    productId = parseInt(firefox[2]!, 16);
    name = firefox[3]!.trim();
  }
  let vendor: PadVendor = vendorId === null ? "unknown" : vendorOfId(vendorId);
  if (vendor === "unknown") vendor = vendorOfName(id);
  return { vendorId, productId, vendor, family: familyOf(vendor), name };
}
