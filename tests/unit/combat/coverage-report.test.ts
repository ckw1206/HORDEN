/**
 * Prints M2's rule coverage using the checker's own semantics
 * (`tests/unit/combat/rule-coverage.ts`: test names pulled from the
 * `it("…")` / `test("…")` first argument) and reports the uncovered list. It is
 * the reproducible form of the gate the brief requires, so no future session has
 * to re-derive the number by hand.
 *
 * It is also a gate: the uncovered set must be **exactly** the M3 ability /
 * loadout IDs whose rule tests M3 has not yet landed. Task 41c landed the
 * foundation (`R-5.1`, `R-5.2`, `R-5.3`, `R-5.15`, `R-5.17` are named by a
 * test), M3 T42 landed the firing path (`R-5.4`, `R-5.5`, `R-5.12`), and **M3
 * T46 landed the summon path (`R-5.16`)** plus the evolution/ultimate rules
 * (`R-10.12`, `R-10.8`), so the M3 ability/loadout uncovered set is now EMPTY.
 * M3's write scope includes `src/sim/abilities/**` and this update is the
 * deliberate one the doc below describes ("if an M3 rule gains a test, it fails
 * too, and the expectation is updated deliberately").
 *
 * If a new M2 rule loses its test, this fails; if an M3 rule gains a test, it
 * fails too, and the expectation is updated deliberately.
 *
 * Run: `pnpm exec vitest run tests/unit/combat/coverage-report.test.ts --reporter=verbose`
 */
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { reportFromDisk } from "./rule-coverage";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

/** The M3 ability/loadout rules with no test yet (not M2's). Empty since T46. */
const M3_UNCOVERED: string[] = [];

describe("M2 rule coverage report (15 §5)", () => {
  it("R-5.13/R-5.14: prints the measured coverage and leaves exactly the unlanded M3 ID uncovered", () => {
    const report = reportFromDisk(repoRoot);
    const covered = report.covered.length;
    const total = report.ids.length;
    // The number, using the checker's own semantics (test names, not comments).
    // eslint-disable-next-line no-console
    console.log(
      `rule-coverage (checker semantics): ${covered}/${total} covered; ` +
        `uncovered: ${report.uncovered.join(", ")}`,
    );
    expect(report.uncovered).toEqual(M3_UNCOVERED);
    expect(covered).toBe(total - M3_UNCOVERED.length);
    // M6-CAPABILITY appends `R-7.11` (the player's base health), raising the
    // enumerable universe from 51 to 52. `M3_UNCOVERED` stays empty, so this also
    // asserts that R-7.11 has a naming test — the new rule is covered, not merely
    // counted.
    expect(total).toBe(52);
  });
});
