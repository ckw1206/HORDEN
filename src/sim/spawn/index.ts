/**
 * `sim/spawn` — the spawn director module barrel (`10` §4.1: a module's
 * entrypoint is the `index.ts` at its directory root). Re-exports by name only,
 * never `export *` (`10` §4.1), and carries no logic.
 *
 * **What lives here.** The director and its arithmetic: `D` and `R-11.6` scaling
 * (`./difficulty`), the accumulator and spend loop (`./spawn-director`), the wave
 * clock and throttle (`./wave-controller`), placement (`./placement`), the
 * `R-11.16` weighted draw (`./archetype-table`), the `R-11.14` guards
 * (`./caps`), and elite promotion (`./elite-promotion`).
 *
 * **What does not.** The weight *table* is `content/balance/spawn-weights.ts`'s
 * (`10` §8's R12 row) and is consumed here, never declared here. No system
 * registration lives in this module either: `sim/systems/registry.ts` is
 * serialized and owned elsewhere, and the director is step-testable without a
 * registry (`06` §7.8).
 */

export { difficulty, regionMult, levelMult, settingMult, scaleStatsByD } from "./difficulty";
export type { DifficultyInputs, ScaledStatRow } from "./difficulty";

export {
  createSpawnDirectorState,
  createSpawnDirectorScratch,
  stepSpawnDirector,
  weightColumnFor,
  SPAWN_MAX_SPAWNS_PER_TICK,
} from "./spawn-director";
export type {
  SpawnDirectorState,
  SpawnDirectorWorld,
  SpawnDirectorScratch,
  SpawnRequestBuffer,
} from "./spawn-director";

// M6 B2: the **drain step** the request buffer was missing, its `Enemy` store row
// shape, and the `R-11.14` counter derived from that store. Separated from
// `spawn-director` so M4's frozen director body is never edited to add a consumer
// (the precedent M5 set with `survival-cadence`).
export {
  createSpawnDrainScratch,
  drainSpawnRequests,
  enemiesAlive,
  livePooledEnemies,
} from "./spawn-drain";
export type { SpawnDrainScratch } from "./spawn-drain";

// M6 B2: **which boss a live run must start, and when** (`R-1.8`, `R-13.6`). The
// decision is pure and keyed; the system that acts on it is
// `sim/systems/boss-start-system`.
export {
  atGateEncounter,
  bossToStart,
  gateBossForKind,
  bossDifficultyFrom,
} from "./boss-invocation";

// M7.5 Job 1: **the missing caller that materialises a started boss as an
// entity** (`R-12.1`, `R-16.7`). The wave-enemy path (`./spawn-drain`) already
// wrote `Enemy`/`Transform`/`Health` rows for director spawns and no equivalent
// step ever ran for the boss handle, so the gate boss had no rows, was not in the
// spatial grid, could not be targeted and could not be damaged. This is the same
// materialisation, for the boss handle — not a second entity-allocation path.
// `bossArchetypeCode` was deleted in the F-1 fix round: it returned a `BOSS_DEFS`
// index, which is a different catalogue's namespace from the one the `Enemy`
// store's `archetypeId` column is resolved against. The boss now writes the
// store's own `NO_ARCHETYPE_CODE` sentinel.
export { bossSpawnAnchorFor, materialiseBossEntity } from "./boss-materialisation";
export type { BossMaterialisationResult, BossMaterialisationWorld } from "./boss-materialisation";

export {
  stepWaveClock,
  stepSurvivalEliteWindow,
  waveSpawnMult,
  survivalEliteWindowMult,
  isEliteWave,
} from "./wave-controller";
export type { WaveClockState, WaveThrottle } from "./wave-controller";

export { placeSpawn, isLegalRingPoint, nearestAnchorWithin, NO_ANCHOR_INDEX } from "./placement";
export type { PlacementResult, PlacementSurface, ObstacleBox, SpawnAnchorIndex } from "./placement";

export { withinBounds } from "./placement-geometry";
export type { Bounds } from "./placement-geometry";

export { drawArchetype, isEligible, drawsConsumed } from "./archetype-table";
export type { ArchetypeDraw, ArchetypeCandidate } from "./archetype-table";

export { NULL_ARCHETYPE_ID, isNullArchetype } from "./null-archetype";

export {
  spawnGuard,
  canSpawnUnderConcurrencyCap,
  canSpawnUnderPoolCapacity,
  SpawnGuard,
} from "./caps";
export type { SpawnGuardCode } from "./caps";

export {
  rollPromotion,
  selectGuaranteedElite,
  promotedMaxHealth,
  promotedDamage,
  promotedMoveSpeed,
  eliteAlphaId,
  eliteStormshellId,
  Promotion,
} from "./elite-promotion";
export type { PromotionCode } from "./elite-promotion";

// `R-1.12`'s **Survival cadence** — the periodic boss and its cycle order. M5's
// claim on this module is narrowed to this slice by `15` §6's serialization note,
// so it lives in its own file and `spawn-director.ts` (M4, frozen) is unedited.
export {
  createSurvivalBossAdvance,
  createSurvivalCadenceState,
  stepSurvivalBossCadence,
  stepSurvivalEliteCadence,
  survivalBossDue,
  survivalBossEnrageAfterS,
  survivalBossForCycleIndex,
  survivalBossOrderHead,
  survivalEliteCadenceConstants,
} from "./survival-cadence";
export type {
  SurvivalBossAdvance,
  SurvivalBossCycleId,
  SurvivalCadenceState,
} from "./survival-cadence";
