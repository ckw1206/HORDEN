/** The static legal pages: design tokens in sync, both languages, placeholders marked. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildUiCustomProperties } from "@/ui/root/ui-tokens";

const css = readFileSync("public/legal.css", "utf8");
const canonical = new Map(
  buildUiCustomProperties()
    .split(";--")
    .map((d) => d.replace(/^--/, ""))
    .map((d): [string, string] => [d.slice(0, d.indexOf(":")), d.slice(d.indexOf(":") + 1)]),
);

describe("legal.css", () => {
  it("copies design-system tokens that match ui-tokens.ts", () => {
    const used = [...css.matchAll(/(--hz-[a-z0-9-]+):([^;]+);/g)].filter(
      ([, name]) => !/font/.test(name!),
    );
    expect(used.length).toBeGreaterThan(20);
    for (const [, name, value] of used) {
      const want = canonical.get(name!.slice(2));
      if (want === undefined) continue; // page-local alias
      const squash = (v: string) => v.replace(/\s+/g, "");
      expect(squash(value!), name).toBe(squash(want));
    }
  });
});

for (const page of ["terms", "privacy"] as const) {
  describe(`${page}.html`, () => {
    const html = readFileSync(`public/${page}.html`, "utf8");
    it("has English and Traditional Chinese documents with a draft banner", () => {
      expect(html).toContain('data-doc-lang="en"');
      expect(html).toContain('data-doc-lang="zh"');
      expect(html.match(/class="draft"/g)).toHaveLength(2);
      expect(html).toContain('href="legal.css"');
    });
    it("marks every placeholder and keeps both languages aligned", () => {
      const [en, zh] = html.split('data-doc-lang="zh"');
      const count = (s: string) => (s.match(/class="ph"/g) ?? []).length;
      expect(count(en!)).toBeGreaterThan(0);
      expect(count(zh!)).toBe(count(en!));
      expect((en!.match(/<section>/g) ?? []).length).toBe((zh!.match(/<section>/g) ?? []).length);
    });
    it("loads nothing from other hosts", () => {
      expect(html).not.toMatch(/(src|href)="https?:\/\//);
    });
  });
}
