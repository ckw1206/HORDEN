// The comment-policy control for `horden/no-history-comments` (`AGENTS.md` §5: comments
// explain the code, not its history; git holds history).
//
// Two directions, because a rule can fail either way: every banned history form must be
// REJECTED, and every sanctioned citation form must PASS (a rule that rejects legal
// comments is as broken as one that accepts illegal ones). The two axes the rule has
// are crossed rather than varied one at a time: each sample is run in every comment
// style (`//`, `/* */`, JSDoc, and wrapped over two lines), so a pattern that only
// works on one style cannot pass.
//
// The probe goes to the real `eslint` on stdin with `--stdin-filename`, so the repo's
// own `.eslintrc.cjs` wiring is what is tested — deleting the rule from the config
// fails the "rejected" column. All cases go in ONE lint invocation, each case a
// comment followed by a declaration on a known line, so the test costs one subprocess.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../..");
const RULE = "horden/no-history-comments";

/** The in-tree plugin source, loaded directly for the `findHistory` assertions. */
const PLUGIN_DIR = resolve(REPO, "tools/eslint-plugin-horden");
const plugin = createRequire(import.meta.url)(PLUGIN_DIR) as {
  findHistory(text: string): { id: string; match: string; index: number } | null;
};

/** One sample comment text and the comment style to wrap it in. */
type Style = "line" | "block" | "jsdoc" | "wrapped";
const STYLES: readonly Style[] = ["line", "block", "jsdoc", "wrapped"];

/**
 * Render `text` as a comment of the given style. `wrapped` splits at the first space
 * after the midpoint, so a two-word phrase may straddle the line break.
 */
function render(text: string, style: Style): string {
  switch (style) {
    case "line":
      return `// ${text}`;
    case "block":
      return `/* ${text} */`;
    case "jsdoc":
      return `/**\n * ${text}\n */`;
    case "wrapped": {
      const cut = text.indexOf(" ", Math.floor(text.length / 2));
      if (cut < 0) return `/*\n * ${text}\n */`;
      return `/**\n * ${text.slice(0, cut)}\n * ${text.slice(cut + 1)}\n */`;
    }
  }
}

/** Every banned form, one or more samples each. The id is the family the rule names. */
const BANNED: readonly { readonly family: string; readonly text: string }[] = [
  { family: "task-id", text: "added by T34 to cover the leak" },
  { family: "task-id", text: "the T112 mechanism" },
  { family: "task-id", text: "task-15 moved the accessors" },
  { family: "task-id", text: "Task 1 set this" },
  { family: "task-id", text: "the M0.5-7 race" },
  { family: "round", text: "found in review round 6" },
  { family: "round", text: "tightened in M4 round 2" },
  { family: "round", text: "the round-7 counterfactual" },
  { family: "round", text: "rewritten in the fix round" },
  { family: "round", text: "nothing in the suite did this before this round" },
  { family: "round", text: "settled in the grill round" },
  { family: "round", text: "grill-rounds found it" },
  { family: "round", text: "as decided in the last round" },
  { family: "round", text: "reverted in the previous round" },
  { family: "round", text: "grill round 3 caught it" },
  { family: "review-finding", text: "closes the review finding about aliasing" },
  { family: "review-finding", text: "the REV-03 supplement" },
  { family: "review-finding", text: "REV3 says so" },
  { family: "owner-decision", text: "per the owner decision" },
  { family: "owner-decision", text: "owner-approved shape" },
  { family: "owner-decision", text: "on the owner instruction" },
  { family: "owner-decision", text: "the owner ruling stands" },
  { family: "coordinator", text: "reported to the coordinator" },
  { family: "coordinator", text: "the Coordinator's ruling" },
  { family: "date", text: "measured 2026-10-31" },
  { family: "date", text: "amended 2030-01-02 after review" },
  { family: "fix-n", text: "Fix 3 replaced the scan" },
  { family: "fix-n", text: "pre-fix this asserted nothing" },
  { family: "file-line", text: "see fight-lab.ts:243 for the call" },
  { family: "file-line", text: "spec in 14-testing.md:719" },
  { family: "file-line", text: "defined at types.tsx:7" },
  { family: "file-line", text: "see `02` line 745 for the order" },
  { family: "file-line", text: "per 02 line 745" },
  { family: "file-line", text: "mirrors fight-lab.ts line 243" },
  { family: "file-line", text: "see `lab-tapes.tsx` line 19" },
  { family: "file-line", text: "see feel-lab.mjs:88 for the call" },
  { family: "file-line", text: "see eslintrc.cjs:12 for the wiring" },
  { family: "file-line", text: "mirrors feel-lab.mjs line 88" },
];

/** Sanctioned forms and look-alikes the rule must leave alone. */
const ALLOWED: readonly string[] = [
  "rule R-2.11 pins the pool size",
  "see R-16.6 and `01-core-rules.md` R-16.1",
  "design doc §5.3 and §8.1.2 clause 3",
  "per `15` §5 M4 and `14` §9",
  "the D-11 decision and Q-17 question",
  "the D1 domain, `12` §2",
  "gated by the @M7 browser tag",
  "T1 and T6 are the §8.1 transaction rows",
  "a prefix match, then fix the key and round to nearest",
  "round(runTimeS * 60) is exact; Math.round-to-even differs",
  "a round-trip through JSON; round-robin over archetypes",
  "fix 180 s is the survival length, fixed by the balance table",
  "fixed in place; fixes the tail",
  "the tasks list and the task queue",
  "the version is 1.1 and the key is `saveVersion`",
  "file.ts is the entry; line 12 of it is not cited by number",
  "host:5173 and http://localhost:5173/ are not file citations",
  "the 2^53-1 limit, 20-30 ticks, and 2026 as a bare year",
  "a single line 5 chars wide",
  "the first line of the header",
  "the 02 lines of output",
  "round 2 of the loop runs the retry",
  "line 12 of the file is blank",
  "a 1.02 line 5 chars wide",
  "world coordinates and the coordinate frame",
  "the owner field of the handle table",
  "the owner of a pooled slot releases it",
  "a code review tool, and the review step of a pipeline",
  "peer review of the data, not of the history",
];

/** Banned text in code (a string, an identifier) is not a comment and must pass. */
const CODE_ONLY = [
  'export const a = "T34 on 2026-11-05 per the coordinator, fix round 6, REV-03, foo.ts:12, `02` line 745";',
  "export const b = { coordinator: 1, task15: 2 };",
];

interface Case {
  readonly label: string;
  readonly startLine: number;
}

/** Build one probe source: each case is a comment then a declaration. */
function build(texts: readonly { label: string; source: string }[]): {
  source: string;
  cases: Case[];
} {
  const out: string[] = [];
  const cases: Case[] = [];
  let line = 1;
  texts.forEach((t, i) => {
    cases.push({ label: t.label, startLine: line });
    out.push(t.source, `export const c${i} = ${i};`);
    line += t.source.split("\n").length + 1;
  });
  return { source: `${out.join("\n")}\n`, cases };
}

/** Lint `source` as `src/sim/probe.ts` (the strictest scope) and return rule hits by line. */
function lint(source: string): ReadonlySet<number> {
  const res = spawnSync(
    "node_modules/.bin/eslint",
    ["--stdin", "--stdin-filename", "src/sim/probe.ts", "-f", "json"],
    { cwd: REPO, input: source, encoding: "utf8" },
  );
  if (res.error) throw res.error;
  const parsed = JSON.parse(res.stdout) as {
    messages: { ruleId: string | null; line: number; message: string }[];
  }[];
  const hits = new Set<number>();
  for (const m of parsed[0]?.messages ?? []) {
    if (m.ruleId === RULE) hits.add(m.line);
    else if (m.ruleId === null) throw new Error(`probe failed to parse/lint: ${m.message}`);
  }
  return hits;
}

/** Hit lines for a case: any reported line inside its comment extent. */
function hitIn(hits: ReadonlySet<number>, c: Case, span: number): boolean {
  for (let l = c.startLine; l < c.startLine + span; l++) if (hits.has(l)) return true;
  return false;
}

describe("horden/no-history-comments — banned history forms are rejected in every comment style", () => {
  const rows = BANNED.flatMap((b) =>
    STYLES.map((style) => ({
      label: `${b.family} | ${style} | ${b.text}`,
      source: render(b.text, style),
    })),
  );
  const { source, cases } = build(rows);
  const hits = lint(source);

  it("the probe is not vacuous: it produced one case per (form × style)", () => {
    expect(cases.length).toBe(BANNED.length * STYLES.length);
    expect(hits.size).toBeGreaterThan(0);
  });

  rows.forEach((row, i) => {
    it(`rejects ${row.label}`, () => {
      const span = row.source.split("\n").length;
      expect(hitIn(hits, cases[i]!, span)).toBe(true);
    });
  });
});

describe("horden/no-history-comments — sanctioned citation forms pass in every comment style", () => {
  const rows = ALLOWED.flatMap((text) =>
    STYLES.map((style) => ({ label: `${style} | ${text}`, source: render(text, style) })),
  );
  const { source, cases } = build(rows);
  const hits = lint(source);

  rows.forEach((row, i) => {
    it(`accepts ${row.label}`, () => {
      const span = row.source.split("\n").length;
      expect(hitIn(hits, cases[i]!, span)).toBe(false);
    });
  });

  it("banned text in code (not a comment) is not flagged", () => {
    expect(lint(`${CODE_ONLY.join("\n")}\n`).size).toBe(0);
  });
});

describe("horden/no-history-comments — reported location (per-line and joined-fallback paths)", () => {
  /** Lint one source and return every rule hit as `[line, column]`. */
  function hitsOf(source: string): [number, number][] {
    const res = spawnSync(
      "node_modules/.bin/eslint",
      ["--stdin", "--stdin-filename", "src/sim/probe.ts", "-f", "json"],
      { cwd: REPO, input: source, encoding: "utf8" },
    );
    if (res.error) throw res.error;
    const parsed = JSON.parse(res.stdout) as {
      messages: { ruleId: string | null; line: number; column: number }[];
    }[];
    return (parsed[0]?.messages ?? [])
      .filter((m) => m.ruleId === RULE)
      .map((m) => [m.line, m.column]);
  }

  it("a single-line hit inside a block comment is reported on that line, at the match", () => {
    const source = "/*\n * clean prose\n * closes the review finding\n */\nexport const a = 1;\n";
    expect(hitsOf(source)).toEqual([[3, 15]]);
  });

  it("a hit on a comment's first line is reported at its source column", () => {
    expect(hitsOf("  // see T34 here\nexport const a = 1;\n")).toEqual([[1, 10]]);
    expect(hitsOf("export const a = 1; /* the T34 id */\n")).toEqual([[1, 28]]);
  });

  it("every offending line of one block comment is reported separately", () => {
    const source = "/*\n * T34 here\n * fine\n * and Fix 3 there\n */\nexport const a = 1;\n";
    expect(hitsOf(source).map(([line]) => line)).toEqual([2, 4]);
  });

  it("a phrase wrapped across two lines is reported once, at the comment's first line", () => {
    const source = "\n/**\n * the owner\n * decision was\n */\nexport const a = 1;\n";
    expect(plugin.findHistory(" * the owner")).toBeNull();
    expect(plugin.findHistory(" * decision was")).toBeNull();
    expect(hitsOf(source)).toEqual([[2, 1]]);
  });
});

describe("horden/no-history-comments — findHistory families", () => {
  it.each(BANNED.map((b) => [b.family, b.text] as const))("classifies %s: %s", (family, text) => {
    expect(plugin.findHistory(text)?.id).toBe(family);
  });

  it.each(ALLOWED)("returns null for: %s", (text) => {
    expect(plugin.findHistory(text)).toBeNull();
  });
});

describe("horden/no-history-comments — the plugin under test is the in-tree one", () => {
  it("node_modules/eslint-plugin-horden resolves to tools/eslint-plugin-horden", () => {
    expect(realpathSync(resolve(REPO, "node_modules/eslint-plugin-horden"))).toBe(
      realpathSync(PLUGIN_DIR),
    );
  });
});
