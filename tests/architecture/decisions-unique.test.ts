// DEC-1 -- every `## D-n` heading in DECISIONS.md is unique. Decision numbers are cited from code,
// tests and other docs (AGENTS.md §1: IDs are permanent), so a clash between two branches that
// both took the next number must fail here instead of silently merging into two decisions with
// one name. The control cases keep the detector live in both directions (AGENTS.md §6).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HEADING = /^## (D-\d+)\b/gm;

function duplicateIds(markdown: string): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const m of markdown.matchAll(HEADING)) {
    const id = m[1] as string;
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

describe("DEC-1 -- decision headings are unique", () => {
  it("flags a repeated number", () => {
    expect(duplicateIds("## D-1 — a\n\n## D-2 — b\n\n## D-1 — c\n")).toEqual(["D-1"]);
  });

  it("passes distinct numbers, and D-1 is not confused with D-10", () => {
    expect(duplicateIds("## D-1 — a\n\n## D-10 — b\n\n## D-100 — c\n")).toEqual([]);
  });

  it("DECISIONS.md has no duplicate `## D-n` heading", () => {
    const text = readFileSync(resolve(__dirname, "../../docs/design/DECISIONS.md"), "utf8");
    expect(text.match(HEADING)?.length ?? 0).toBeGreaterThan(100);
    expect(duplicateIds(text)).toEqual([]);
  });
});
