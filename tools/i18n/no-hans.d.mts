/**
 * Types for `tools/i18n/no-hans.mjs`. The runtime is plain JavaScript; the checker reads this
 * declaration (a `.mjs` specifier resolves here) and the vitest loader reads the implementation.
 */

export declare const ZH_LOCALE: "zh-Hant-TW";

/** Code points that are Simplified-only per the committed Unicode data. */
export declare const HANS_ONLY_CODE_POINTS: ReadonlySet<number>;

export interface HansHit {
  readonly char: string;
  readonly codePoint: number;
}

export interface BannedWord {
  readonly word: string;
  readonly use: string;
}

/** Simplified-only characters occurring in `text`. */
export declare function findHansChars(text: string): HansHit[];

/** Banned CN wording occurring in `text` (substring match). */
export declare function findBannedWords(text: string): BannedWord[];

export declare const BANNED_WORDS: readonly BannedWord[];

export interface ZhStringEntry {
  readonly path: string;
  readonly value: string;
}

/** Every zh-Hant-TW string the product can currently show, with its source path. */
export declare function collectZhStrings(): ZhStringEntry[];

export interface ZhFinding extends ZhStringEntry {
  readonly hans: HansHit[];
  readonly banned: BannedWord[];
}

/** The full scan: findings are defects; an empty array is the passing state. */
export declare function scanZhLocale(): ZhFinding[];
