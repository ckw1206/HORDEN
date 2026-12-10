/**
 * The self-hosted faces (`public/fonts/README.md`): the Noto Sans TC subset covers every CJK
 * character the interface sources hold, the README records the hash of every served font
 * file, and no face is loaded from another origin.
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CHARSET_PATH,
  collectSourceCodePoints,
  isCjk,
  parseCharSet,
} from "../../../tools/fonts/collect-chars.mjs";
import { WINDOW_CSS } from "@/ui/root/kit";

const FONTS = join("public", "fonts");

describe("Noto Sans TC subset", () => {
  const committed = new Set(parseCharSet(readFileSync(CHARSET_PATH, "utf8")));

  it("holds every CJK character of the UI and content sources", () => {
    const sourceCjk = collectSourceCodePoints().filter(isCjk);
    // Floor: the zh-Hant catalogs alone hold hundreds; an empty scan must not pass.
    expect(sourceCjk.length).toBeGreaterThan(500);
    const missing = sourceCjk
      .filter((code) => !committed.has(code))
      .map((code) => String.fromCodePoint(code));
    expect(missing, "rerun tools/fonts/collect-chars.mjs and subset-fonts.py").toEqual([]);
  });

  it("flags a character the set lacks", () => {
    expect(isCjk("鑫".codePointAt(0) as number)).toBe(true);
    expect(isCjk("A".codePointAt(0) as number)).toBe(false);
    expect(() => parseCharSet("U+4E00\nnot a code point\n")).toThrow(/unparseable/);
  });
});

describe("served font files", () => {
  it("each has its SHA-256 recorded in the README", () => {
    const readme = readFileSync(join(FONTS, "README.md"), "utf8");
    const files = readdirSync(FONTS).filter((name) => /\.(ttf|woff2)$/.test(name));
    expect(files.length).toBe(5);
    for (const name of files) {
      const hash = createHash("sha256")
        .update(readFileSync(join(FONTS, name)))
        .digest("hex");
      expect(readme, name).toContain(`${hash}  ${name}`);
    }
  });

  it("are loaded from the app's own origin only", () => {
    expect(WINDOW_CSS).not.toMatch(/url\("?https?:/);
    expect(WINDOW_CSS).not.toMatch(/fonts\.googleapis|@import/);
  });
});
