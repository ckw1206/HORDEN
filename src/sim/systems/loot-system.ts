/**
 * `sim/systems/loot-system` — the registered `LootSystem`: magnet pull and collection of
 * loot pickups (`R-9.2`, `R-9.4`, `R-23.12`, `R-23.14`). It runs beside `ExperienceSystem`
 * and uses the same pickup radius; a collected pickup enters the run loot ledger and emits
 * `LootCollected`. Order 1130: after `ExperienceSystem` (1125), before `LevelUpSystem` (1150).
 *
 * No pickups, no work: the early return skips the stat-block assembly on ticks with nothing
 * on the ground (`AGENTS.md` §4).
 */

import { TICKS_PER_SECOND } from "@/core/time";
import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef } from "./system-def";
import { ensureProgression } from "../progression/world-progression";
import { derivedStatBlock } from "../progression/derived-stats";
import { stepOrbMagnetAndPickup } from "../progression/xp-orb";
import { nearestPlayer, readPlayerPosition } from "../player";
import type { RunProgression } from "../progression";
import { collectLootWhere, type LootPickup } from "../loot";

const DT_SECONDS = 1 / TICKS_PER_SECOND;

/**
 * The player position and pickup radius of the current tick, read by {@link pullAndTest}. One
 * object per module: written before each use and never read across ticks.
 */
const tickInput = { playerX: 0, playerZ: 0, pickupRadiusPct: 0 };
/** D-680: the run whose co-op players may collect; set per tick, cleared after. */
let tickRun: RunProgression | null = null;
const nearPos = { x: 0, y: 0, z: 0 };

/** `R-9.4`, `R-9.2` — pull `pickup` toward the player, then test it against the pickup radius. */
function pullAndTest(pickup: LootPickup): boolean {
  let px = tickInput.playerX;
  let pz = tickInput.playerZ;
  // D-680: the nearest player collects (ties to the lowest index).
  if (tickRun !== null && tickRun.coPlayers.length > 0) {
    readPlayerPosition(tickRun, nearestPlayer(tickRun, pickup.x, pickup.z), nearPos);
    px = nearPos.x;
    pz = nearPos.z;
  }
  return stepOrbMagnetAndPickup(pickup, px, pz, tickInput.pickupRadiusPct, DT_SECONDS);
}

export const LootSystem: SystemDef = {
  id: "LootSystem",
  order: 1130,
  phaseMask: phaseMask("RUN_ACTIVE"),
  needsRender: false,
  run(sim: Sim): void {
    const loot = sim.world.loot;
    if (loot.pickups.length === 0) return;
    const run = ensureProgression(sim.world);
    tickInput.playerX = run.playerX;
    tickInput.playerZ = run.playerZ;
    tickInput.pickupRadiusPct = derivedStatBlock(run).pickupRadiusPct;
    // R-23.30: a Lodestone collected this tick marks the orbs on the ground before any new spawn.
    tickRun = run;
    collectLootWhere(loot, run.orbs, sim.world.tick, sim.events, pullAndTest);
    tickRun = null;
  },
};
