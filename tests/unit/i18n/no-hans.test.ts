/**
 * The no-Hans gate (docs/design/localization-zh-hant.md § 3–§ 4): the shipped zh-Hant-TW copy
 * must contain no Simplified-only code point and no banned CN word. Every direction is probed —
 * a check that cannot fail is a defect, and flagging legal Traditional usage would be a defect
 * in the other direction.
 */

import { describe, expect, it } from "vitest";

import {
  BANNED_WORDS,
  ZH_LOCALE,
  collectZhStrings,
  findBannedWords,
  findHansChars,
  scanZhLocale,
} from "../../../tools/i18n/no-hans.mjs";

describe("no-Hans gate: the scan reads real strings", () => {
  it("collects the zh-Hant-TW side of every catalog and the locale constants", () => {
    const entries = collectZhStrings();
    // Floor: the shipped copy is well past this; if an import or the scan ever breaks, the
    // collection collapses to empty and this fails instead of passing vacuously.
    expect(entries.length).toBeGreaterThan(150);
    expect(entries.every((e) => e.value.length > 0)).toBe(true);
    const kit = entries.find((e) => e.path === "ui/root/kit.languageButton");
    expect(kit?.value).toBe("語言");
    const endonym = entries.find((e) => e.path === "LOCALE_ENDONYMS");
    expect(endonym?.value).toBe("繁體中文");
  });

  it("ships zh-Hant-TW strings free of Simplified-only code points and banned words", () => {
    expect(scanZhLocale()).toEqual([]);
  });
});

describe("no-Hans gate: probes that prove it can fail", () => {
  it("flags Simplified-only characters in every position of a string", () => {
    for (const probe of ["汉", "先设置好", "写一本书", "学生的护身符"]) {
      expect(findHansChars(probe).length, probe).toBeGreaterThan(0);
    }
    expect(findHansChars("漢").length).toBe(0);
    expect(findHansChars("漢設戰書學裏裡著")).toEqual([]);
  });

  it("never flags characters that are legal in Traditional text", () => {
    // Script-shared characters (井) and characters legal in both scripts (后, 着, 台) pass:
    // flagging them would fail correct TW copy (localization-zh-hant.md § 4, residual risks).
    expect(findHansChars("井后着台臺標準擊率")).toEqual([]);
    expect(findHansChars("繁體中文")).toEqual([]);
  });

  it("flags banned words and passes their TW replacements", () => {
    expect(BANNED_WORDS.map((b) => b.word)).toEqual(["概率", "設置", "信息"]);
    for (const entry of BANNED_WORDS) {
      expect(findBannedWords(`提高${entry.word}`).length, entry.word).toBe(1);
      expect(findHansChars(entry.word), entry.word).toEqual([]); // glyph-invisible: why the word layer exists
      expect(findBannedWords(`提高${entry.use}`).length, entry.use).toBe(0);
    }
  });

  it("does not ban the open-question spelling family yet", () => {
    // 爆擊 vs 暴擊 is an open owner question; banning either side before the answer would
    // pre-empt it (localization-zh-hant.md § 3).
    expect(findBannedWords("爆擊率 暴擊率")).toEqual([]);
  });

  it("scans the locale tag itself against the structural rule", () => {
    expect(ZH_LOCALE).toMatch(/^zh-Hant(-TW)?$/);
    expect(ZH_LOCALE).not.toBe("zh");
    expect(ZH_LOCALE).not.toBe("zh-TW");
  });
});
