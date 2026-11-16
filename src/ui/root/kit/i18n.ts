/**
 * `ui/root/kit/i18n` — keyed string catalogs per locale and `Intl` formatting (UI v2 F9).
 *
 * A screen's `*-strings.ts` defines one catalog with {@link defineCatalog}: the English record
 * is complete and is the type of the key set; the other locale may omit keys. A screen reads
 * the active locale's strings with {@link resolveStrings}. A key the locale lacks falls back
 * to English, and while the missing-key flag is on (the app turns it on in dev builds) the
 * fallback is prefixed with {@link MISSING_KEY_MARK}, so an untranslated string is visible on
 * screen rather than silently English.
 *
 * The locale is a UI setting. It never reaches the sim and is not part of the `R-16.5` run hash.
 */

import type { UiLocale } from "@/core/contracts";

/** The supported locales; `en-US` is the default and the fallback. */
export type Locale = UiLocale;

export const LOCALES: readonly Locale[] = ["en-US", "zh-Hant-TW"];

export const DEFAULT_LOCALE: Locale = "en-US";

/** True when `value` names a supported locale. */
export function isLocale(value: unknown): value is Locale {
  return value === "en-US" || value === "zh-Hant-TW";
}

/** A resolved set of strings: every key has a value. */
export type Strings<K extends string> = Readonly<Record<K, string>>;

/** A catalog: the complete English record and a possibly partial record for every other locale. */
export interface Catalog<K extends string> {
  readonly "en-US": Strings<K>;
  readonly "zh-Hant-TW": Partial<Strings<K>>;
}

/** The prefix a fallback string carries while the missing-key flag is on. */
export const MISSING_KEY_MARK = "⚠";

let flagMissing = false;

/** Turn the visible missing-key flag on or off (the app sets it from its dev-build flag). */
export function setMissingKeyFlag(on: boolean): void {
  flagMissing = on;
}

/** Define a catalog. `zhHantTW` may omit keys; it may not add keys English lacks. */
export function defineCatalog<const E extends Record<string, string>>(
  en: E,
  zhHantTW: Partial<Record<keyof E, string>>,
): Catalog<Extract<keyof E, string>> {
  return { "en-US": en, "zh-Hant-TW": zhHantTW } as Catalog<Extract<keyof E, string>>;
}

/** The keys a locale lacks, for a test that lists what still needs translating. */
export function missingKeys<K extends string>(catalog: Catalog<K>, locale: Locale): readonly K[] {
  const localized = catalog[locale];
  return (Object.keys(catalog["en-US"]) as K[]).filter((key) => localized[key] === undefined);
}

/** The strings of `catalog` in `locale`, each missing key filled from English (flagged in dev). */
export function resolveStrings<K extends string>(catalog: Catalog<K>, locale: Locale): Strings<K> {
  const en = catalog["en-US"];
  if (locale === "en-US") return en;
  const localized = catalog[locale];
  const out = {} as Record<K, string>;
  for (const key of Object.keys(en) as K[]) {
    const value = localized[key];
    out[key] = value ?? (flagMissing ? `${MISSING_KEY_MARK}${en[key]}` : en[key]);
  }
  return out;
}

/** Replace each `{name}` in `template` with `values[name]`; an unknown name stays as written. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/**
 * The display text of a content record for `locale`: its localized text when the record
 * carries one, else the English text (`11` §4 (11.4.9)). English stays byte-identical.
 */
export function pickLocalized(locale: Locale, en: string, zhHant: string | undefined): string {
  return locale === "zh-Hant-TW" && zhHant !== undefined ? zhHant : en;
}

const numberFormats = new Map<Locale, Intl.NumberFormat>();
const twoDigitFormats = new Map<Locale, Intl.NumberFormat>();

function cached(
  cache: Map<Locale, Intl.NumberFormat>,
  locale: Locale,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  let format = cache.get(locale);
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, options);
    cache.set(locale, format);
  }
  return format;
}

/** An integer or decimal in the locale's digits and grouping. */
export function formatNumber(value: number, locale: Locale): string {
  return cached(numberFormats, locale, { maximumFractionDigits: 2 }).format(value);
}

/**
 * A duration in whole seconds as `m:ss`, or `h:mm:ss` from an hour up, each part through the
 * locale's digits. Negative and non-finite values read as zero.
 */
export function formatClock(seconds: number, locale: Locale): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = cached(twoDigitFormats, locale, { minimumIntegerDigits: 2, useGrouping: false });
  const one = cached(numberFormats, locale, { maximumFractionDigits: 2 });
  return h > 0
    ? `${one.format(h)}:${two.format(m)}:${two.format(s)}`
    : `${one.format(m)}:${two.format(s)}`;
}
