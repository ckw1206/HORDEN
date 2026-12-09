#!/usr/bin/env node
/**
 * The character set of the Noto Sans TC subset (`public/fonts/README.md`): every non-ASCII
 * character in the UI and content sources, plus the fixed Latin, punctuation and full-width
 * ranges. One code point per line as `U+XXXX`, ascending.
 *
 *   node tools/fonts/collect-chars.mjs [out.txt]
 *
 * Default output: tools/fonts/noto-sans-tc-chars.txt. Deterministic: two runs over the same
 * sources give the same bytes. `tests/unit/ui/font-subset.test.ts` fails when a source holds a
 * CJK character the committed set lacks; rerun this script and `subset-fonts.py` then.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");

/** The ranges every subset keeps, whatever the sources hold (inclusive). */
export const FIXED_RANGES = [
  [0x0020, 0x007e], // Basic Latin
  [0x00a0, 0x00ff], // Latin-1 Supplement
  [0x2000, 0x206f], // General Punctuation
  [0x2190, 0x2193], // the four arrows
  [0x2460, 0x2473], // circled numbers
  [0x25a0, 0x25ff], // Geometric Shapes
  [0x3000, 0x303f], // CJK Symbols and Punctuation
  [0xff01, 0xff5e], // Full-width ASCII forms
];

/** The source trees whose strings the UI can show. */
const SOURCE_DIRS = ["src"];

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}

/** Every non-ASCII code point in the source files, ascending. */
export function collectSourceCodePoints(root = ROOT) {
  const files = [];
  for (const dir of SOURCE_DIRS) walk(join(root, dir), files);
  files.sort();
  const codes = new Set();
  for (const file of files) {
    for (const char of readFileSync(file, "utf8")) {
      const code = char.codePointAt(0);
      if (code > 0x7f) codes.add(code);
    }
  }
  return [...codes].sort((a, b) => a - b);
}

/** Whether `code` is a CJK ideograph, kana or bopomofo, the scripts only Noto Sans TC covers. */
export function isCjk(code) {
  return (
    (code >= 0x3040 && code <= 0x31ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0x20000 && code <= 0x3134f)
  );
}

/** The whole subset: the fixed ranges plus every source code point. */
export function buildCharSet(root = ROOT) {
  const codes = new Set();
  for (const [from, to] of FIXED_RANGES) for (let c = from; c <= to; c++) codes.add(c);
  for (const code of collectSourceCodePoints(root)) codes.add(code);
  return [...codes].sort((a, b) => a - b);
}

/** The text form of a set, one `U+XXXX` per line. */
export function formatCharSet(codes) {
  return `${codes.map((c) => `U+${c.toString(16).toUpperCase().padStart(4, "0")}`).join("\n")}\n`;
}

/** Parse the text form back to code points. */
export function parseCharSet(text) {
  const codes = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const match = /^U\+([0-9A-F]{4,6})$/.exec(trimmed);
    if (!match) throw new Error(`noto-sans-tc-chars.txt: unparseable line "${trimmed}"`);
    codes.push(Number.parseInt(match[1], 16));
  }
  return codes;
}

export const CHARSET_PATH = join(HERE, "noto-sans-tc-chars.txt");

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ? resolve(process.argv[2]) : CHARSET_PATH;
  const codes = buildCharSet();
  writeFileSync(out, formatCharSet(codes));
  console.log(`${codes.length} code points (${codes.filter(isCjk).length} CJK) -> ${out}`);
}
