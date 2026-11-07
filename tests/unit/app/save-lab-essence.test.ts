/**
 * `tests/unit/app/save-lab-essence` — the save-lab runs bank exactly the `R-9.3`
 * Essence their kills earn.
 *
 * The expected value is derived independently of the payload under test
 * (`tests/harness/lab-kill-essence`): the same fixture is re-driven and every
 * dying enemy's record `essenceValue` is summed. The browser spec
 * (`tests/browser/m8-save-reload.spec.ts`) settles these same payloads and reads
 * its expected balances from the same derivation.
 */

import { describe, expect, it } from "vitest";

import { SAVE_LAB_RUN_KEYS, driveSaveLabRun } from "@/app/dev/save-lab-run";

import { labKillEssence } from "../../harness/lab-kill-essence";

describe("R-9.3 the save-lab runs bank their kills' Essence", () => {
  for (const key of SAVE_LAB_RUN_KEYS) {
    it(`R-9.3: run "${key}" banks the sum of its dying enemies' record essenceValue`, () => {
      const due = labKillEssence(key);
      expect(due.allDropsCertain, "an uncertain essenceDropChance has no derivable value").toBe(
        true,
      );
      const { result } = driveSaveLabRun(key);
      // The lab runs are Survival: the scoreboard Essence (`R-15.6`) is paid at the
      // run's end on top of the kills' Essence, abandoned runs included (`R-15.10`).
      expect(result.essenceEarned).toBe(due.essence + Math.floor(result.score / 100));
    });
  }

  it("R-9.3: the check is not vacuous: a lab run kills and banks a non-zero amount", () => {
    let kills = 0;
    let essence = 0;
    for (const key of SAVE_LAB_RUN_KEYS) {
      const due = labKillEssence(key);
      kills += due.kills;
      essence += due.essence;
    }
    expect(kills).toBeGreaterThan(0);
    expect(essence).toBeGreaterThan(0);
  });
});
