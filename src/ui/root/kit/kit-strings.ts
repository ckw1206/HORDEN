/**
 * `ui/root/kit/kit-strings` — the copy the shared components own. The zh-Hant-TW strings are
 * drafts awaiting the owner's review. The language menu's title and each locale's endonym are
 * the same in every locale (UI v2 C17), so they are constants, not catalog keys.
 */

import { defineCatalog, type Locale } from "./i18n";

export const KIT_CATALOG = defineCatalog(
  {
    laterTitle: "Later · not in this phase",
    languageButton: "Language",
  },
  {
    laterTitle: "稍後 · 本階段尚未開放",
    languageButton: "語言",
  },
);

/** The language menu's title, written in both languages. */
export const LANGUAGE_MENU_TITLE = "Language · 語言";

/** Each locale's name in its own language; never translated. */
export const LOCALE_ENDONYMS: Readonly<Record<Locale, string>> = {
  "en-US": "English",
  "zh-Hant-TW": "繁體中文",
};

/** The short code the language button shows. */
export const LOCALE_CODES: Readonly<Record<Locale, string>> = {
  "en-US": "EN",
  "zh-Hant-TW": "中文",
};

/** The flag each locale shows, as the `data-flag` value the kit stylesheet paints. */
export const LOCALE_FLAGS: Readonly<Record<Locale, "us" | "roc">> = {
  "en-US": "us",
  "zh-Hant-TW": "roc",
};
