/**
 * `tests/harness/lab-kill-essence` — the `R-9.3` Essence a save-lab run must
 * bank, derived independently of the payload under test.
 *
 * `R-9.3`: every enemy death banks its record's `essenceValue` with probability
 * `essenceDropChance`. This re-drives the lab fixture one tick at a time exactly
 * as `driveSaveLabRun` drives it (the same ticks, the manual exit, the ticks the
 * termination system needs), and on every tick reads each entity that has
 * entered its `R-7.6` `DYING` window: its `Enemy` row's `archetypeId` names the
 * `ENEMY_DEFS` record whose `essenceValue` it banks. Rows are keyed by slot
 * index (`idx(handle)`), the key the spawn drain writes them with.
 *
 * Only a certain drop chance (1.0) has a value known without the run's random
 * stream, so the result reports whether every dying record had one; a caller
 * asserts it rather than assuming it.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { stepSimulation, type Sim } from "@/sim";
import {
  baseArchetypeCode,
  eliteDefForArchetypeCode,
  isDying,
  type HealthStore,
} from "@/sim/combat";
import { tierEssenceValue } from "@/content/enemies";
import type { EnemyStore } from "@/sim/combat/enemy-store";
import { endRunManually } from "@/sim/session";
import { enemyDefForArchetypeCode } from "@/sim/spawn";
import { answerOpenLevelUp } from "./level-up-responder";
import { LAB_NEUTRAL_INPUT } from "@/app/dev/feel-harness";
import { buildFixtureSim } from "@/app/dev/fixture-loader";
import { SAVE_LAB_FIXTURES, SAVE_LAB_TICKS, type SaveLabRunKey } from "@/app/dev/save-lab-run";

/** Ticks the manual exit may take, level-up answers included, before the harness gives up. */
const END_WAIT_LIMIT_TICKS = 600;

/** What {@link labKillEssence} measured. */
export interface LabKillEssence {
  /** `R-9.3` Essence due: the sum of every dying enemy's record `essenceValue`. */
  readonly essence: number;
  /** Enemy deaths observed. */
  readonly kills: number;
  /** Whether every dying enemy's record has `essenceDropChance` 1.0. */
  readonly allDropsCertain: boolean;
}

/** Re-drive save-lab run `key` and sum the `R-9.3` Essence its kills bank. */
export function labKillEssence(key: SaveLabRunKey): LabKillEssence {
  const { sim } = buildFixtureSim(SAVE_LAB_FIXTURES[key]);
  const seen = new Set<EntityHandle>();
  let essence = 0;
  let kills = 0;
  let allDropsCertain = true;

  const tally = (s: Sim): void => {
    const enemies = s.world.stores.byName.get("Enemy") as EnemyStore;
    (s.world.stores.byName.get("Health") as HealthStore).forEachAscending((handle, record) => {
      if (!isDying(record, s.world.tick) || seen.has(handle)) return;
      seen.add(handle);
      const code = enemies.archetypeCodeAt(idx(handle));
      // An elite's column is a composite code: drops come from its base archetype, the
      // tier (hence the Essence) from the elite's own record (R-9.1, R-11.20).
      const def =
        code === undefined ? undefined : enemyDefForArchetypeCode(baseArchetypeCode(code));
      if (def === undefined || code === undefined) return;
      const elite = eliteDefForArchetypeCode(code);
      if (def.drops.essenceDropChance !== 1) allDropsCertain = false;
      essence += elite === undefined ? def.essenceValue : tierEssenceValue(elite.tier);
      kills += 1;
    });
  };

  for (let t = 0; t < SAVE_LAB_TICKS; t += 1) {
    stepSimulation(sim, 1, LAB_NEUTRAL_INPUT);
    tally(sim);
  }
  endRunManually(sim.terminationScratch);
  // A run that levels up waits in `LEVEL_UP` (`R-9.8`) and the termination system
  // does not run there, so the exit would never resolve. Each pass answers an open
  // level-up with `R-9.10`'s skip; the loop is bounded so a run that cannot end
  // fails instead of hanging.
  let waited = 0;
  while (sim.terminationScratch.result === null) {
    if (waited >= END_WAIT_LIMIT_TICKS) {
      throw new Error(
        `labKillEssence: the run "${key}" produced no RunResult within ${END_WAIT_LIMIT_TICKS} ticks ` +
          `(phase "${sim.world.run.phase}").`,
      );
    }
    answerOpenLevelUp(sim);
    stepSimulation(sim, 1, LAB_NEUTRAL_INPUT);
    tally(sim);
    waited += 1;
  }
  return { essence, kills, allDropsCertain };
}
