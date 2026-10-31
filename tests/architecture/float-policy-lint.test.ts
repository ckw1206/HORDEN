// The `R-16.6` float-policy allow-list control (`01-core-rules.md` R-16.6,
// `AGENTS.md` §3; `14` §10).
//
// A review round proved the old guard was a **deny-list**: it banned seven
// literal `Math.<name>` spellings, so `**`, `Math.log2`, `Math.tanh`,
// `Math.cbrt`, `Math.expm1`, `Math.atanh` and every *future* member passed it
// (measured 2026-10-31). R-16.6 is an allow-list — exactly
// `sin`/`cos`/`atan2`/`sqrt` plus the exact IEEE-754 basic operations, and
// nothing else — so this test drives the **real linter** against a table of
// expressions and asserts the verdicts. Every currently-unbanned member the
// review named is in the "must fail" column, and the four permitted calls are in
// the "must pass" column, so the check cannot pass by rejecting nothing.
//
// The probe is fed to `eslint` on stdin with `--stdin-filename src/sim/<probe>.ts`,
// so the config's `src/sim/**` override applies without writing a file into the
// tree.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../..");

/** One row: the sim expression, and whether R-16.6 must reject it. */
interface Row {
  readonly expr: string;
  readonly mustFail: boolean;
}

/** Lint one sim expression string and return whether ESLint flagged it. */
function lintFlagsSim(expr: string): boolean {
  const source = `export const probe = ${expr};\n`;
  let out: string;
  try {
    out = execFileSync(
      "pnpm",
      [
        "exec",
        "eslint",
        "--no-ignore",
        "--stdin",
        "--stdin-filename",
        "src/sim/__float_policy_probe.ts",
        "--format",
        "json",
      ],
      { cwd: REPO, input: source, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
  } catch (err) {
    // ESLint exits non-zero when it reports an error; the JSON is still on stdout.
    out = (err as { stdout?: string }).stdout ?? "";
  }
  const parsed = JSON.parse(out) as Array<{ messages: Array<{ ruleId: string | null }> }>;
  return parsed.some((f) => f.messages.some((m) => m.ruleId === "no-restricted-syntax"));
}

/**
 * The table the acceptance criteria name: the four permitted calls, `**`, and
 * at least five members the old deny-list left unbanned.
 */
const TABLE: readonly Row[] = [
  // R-16.6 permitted transcendentals — must pass.
  { expr: "Math.sin(1)", mustFail: false },
  { expr: "Math.cos(1)", mustFail: false },
  { expr: "Math.atan2(1, 2)", mustFail: false },
  { expr: "Math.sqrt(2)", mustFail: false },
  // Exact basic ops/constants sim already uses — must pass (R-16.6 permits them).
  { expr: "Math.abs(-1)", mustFail: false },
  { expr: "Math.floor(1.5)", mustFail: false },
  { expr: "Math.min(1, 2)", mustFail: false },
  { expr: "Math.max(1, 2)", mustFail: false },
  { expr: "Math.round(1.5)", mustFail: false },
  { expr: "Math.PI", mustFail: false },
  // `**` — R-16.6 names it explicitly.
  { expr: "2 ** 3", mustFail: true },
  // Members the old deny-list left unbanned — all must now fail.
  { expr: "Math.log2(2)", mustFail: true },
  { expr: "Math.tanh(1)", mustFail: true },
  { expr: "Math.cbrt(8)", mustFail: true },
  { expr: "Math.expm1(1)", mustFail: true },
  { expr: "Math.atanh(0.5)", mustFail: true },
  { expr: "Math.log10(100)", mustFail: true },
  { expr: "Math.sinh(1)", mustFail: true },
  // Members the old deny-list already banned — still must fail.
  { expr: "Math.hypot(3, 4)", mustFail: true },
  { expr: "Math.pow(2, 3)", mustFail: true },
  { expr: "Math.log(2)", mustFail: true },
  { expr: "Math.tan(1)", mustFail: true },
  { expr: "Math.asin(1)", mustFail: true },
  { expr: "Math.acos(1)", mustFail: true },
  { expr: "Math.exp(1)", mustFail: true },
];

describe("R-16.6 float policy — enforced as an allow-list by lint", () => {
  for (const row of TABLE) {
    it(`${row.mustFail ? "rejects" : "permits"} \`${row.expr}\` in src/sim`, () => {
      expect(lintFlagsSim(row.expr)).toBe(row.mustFail);
    });
  }
});
