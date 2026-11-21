/**
 * `sim/systems/reward-system` — the registered reward step (`R-5.14` step 4,
 * `R-7.6`, `R-9.1`, `R-9.3`).
 *
 * Each tick it sweeps the `Health` store for entities in their `R-7.6` `DYING`
 * window whose rewards are not yet latched, latches them, and grants each dying
 * **enemy** its rewards through `grantKillRewards` (`sim/combat/drops`).
 *
 * **Where a claim comes from.** The dying entity's `Enemy` row names its
 * archetype in the `archetypeId` column, written by the spawn drain
 * (`sim/spawn/spawn-drain`). `enemyDefForArchetypeCode` resolves that code to the
 * `ENEMY_DEFS` record, and the claim's tier, `essenceValue` and `drops` are read
 * from that record (`R-9.1`, `R-9.3`); the orb position is the entity's
 * `Transform` row. Nothing is invented: an entity with no `Enemy` row (the
 * player, a summon) or whose code names no record (a materialised boss, which
 * writes `NO_ARCHETYPE_CODE`) is latched and grants nothing here. A boss's
 * rewards are `R-12.13`'s and resolved by `sim/boss`.
 *
 * **Region.** The orb value's `R-9.1` multiplier reads the stage machine's
 * `regionIndex` ({@link xpRegionIndex}).
 *
 * **Order 1400.** `R-7.6` resolves rewards on the tick `health ≤ 0` is first
 * observed, not at despawn: this step runs after `HealthSystem` (1050), which
 * arms the `DYING` clock on that tick, and before `CleanupSystem` (1600), which
 * releases the slot and its `Enemy` row when the window ends.
 *
 * **`R-7.9`.** A distance-culled enemy grants nothing; `grantKillRewards` honours
 * the claim's cull marker. No system performs the cull, so the marker is never
 * set here.
 *
 * **No hot-path allocation** (`AGENTS.md` §4): the ledger, the claim and the sweep
 * callback are created once per sim and reused. `TransformStore.positionOf`
 * copies the row internally, once per death.
 */

import { STREAM_LOOT } from "@/core/rng";
import { idx, type EntityHandle } from "@/core/ecs";
import type { Sim, World } from "../bootstrap";
import { tierEssenceValue } from "@/content/enemies";
import {
  HealthStore,
  baseArchetypeCode,
  eliteDefForArchetypeCode,
  isDying,
  type HealthRecord,
  type TransformStore,
} from "../combat";
import type { EnemyStore } from "../combat/enemy-store";
import {
  createKillRewardClaim,
  createRewardLedger,
  grantKillRewards,
  latchReward,
  rewardLatched,
  type RewardLedger,
  type SpawnXpOrbsFn,
  type WritableKillRewardClaim,
} from "../combat/drops";
import {
  attributeEssence,
  emitEssenceBanked,
  type EssenceBankedAt,
  progressionFor,
  recordKill,
  spawnHealGlobe,
  spawnXpOrbs,
  xpRegionIndex,
  type OrbState,
  type RunProgression,
} from "../progression";
import { enemyDefForArchetypeCode } from "../spawn";
import { dropKillLoot } from "../loot";
import { TREASURE_IMP_DEF_ID } from "@/content/balance";
import { phaseMask, type SystemDef } from "./system-def";

export { xpRegionIndex };

/** The reward bookkeeping held on a `Sim`, created once and reused. */
interface RewardState {
  readonly ledger: RewardLedger;
  /** The claim overwritten for each kill. */
  readonly claim: WritableKillRewardClaim;
  /** The announcement target of a kill's Essence, overwritten per kill (no allocation per death). */
  readonly essenceAt: { emit: EssenceBankedAt["emit"]; tick: number; x: number; z: number };
  /** The sim the current sweep reads; set at the top of each `run`. */
  sim: Sim | null;
  /** The `Enemy` store of the current sweep, or `null` when the world has none. */
  enemies: EnemyStore | null;
  /** The `Transform` store of the current sweep, or `null` when the world has none. */
  transforms: TransformStore | null;
  /** The `Health` sweep callback, bound once to this state. */
  readonly visit: (handle: EntityHandle, record: HealthRecord) => void;
  /**
   * `spawnXpOrbs` with `R-9.1`'s round-event XP multiplier applied to the orbs it
   * creates; bound once to this state so the sweep allocates nothing.
   */
  readonly spawnOrbs: SpawnXpOrbsFn<RunProgression>;
}

/**
 * `R-9.1` — scales the orbs `spawnXpOrbs` just created by the active round event's
 * XP multiplier (`world.round.eventXpMult`, `R-19.3`). A multiplier of `1` leaves
 * every value untouched, so a run with no event spawns the orbs it always did.
 */
function spawnOrbsScaled(
  sim: Sim,
  run: RunProgression,
  tier: string,
  regionIndex: number,
  dropCount: number | undefined,
  x: number,
  z: number,
): void {
  const before = run.orbs.length;
  spawnXpOrbs(run, tier, regionIndex, dropCount, x, z);
  const mult = sim.world.round.eventXpMult;
  if (mult === 1) return;
  for (let i = before; i < run.orbs.length; i += 1) {
    (run.orbs[i] as OrbState).value *= mult;
  }
}

const REWARD_STATE_KEY = "__rewardState";

/**
 * The reward bookkeeping for `sim`, created on first use and thereafter reused,
 * so the fixed-timestep path allocates nothing (`AGENTS.md` §4). Held off the
 * `World` because it is a per-tick latch and scratch, not gameplay state the
 * `R-16.5` hash folds: the latch only mirrors the `DYING` window the `Health`
 * store already folds.
 */
export function rewardStateFor(sim: Sim): RewardState {
  const host = sim as unknown as Record<string, RewardState | undefined>;
  const existing = host[REWARD_STATE_KEY];
  if (existing !== undefined) return existing;
  const state: RewardState = {
    ledger: createRewardLedger(),
    claim: createKillRewardClaim(),
    essenceAt: { emit: (event) => state.sim?.events.emit(event), tick: 0, x: 0, z: 0 },
    sim: null,
    enemies: null,
    transforms: null,
    visit: (handle: EntityHandle, record: HealthRecord): void => {
      visitDying(state, handle, record);
    },
    spawnOrbs: (run, tier, regionIndex, dropCount, x, z): void => {
      if (state.sim !== null) spawnOrbsScaled(state.sim, run, tier, regionIndex, dropCount, x, z);
    },
  };
  host[REWARD_STATE_KEY] = state;
  return state;
}

/**
 * The `Health` store for `world`, read from the world's own store set. Mirrors
 * `sim/systems/health-system`'s accessor so both steps read the same instance —
 * the reward step must never observe a different store than the one that armed
 * the death clock.
 */
export function rewardHealthStore(world: World): HealthStore {
  const store = world.stores.byName.get("Health");
  if (store === undefined) {
    throw new Error('sim: world.stores.byName has no "Health" store (sim/bootstrap buildStores)');
  }
  return store as HealthStore;
}

/**
 * One `Health` row of the sweep. Only an entity inside its `R-7.6` `DYING` window
 * is considered, and only once (`R-5.14`); a live entity is neither latched nor
 * granted, so its later death still grants.
 */
function visitDying(state: RewardState, handle: EntityHandle, record: HealthRecord): void {
  const sim = state.sim;
  if (sim === null) return;
  if (!isDying(record, sim.world.tick)) return;

  const slot = idx(handle);
  if (rewardLatched(state.ledger, slot, handle)) return;
  latchReward(state.ledger, slot, handle);

  const code = state.enemies?.archetypeCodeAt(slot);
  if (code === undefined) return;
  // An elite's column is a composite code (`sim/combat/elite-codes`): the drops come
  // from its base archetype's record and the tier from the elite's own (`R-9.1`).
  const def = enemyDefForArchetypeCode(baseArchetypeCode(code));
  if (def === undefined) return;
  const elite = eliteDefForArchetypeCode(code);
  const position = state.transforms?.positionOf(slot);
  if (position === undefined) return;

  // `R-9.1`/`R-9.3`: every value is the dying enemy's own record's.
  const claim = state.claim;
  const tier = elite === undefined ? def.tier : elite.tier;
  claim.tier = tier;
  claim.xpOrbCount = def.drops.xpOrbCount;
  claim.essenceValue = elite === undefined ? def.essenceValue : tierEssenceValue(tier);
  claim.essenceDropChance = def.drops.essenceDropChance;
  claim.isElite = tier === "elite";
  claim.lootTableId = def.drops.lootTableId;
  claim.x = position.x;
  claim.z = position.z;
  claim.culled = false;

  const run = progressionFor(sim.world);
  // `R-9.1`: the kill is tallied for the run's results on the same path that
  // grants its rewards, so the tally and the granted XP cannot disagree. This
  // path only sees enemies in their `DYING` window, never a distance cull
  // (`R-7.9`), so every visit here is a kill.
  recordKill(run, tier);

  // `R-9.3`: `grantKillRewards` adds the kill Essence to the run total; the delta
  // is attributed to the ledger under the tier that paid it (`R-15.4`).
  const essenceBefore = run.essenceEarned;
  grantKillRewards(
    claim,
    run,
    xpRegionIndex(sim.world.stage.regionIndex),
    state.ledger,
    sim.world.rng[STREAM_LOOT],
    state.spawnOrbs,
    spawnHealGlobe,
  );
  const killSource = tier === "elite" ? "elite" : "kill";
  const killEssence = run.essenceEarned - essenceBefore;
  attributeEssence(run, killSource, killEssence);
  if (killEssence !== 0) {
    // R-24.6: the award is announced at the dead unit's position.
    const at = state.essenceAt;
    at.tick = sim.world.tick;
    at.x = position.x;
    at.z = position.z;
    emitEssenceBanked(at, killSource, killEssence, run.essenceEarned);
  }

  // `R-23.9`/`R-23.18`: the kill's loot, from `STREAM_GEAR`, after the Essence and XP.
  dropKillLoot(sim.world, sim.events, tier, def.id === TREASURE_IMP_DEF_ID, position.x, position.z);
}

/**
 * `R-5.14` step 4 / `R-9.3` — settles every death not yet latched. Sweeps the
 * `Health` store in ascending entity index (`R-2.11`), so two runs of one seed
 * grant, and draw from `STREAM_LOOT` (R-16.1), in the same order. A death already
 * latched is skipped, so a second call on one tick grants nothing. `StageSystem`
 * calls it on a victory tick so that tick's deaths are in the run result
 * (R-15.4, `02` §5.4).
 */
export function settleDeaths(sim: Sim): void {
  const state = rewardStateFor(sim);
  const byName = sim.world.stores.byName;
  state.sim = sim;
  state.enemies = (byName.get("Enemy") as EnemyStore | undefined) ?? null;
  state.transforms = (byName.get("Transform") as TransformStore | undefined) ?? null;
  rewardHealthStore(sim.world).forEachAscending(state.visit);
  state.sim = null;
}

/** `R-5.14` step 4 / `R-9.3` — the reward step's `SystemDef` (`02` §5.1). */
export const RewardSystem: SystemDef = {
  id: "RewardSystem",
  order: 1400,
  phaseMask: phaseMask("RUN_ACTIVE"),
  needsRender: false,
  run(sim: Sim): void {
    settleDeaths(sim);
  },
};
