/**
 * `tools/glyphs/build-glyphs.mjs` (R-33.9, D-555): the committed sprite is exactly what the
 * script writes, it holds the three face families and no shapes family, and every glyph the
 * prompts can ask for exists in it.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { glyphId } from "@/ui/root/kit";

const COMMITTED = readFileSync("public/assets/input/glyphs.svg", "utf8");
const ids = [...COMMITTED.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]!);

describe("R-33.9 glyph sprite", () => {
  it("R-33.9: the committed sprite is byte-identical to a fresh build", () => {
    const out = join(mkdtempSync(join(tmpdir(), "glyphs-")), "glyphs.svg");
    execFileSync(process.execPath, ["tools/glyphs/build-glyphs.mjs", out]);
    expect(readFileSync(out, "utf8")).toBe(COMMITTED);
  });

  it("R-33.9: the sprite is well-formed XML: no tag repeats an attribute, and every symbol closes", () => {
    const tags = COMMITTED.match(/<[a-zA-Z][^>]*>/g) ?? [];
    const repeated = tags.filter((tag) => {
      const names = [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map((m) => m[1]!);
      return new Set(names).size !== names.length;
    });
    expect(repeated).toEqual([]);
    expect((COMMITTED.match(/<symbol /g) ?? []).length).toBe((COMMITTED.match(/<\/symbol>/g) ?? []).length);
    expect(COMMITTED.trim().endsWith("</svg>")).toBe(true);
  });

  it("R-33.9: three face families with four positions each, and no shapes family", () => {
    for (const family of ["letters", "swapped", "plain"]) {
      for (const position of ["bottom", "right", "left", "top"]) {
        expect(ids).toContain(`${family}-${position}`);
      }
    }
    expect(ids.filter((id) => /shapes|cross|circle|square|triangle/i.test(id))).toEqual([]);
    expect(COMMITTED).not.toMatch(/shapes/i);
  });

  it("R-33.9: every glyph a prompt can ask for, in every family, is in the sprite", () => {
    for (const family of ["letters", "swapped", "plain"] as const) {
      for (let button = 0; button <= 15; button += 1) {
        const id = glyphId(family, button);
        if (button === 10 || button === 11 || button === 8 || button === 9 || button >= 4) {
          expect(id, `${family} ${button}`).not.toBeNull();
        }
        if (id !== null) expect(ids, `${family} ${button}`).toContain(id);
      }
    }
  });

  it("R-33.9: the swapped family draws A and B, and X and Y, in each other's positions", () => {
    const body = (id: string): string => new RegExp(`<symbol id="${id}"[^>]*>(.*?)</symbol>`).exec(COMMITTED)![1]!;
    expect(body("letters-bottom")).not.toBe(body("swapped-bottom"));
    expect(body("letters-bottom")).toBe(body("swapped-right"));
    expect(body("letters-left")).toBe(body("swapped-top"));
  });
});
