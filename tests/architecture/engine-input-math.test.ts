// R-16.6 (platform-safe set, D-528, D-581): V8's sin, cos, atan2, log, pow and tan return
// different bits on arm64 and x64, so no file under `src/sim` or `src/core` reaches any of them
// (nor another non-exact `Math` member). Sin, cos and atan2 come from `core/math`'s `sinCosOf`
// and `atan2Of`, which use basic operations only.
//
// Two guards hold the same line. `horden/math-allow-list` (`.eslintrc.cjs`) fails, at authoring
// time, any use of the global `Math` other than a non-computed `Math.<allowed member>`; any use of
// the global `globalThis`, `window` or `self` other than a non-computed `<global>.<name>` that
// names none of `Math`, `globalThis`, `window`, `self`; any reference to the global `Function`;
// and any `.constructor` access. `no-eval`, `no-new-func` and `no-implied-eval` reject code built
// from strings in the same files. This test holds the same line over the source text with the
// same allow-list, read from the rule's options so it is defined once: every `Math` token must be
// followed by `.<allowed member>` and must not be a property of another object; every
// `globalThis` or `window` token, and every `self` token in a file that declares no `self`, must
// be followed by `.<name>`; and no `eval`, `Function`, `setTimeout`, `setInterval` or
// `.constructor` token may appear. Both
// guards are probed below in both directions: the alias, destructure, computed (with a literal,
// template or variable key), through-another-object and built-from-a-string spellings must fail,
// the plain allowed members and a local `self` must pass.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO = resolve(import.meta.dirname, "../..");
const RULE = "horden/math-allow-list";
/** The rules that hold R-16.6 in the deterministic code; a probe counts as rejected by any. */
const R166_RULES: ReadonlySet<string> = new Set([
  RULE,
  "no-eval",
  "no-new-func",
  "no-implied-eval",
]);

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
const GLOBAL_TOKEN = /(\.\s*)?\b(globalThis|window|self)\b(\s*\.\s*([A-Za-z_$][\w$]*))?/g;
const GLOBAL_NAMES: ReadonlySet<string> = new Set(["Math", "globalThis", "window", "self"]);
const DECLARES_SELF = /\b(?:const|let|var|function|class)\s+self\b/;
const DYNAMIC_TOKEN = /(\.\s*)?\b(eval|Function|constructor|setTimeout|setInterval)\b/g;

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
  const localSelf = DECLARES_SELF.test(text);
  for (const m of text.matchAll(GLOBAL_TOKEN)) {
    if (m[1] !== undefined || (m[2] === "self" && localSelf)) continue;
    if (m[4] === undefined || GLOBAL_NAMES.has(m[4])) found.add(`<${m[2]} not as ${m[2]}.<name>>`);
  }
  for (const m of text.matchAll(DYNAMIC_TOKEN)) {
    if (m[2] === "constructor" ? m[1] !== undefined : m[1] === undefined) found.add(`<${m[2]}>`);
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
  "export const v = globalThis[`Math`].sin(1);",
  'const k = "Ma" + "th"; export const v = (globalThis as any)[k].sin(1);',
  "export const v = window[`Math`].sin(1);",
  'const k = "Math"; export const v = (self as any)[k].sin(1);',
  "const { Math: M } = globalThis; export const v = M.sin(1);",
  "const g = globalThis; export const v = g;",
  'export const v = eval("Math.sin(1)");',
  'export const v = new Function("return Math.sin(1)")();',
  'export const v = (() => 0).constructor("return Math.sin(1)")();',
  'export const v = setTimeout("Math.sin(1)", 0);',
];
/** Spellings that must pass. */
const GOOD: readonly string[] = [
  "export const v = Math.sqrt(2);",
  "export const v = Math.floor(1.5) + Math.max(1, 2);",
  "export const v = Math.imul(3, 5) + Math.fround(0.1) + Math.clz32(1);",
  "export const v = Math.PI;",
  'const self = { x: 1 }; export const v = self["x"];',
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
    if (m.ruleId !== null && R166_RULES.has(m.ruleId)) hits.add(m.line);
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
