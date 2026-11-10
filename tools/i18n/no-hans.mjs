// The no-Hans gate: no Simplified Chinese may ship (docs/design/localization-zh-hant.md § 4).
// Every zh-Hant-TW string the product can show — the real catalog modules imported here, not a
// regex over source text — plus the locale constants, is checked against two lists:
//
//   1. Simplified-only ideograph code points (UAX #38 §3.7.1 case 3), from the committed
//      Unicode data file tools/i18n/unihan-hans.txt — the scan stays offline and deterministic.
//   2. Mainland-flavored words built entirely of script-shared characters (概率/設置/信息),
//      which no code point scan can see; the word layer bans them by substring (§ 3).
//
// English records are exempt — they may contain anything. This module resolves `@/` imports,
// so it runs inside the vitest (vite) loader like the unit tests; the gate itself is
// tests/unit/i18n/no-hans.test.ts.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { KIT_CATALOG, LANGUAGE_MENU_TITLE, LOCALE_CODES, LOCALE_ENDONYMS } from "@/ui/root/kit";
import { HUB_CATALOG } from "@/ui/hub";
import { LAB_CATALOG } from "@/ui/hub/lab";
import { STATISTICS_CATALOG } from "@/ui/hub/statistics";
import { HUD_CATALOG } from "@/ui/hud";
import { OVERLAY_CATALOG, RESULTS_CATALOG } from "@/ui/overlays";
import { PAUSE_CATALOG } from "@/ui/overlays/pause";
import { SETTINGS_OVERLAY_CATALOG } from "@/ui/overlays/settings";
import { CONTROLS_CATALOG, SETTINGS_CATALOG } from "@/ui/settings";
import { BOOT_CATALOG, START_CATALOG } from "@/ui/start";

/** The only Chinese locale the product ships; the English side is never scanned. */
export const ZH_LOCALE = "zh-Hant-TW";

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Parse `U+XXXX` lines from the committed Simplified-only code point list. A suspiciously
 * small parse (truncated or corrupted data) throws, so the gate can never pass vacuously.
 *
 * @param {string} text
 * @returns {Set<number>}
 */
function parseHansCodePoints(text) {
  const codes = new Set();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
    const match = /^U\+([0-9A-Fa-f]{4,6})$/.exec(trimmed);
    if (!match) throw new Error(`unihan-hans.txt: unparseable line "${trimmed}"`);
    codes.add(Number.parseInt(match[1], 16));
  }
  if (codes.size < 5000) {
    throw new Error(`unihan-hans.txt: only ${codes.size} code points — data file looks broken`);
  }
  return codes;
}

/** Code points that are Simplified-only per Unicode; any occurrence in zh-Hant-TW copy is a defect. */
export const HANS_ONLY_CODE_POINTS = parseHansCodePoints(
  readFileSync(join(HERE, "unihan-hans.txt"), "utf8"),
);

/**
 * CN wording that survives every glyph-level check because every character in it is
 * script-shared; each maps to its TW term (localization-zh-hant.md § 3). The 爆擊/暴擊
 * spelling family is NOT here while that choice is an open owner question.
 */
export const BANNED_WORDS = Object.freeze([
  Object.freeze({ word: "概率", use: "機率" }),
  Object.freeze({ word: "設置", use: "設定" }),
  Object.freeze({ word: "信息", use: "資訊" }),
]);

/**
 * Every Simplified-only character in `text`.
 *
 * @param {string} text
 * @returns {{ char: string, codePoint: number }[]}
 */
export function findHansChars(text) {
  const hits = [];
  for (const char of text) {
    const code = char.codePointAt(0);
    if (HANS_ONLY_CODE_POINTS.has(code)) hits.push({ char, codePoint: code });
  }
  return hits;
}

/**
 * Every banned word occurring in `text` (substring match — that is the point of the word
 * layer, the characters themselves are unremarkable).
 *
 * @param {string} text
 * @returns {{ word: string, use: string }[]}
 */
export function findBannedWords(text) {
  return BANNED_WORDS.filter((entry) => text.includes(entry.word));
}

/** Every catalog the product defines, keyed by its module path for finding messages. */
const ZH_CATALOGS = {
  "ui/root/kit": KIT_CATALOG,
  "ui/hub": HUB_CATALOG,
  "ui/hub/lab": LAB_CATALOG,
  "ui/hub/statistics": STATISTICS_CATALOG,
  "ui/hud": HUD_CATALOG,
  "ui/overlays": OVERLAY_CATALOG,
  "ui/overlays/results": RESULTS_CATALOG,
  "ui/overlays/pause": PAUSE_CATALOG,
  "ui/overlays/settings": SETTINGS_OVERLAY_CATALOG,
  "ui/settings": SETTINGS_CATALOG,
  "ui/settings/controls": CONTROLS_CATALOG,
  "ui/start": START_CATALOG,
  "ui/start/boot": BOOT_CATALOG,
};

/** Locale chrome kept as constants rather than catalog keys (UI v2 C17). */
const ZH_CONSTANTS = [
  { path: "LOCALE_ENDONYMS", value: LOCALE_ENDONYMS[ZH_LOCALE] },
  { path: "LOCALE_CODES", value: LOCALE_CODES[ZH_LOCALE] },
  { path: "LANGUAGE_MENU_TITLE", value: LANGUAGE_MENU_TITLE },
];

/**
 * Every zh-Hant-TW string the product can currently show, with its source path. Keys a
 * locale omits fall back to English at runtime and are therefore not scanned.
 *
 * @returns {{ path: string, value: string }[]}
 */
export function collectZhStrings() {
  const found = [];
  for (const [module, catalog] of Object.entries(ZH_CATALOGS)) {
    const localized = catalog[ZH_LOCALE];
    for (const [key, value] of Object.entries(localized)) {
      if (typeof value === "string") found.push({ path: `${module}.${key}`, value });
    }
  }
  for (const entry of ZH_CONSTANTS) {
    if (typeof entry.value === "string") found.push({ path: entry.path, value: entry.value });
  }
  return found;
}

/**
 * Scan every collected zh-Hant-TW string for both lists.
 *
 * @returns {{ path: string, value: string, hans: { char: string, codePoint: number }[], banned: { word: string, use: string }[] }[]}
 */
export function scanZhLocale() {
  const findings = [];
  for (const { path, value } of collectZhStrings()) {
    const hans = findHansChars(value);
    const banned = findBannedWords(value);
    if (hans.length > 0 || banned.length > 0) findings.push({ path, value, hans, banned });
  }
  return findings;
}
