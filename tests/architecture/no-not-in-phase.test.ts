/**
 * No screen says a feature is "not in this phase" (D-666 to D-669, the UI phase). Every entry
 * of `08` §2.4 and of the Controls list that carried the note now ships; a new one must not
 * bring the note back. The test reads the source under `src/` with comments removed, so a
 * string a player could read is what fails it.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "src");

/** Phrases that tell a player a feature is missing for now, in both languages. */
const FORBIDDEN = [/not in this phase/i, /本階段(?:尚未|未提供)/, /尚未開放/];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** The text with block and line comments blanked, keeping string literals. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
}

describe("the UI phase left no 'not in this phase' string", () => {
  it("no source file carries one in code", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(ROOT)) {
      const code = withoutComments(readFileSync(file, "utf8"));
      for (const pattern of FORBIDDEN) {
        if (pattern.test(code)) offenders.push(`${file.slice(ROOT.length + 1)} :: ${pattern}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
