/**
 * `ui/root/kit/flag-colors` — the national flag colours of the language menu (UI v2 C17).
 * They are the only colours in UI code that are not palette tokens: a flag's colours are its
 * identity, not part of the game's palette. `tests/unit/render/models/build.test.ts` holds
 * every other UI file to no hex literal.
 */

/** The United States flag (`en-US`). */
export const FLAG_US = { red: "#b22234", white: "#ffffff", blue: "#3c3b6e" } as const;

/** The Republic of China flag (`zh-Hant-TW`). */
export const FLAG_ROC = { red: "#fe0000", blue: "#000095", white: "#ffffff" } as const;
