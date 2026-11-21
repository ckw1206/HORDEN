// R-16.6 (platform-safe set, D-528, D-581): V8's sin, cos, atan2, log, pow and tan return
// different bits on arm64 and x64, so no file under `src/sim` or `src/core` reaches any of them
// (nor another non-exact `Math` member). Sin, cos and atan2 come from `core/math`'s `sinCosOf`
// and `atan2Of`, which use basic operations only.
//
// Two guards hold the same line. `horden/math-allow-list` (`.eslintrc.cjs`) fails, at authoring
// time, any use of the global `Math` other than a non-computed `Math.<allowed member>`. This test
// holds it over the source text with the same allow-list, read from the rule's options so it is
// defined once: every `Math` token must be followed by `.<allowed member>` and must not be a
// property of another object. Both are probed below in both directions: the alias, destructure,
// computed and through-another-object spellings must fail, the plain allowed members must pass.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO = resolve(import.meta.dirname, "../..");
const RULE = "horden/math-allow-list";

interface Override {
  readonly files: readonly string[];
  readonly rules?: Record<string, unknown>;
}
const eslintrc = createRequire(import.meta.url)(resolve(REPO, ".eslintrc.cjs")) as {
  overrides: readonly Override[];
};
const ruleOverride = eslintrc.overrides.find((o) => o.rules?.[RULE] !== undefined);
const ALLOWED: ReadonlySet<string> = new Set(
  (ruleOverride?.rules?.[RULE] as [string, { allowed: string[] }] | undefined)?.[1].allowed ?? [],
);

/** Source with comments and string literals blanked, so prose naming a function does not count. */
function blank(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/"[^"\n]*"|`[^`]*`|'[^'\n]*'/g, '""');
}

const MATH_TOKEN = /(\.\s*)?\bMath\b(\s*\.\s*([A-Za-z_$][\w$]*))?/g;

/**
 * Every use of `Math` that is not a plain `Math.<allowed member>` in `source`, and every `**`
 * when `withPow` (R-16.6 bans `**` in sim; `src/core` builds exact powers of two with it).
 */
function violations(source: string, withPow = true): string[] {
  const text = blank(source);
  const found = new Set<string>();
  for (const m of text.matchAll(MATH_TOKEN)) {
    if (m[1] !== undefined) found.add("<.Math>");
    else if (m[3] === undefined) found.add("<Math as a value>");
    else if (!ALLOWED.has(m[3])) found.add(m[3]);
  }
  if (withPow && text.includes("**")) found.add("**");
  return [...found].sort();
}

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...tsFiles(p));
    else if (p.endsWith(".ts")) out.push(p.split("\\").join("/"));
  }
  return out.sort();
}

function hitsUnder(dir: string, withPow = true): string[] {
  return tsFiles(dir)
    .map((f) => `${f}: ${violations(readFileSync(f, "utf8"), withPow).join(", ")}`)
    .filter((l) => !l.endsWith(": "));
}

/** Spellings that must fail: each reaches a member off the list, or bypasses the list. */
const BAD: readonly string[] = [
  "export const v = Math.sin(1);",
  "export const v = Math.hypot(3, 4);",
  "const m = Math; export const v = m.sin(1);",
  "const { sin } = Math; export const v = sin(1);",
  'export const v = Math["sin"](1);',
  'export const v = Math["sqrt"](1);',
  "export const v = globalThis.Math.sin(1);",
  'export const v = Reflect.get(Math, "sin");',
  "export const v = Math?.sqrt(1);",
];
/** Spellings that must pass. */
const GOOD: readonly string[] = [
  "export const v = Math.sqrt(2);",
  "export const v = Math.floor(1.5) + Math.max(1, 2);",
  "export const v = Math.imul(3, 5) + Math.fround(0.1) + Math.clz32(1);",
  "export const v = Math.PI;",
];

/** Lint `lines` (one probe per line) as `filename`; return the lines the rule reports. */
function lintLines(lines: readonly string[], filename: string): ReadonlySet<number> {
  const res = spawnSync(
    "node_modules/.bin/eslint",
    ["--stdin", "--stdin-filename", filename, "-f", "json"],
    {
      cwd: REPO,
      input: `${lines.map((l, i) => `{ ${l.replace(/export const v/, `const v${i}`)} }`).join("\n")}\n`,
      encoding: "utf8",
    },
  );
  if (res.error) throw res.error;
  const parsed = JSON.parse(res.stdout) as {
    messages: { ruleId: string | null; line: number; message: string }[];
  }[];
  const hits = new Set<number>();
  for (const m of parsed[0]?.messages ?? []) {
    if (m.ruleId === RULE) hits.add(m.line);
    else if (m.ruleId === null) throw new Error(`probe failed to parse: ${m.message}`);
  }
  return hits;
}

describe("platform-safe math in the deterministic code (R-16.6, D-528, D-581)", () => {
  it("the allow-list is read from the lint rule's options", () => {
    expect(ALLOWED.has("sqrt")).toBe(true);
    expect(ALLOWED.has("sin")).toBe(false);
  });

  it("src/sim/physics uses no Math member off the list", () => {
    expect(tsFiles("src/sim/physics").length).toBeGreaterThan(0);
    expect(hitsUnder("src/sim/physics")).toEqual([]);
  });

  it("no file under src/sim uses Math other than as Math.<allowed member>", () => {
    expect(tsFiles("src/sim").length).toBeGreaterThan(100);
    expect(hitsUnder("src/sim")).toEqual([]);
  });

  it("no file under src/core uses Math other than as Math.<allowed member>", () => {
    expect(tsFiles("src/core").length).toBeGreaterThan(10);
    expect(hitsUnder("src/core", false)).toEqual([]);
  });

  it("the text detector rejects every bypass spelling and passes the allowed members", () => {
    for (const bad of BAD) expect(violations(bad), bad).not.toEqual([]);
    for (const good of GOOD) expect(violations(good), good).toEqual([]);
    expect(violations("// Math.sin in prose\nconst s = 'Math.sin';")).toEqual([]);
    expect(
      violations(readFileSync("src/render/scene/camera-rig.ts", "utf8")).length,
    ).toBeGreaterThan(0);
  });

  it.each(["src/sim/probe.ts", "src/core/probe.ts"])(
    "the lint rule rejects every bypass spelling and passes the allowed members in %s",
    (filename) => {
      const hits = lintLines([...BAD, ...GOOD], filename);
      const rejected = BAD.map((b, i) => [b, hits.has(i + 1)] as const);
      const passed = GOOD.map((g, i) => [g, !hits.has(BAD.length + i + 1)] as const);
      expect(rejected.filter(([, r]) => !r)).toEqual([]);
      expect(passed.filter(([, p]) => !p)).toEqual([]);
    },
  );

  it("the lint rule leaves a local binding named Math alone (scope analysis, not text)", () => {
    const hits = lintLines(
      ["const v = ((Math: { sin(x: number): number }) => Math.sin(1))({ sin: (x) => x });"],
      "src/sim/probe.ts",
    );
    expect(hits.size).toBe(0);
  });
});
