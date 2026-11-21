// The `R-16.6` float-policy allow-list control (`01-core-rules.md` R-16.6,
// `AGENTS.md` §3; `14` §10).
//
// The earlier guard was a **deny-list**: it banned seven
// literal `Math.<name>` spellings, so `**`, `Math.log2`, `Math.tanh`,
// `Math.cbrt`, `Math.expm1`, `Math.atanh` and every *future* member passed it.
// R-16.6 is an allow-list — `sqrt` plus the exact IEEE-754 basic operations,
// and nothing else (`sin`/`cos`/`atan2` only through `core/math`'s
// platform-safe `sinCosOf`/`atan2Of`, D-581) — so this test drives the **real linter** against a table of
// expressions and asserts the verdicts. Every currently-unbanned member the
// review named is in the "must fail" column, and the permitted exact calls are in
// the "must pass" column, so the check cannot pass by rejecting nothing.
//
// The probe is fed to `eslint` on stdin with `--stdin-filename src/sim/<probe>.ts`,
// so the config's `src/sim/**` override applies without writing a file into the
// tree. All rows go in ONE lint invocation (line-numbered), so the test costs one
// subprocess rather than one per row.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../..");

/** One row: the sim expression, and whether R-16.6 must reject it. */
interface Row {
  readonly expr: string;
  readonly mustFail: boolean;
}

/**
 * The table the acceptance criteria name: the permitted exact calls, the three platform-divergent ones, `**`, and
 * at least five members a deny-list of the usual spellings would leave unbanned.
 */
const TABLE: readonly Row[] = [
  // Exact on every platform — must pass.
  { expr: "Math.sqrt(2)", mustFail: false },
  // Platform-divergent on arm64 and x64 (D-581): sim uses `sinCosOf`/`atan2Of` — must fail.
  { expr: "Math.sin(1)", mustFail: true },
  { expr: "Math.cos(1)", mustFail: true },
  { expr: "Math.atan2(1, 2)", mustFail: true },
  // Exact basic ops/constants sim already uses — must pass (R-16.6 permits them).
  { expr: "Math.abs(-1)", mustFail: false },
  { expr: "Math.floor(1.5)", mustFail: false },
  { expr: "Math.min(1, 2)", mustFail: false },
  { expr: "Math.max(1, 2)", mustFail: false },
  { expr: "Math.round(1.5)", mustFail: false },
  { expr: "Math.PI", mustFail: false },
  // `**` — R-16.6 names it explicitly.
  { expr: "2 ** 3", mustFail: true },
  // Members a deny-list of the usual spellings would leave unbanned — all must fail.
  { expr: "Math.log2(2)", mustFail: true },
  { expr: "Math.tanh(1)", mustFail: true },
  { expr: "Math.cbrt(8)", mustFail: true },
  { expr: "Math.expm1(1)", mustFail: true },
  { expr: "Math.atanh(0.5)", mustFail: true },
  { expr: "Math.log10(100)", mustFail: true },
  { expr: "Math.sinh(1)", mustFail: true },
  // Members a deny-list would also ban — must fail.
  { expr: "Math.hypot(3, 4)", mustFail: true },
  { expr: "Math.pow(2, 3)", mustFail: true },
  { expr: "Math.log(2)", mustFail: true },
  { expr: "Math.tan(1)", mustFail: true },
  { expr: "Math.asin(1)", mustFail: true },
  { expr: "Math.acos(1)", mustFail: true },
  { expr: "Math.exp(1)", mustFail: true },
];

/** Lint every row in one `src/sim`-scoped pass; return the 1-based flagged lines. */
function lintRowLines(): Set<number> {
  // Row `i` (0-based) is on source line `i + 1`.
  const source = TABLE.map((row, i) => `export const probe${i} = ${row.expr};`).join("\n") + "\n";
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
  const parsed = JSON.parse(out) as Array<{
    messages: Array<{ ruleId: string | null; line: number }>;
  }>;
  const lines = new Set<number>();
  for (const f of parsed) {
    for (const m of f.messages) {
      // `**` is a `no-restricted-syntax` selector; every `Math` use is `horden/math-allow-list`.
      if (m.ruleId === "no-restricted-syntax" || m.ruleId === "horden/math-allow-list") {
        lines.add(m.line);
      }
    }
  }
  return lines;
}

describe("R-16.6 float policy — enforced as an allow-list by lint", () => {
  it("the table of Math expressions gets the expected verdict from the real linter", () => {
    const flagged = lintRowLines();
    const mismatches: string[] = [];
    TABLE.forEach((row, i) => {
      const flaggedThis = flagged.has(i + 1);
      if (flaggedThis !== row.mustFail) {
        mismatches.push(
          `${row.expr}: expected ${row.mustFail ? "fail" : "pass"} but lint ${flaggedThis ? "flagged" : "passed"}`,
        );
      }
    });
    expect(mismatches, "R-16.6 allow-list verdict mismatches").toEqual([]);
  });
});
