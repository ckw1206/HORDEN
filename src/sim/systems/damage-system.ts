/**
 * `sim/systems/damage-system` — the registered `DamageSystem` (`02` §5.3 row 10;
 * `10-modules.md` §3.2's `sim/systems/damage-system` row; task 21).
 *
 * One `SystemDef` that drains the world's damage queue through `R-6.1`'s
 * pipeline steps `0`–`9` with `R-6.13`'s sub-stages, in the rulebook's fixed
 * order. Systems are data-registered, not hardcoded in a loop (charter §2.4):
 * this file is the system; `sim/systems/registry.ts` holds the one-line
 * `REGISTRY_DEFS` entry (`02` §5.6).
 *
 * **Order.** `02` §5.3 numbers `DamageSystem` 10, after `CollisionSystem` (9)
 * and before `StatusEffectSystem` (11); with `ORDER_GAP = 100` the key is
 * `1000`.
 *
 * **Phase.** `02` §5.4 gives `DamageSystem` `RUN_ACTIVE` only.
 *
 * **Determinism** (`AGENTS.md` §4). The system allocates nothing on the hot
 * path: `drain` walks the queue's existing array, and the pipeline mutates each
 * instance in place. The crit roll is the only RNG draw and comes from
 * `STREAM_COMBAT` (`R-6.3`). Queue drain order is arrival order, never key
 * order.
 */

import type { InputFrame } from "@/core/input";
import type { Sim } from "../bootstrap";
import { runPipeline } from "../combat/damage-pipeline";
import { phaseMask, type SystemDef } from "./registry";

/**
 * The `DamageSystem` descriptor (`02` §5.1/§5.3). Its `run` drains
 * `world.queues.damage` through the pipeline, publishing `DamageDealt` for each
 * resolved instance (`R-6.12`).
 */
export const DamageSystem: SystemDef = {
  id: "DamageSystem",
  order: 1000,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim, _input: InputFrame): void {
    const { world } = sim;
    world.queues.damage.drain((instance) => {
      runPipeline(instance, world.rng.STREAM_COMBAT, sim.events);
    });
  },
};