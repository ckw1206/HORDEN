// Section citations into `AGENTS.md` and the design charter must name a section that exists
// (`docs/MAINTAINING-AGENTS.md` §6: section numbers are stable, and a moved section's citations
// move with it). This checks existence only; whether a citation still means the same thing is a
// review duty, because a test cannot read intent.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../..");

/** Section numbers declared by `## 2.` / `### 2.1` headings in a markdown file. */
export function sectionNumbers(markdown: string): Set<string> {
  const found = new Set<string>();
  const heading = /^#{2,4} (\d+(?:\.\d+)*)[.\s]/gm;
  for (let m = heading.exec(markdown); m !== null; m = heading.exec(markdown))
    found.add(m[1] ?? "");
  return found;
}

const AGENTS_CITE = /AGENTS(?:\.md)?`? ?§ ?(\d+(?:\.\d+)*)/g;
const CHARTER_CITE = /(?:charter|DESIGN-CHARTER(?:\.md)?)\]?`? ?§ ?(\d+(?:\.\d+)*)/g;

/** Each citation in `text` whose section number is not among the target's headings. */
export function danglingCitations(
  text: string,
  agents: Set<string>,
  charter: Set<string>,
): string[] {
  const bad: string[] = [];
  for (const [pattern, known] of [
    [AGENTS_CITE, agents],
    [CHARTER_CITE, charter],
  ] as const) {
    for (const m of text.matchAll(pattern)) if (!known.has(m[1] ?? "")) bad.push(m[0]);
  }
  return bad;
}

const read = (path: string): string => readFileSync(resolve(REPO, path), "utf8");

describe("section citations (MAINTAINING-AGENTS §6)", () => {
  const agents = sectionNumbers(read("AGENTS.md"));
  const charter = sectionNumbers(read("docs/design/DESIGN-CHARTER.md"));

  it("reads the real section numbers from both files", () => {
    expect(agents.has("2.1")).toBe(true);
    expect(agents.has("11")).toBe(true);
    expect(charter.has("6.6")).toBe(true);
  });

  it("rejects a citation of a missing section and accepts an existing one", () => {
    const sample = [
      "see `AGENTS.md` §2.1",
      "AGENTS §11",
      "[charter §6.6](docs/design/DESIGN-CHARTER.md)",
      "`AGENTS.md` §99",
      "AGENTS.md §2.9",
      "the charter §42",
    ].join("\n");
    expect(danglingCitations(sample, agents, charter)).toEqual([
      "AGENTS.md` §99",
      "AGENTS.md §2.9",
      "charter §42",
    ]);
  });

  it("every citation in tracked docs and code names an existing section", () => {
    const files = spawnSync(
      "git",
      // This file is excluded: its control samples cite missing sections on purpose. Archived notes
      // under `docs/handoff/notes-*` are kept verbatim and may cite sections that no longer exist.
      [
        "ls-files",
        "--",
        "*.md",
        "*.ts",
        "*.tsx",
        "*.cjs",
        "*.mjs",
        ":!docs/research",
        ":!docs/handoff/notes-*",
        ":!tests/architecture/section-citations.test.ts",
      ],
      { cwd: REPO, encoding: "utf8" },
    ).stdout.split("\n");
    const bad: string[] = [];
    for (const file of files) {
      if (file === "") continue;
      for (const cite of danglingCitations(read(file), agents, charter))
        bad.push(`${file}: ${cite}`);
    }
    expect(bad).toEqual([]);
  });
});
