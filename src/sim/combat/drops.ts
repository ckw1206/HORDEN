/**
 * `sim/combat/drops` — the kill → reward rule (`R-5.14` step 4, `R-9.3`).
 *
 * {@link grantKillRewards} turns one kill's {@link KillRewardClaim} into its XP
 * orb(s), its banked Essence and its loot roll. The per-tick driver is
 * `sim/systems/reward-system`, which builds each claim from the dying enemy's
 * `Enemy` row and the `ENEMY_DEFS` record that row names.
 *
 * **`R-7.6` fixes when the reward resolves:** on the tick `health ≤ 0` is first
 * observed, not at despawn, and once. {@link RewardLedger} is that once-latch.
 *
 * **`R-7.9` — a distance-culled enemy contributes no rewards.** A claim carrying
 * the cull marker grants nothing. No system in `src/` performs the cull, so no
 * live claim sets the marker.
 *
 * Determinism (`R-16.1`, `R-16.3`, `R-16.4`): the loot and Essence rolls draw from
 * the run's seeded stream. No unseeded random source, no wall clock, no `sort`,
 * and no iteration over `Map`/`Set` or object-key order.
 */

import type { EntityHandle } from "@/core/ecs";
import { ELITE_HEAL_AMOUNT, ELITE_HEAL_GLOBE_CHANCE } from "@/content/balance";

/**
 * `R-9.3` — the per-kill reward inputs. `06` §2.1 defines them on the enemy
 * record; the reward step copies them from the dying enemy's `EnemyDef` into a
 * reused claim ({@link createKillRewardClaim}).
 */
export interface KillRewardClaim {
  /** `R-9.1`'s tier row key (e.g. `"basic"`), which fixes the orb value. */
  readonly tier: string;
  /** `R-9.1` — orbs dropped per kill (`dropCount`, default 1). */
  readonly xpOrbCount: number | undefined;
  /** `R-9.1` — Essence per kill for the tier. */
  readonly essenceValue: number;
  /** `R-9.3` — probability the Essence is banked; 1.0 is unconditional. */
  readonly essenceDropChance: number;
  /** `R-9.3` — whether this death is an elite, which may drop a heal globe. */
  readonly isElite: boolean;
  /** `R-9.3` — the loot table id, absent when the record declares none. */
  readonly lootTableId: string | undefined;
  /** Death position, for the orb rows (`R-9.2`). */
  readonly x: number;
  readonly z: number;
  /**
   * `R-7.9` — set when the entity was removed by the distance cull rather than
   * killed. A culled entity grants nothing.
   */
  readonly culled?: boolean;
}

/** A {@link KillRewardClaim} the reward step overwrites in place for each kill. */
export type WritableKillRewardClaim = {
  -readonly [K in keyof KillRewardClaim]-?: KillRewardClaim[K];
};

/**
 * Build the reusable claim. Called once per run; the reward step overwrites every
 * field before each grant, so no claim is allocated per kill (`AGENTS.md` §4).
 */
export function createKillRewardClaim(): WritableKillRewardClaim {
  return {
    tier: "",
    xpOrbCount: undefined,
    essenceValue: 0,
    essenceDropChance: 0,
    isElite: false,
    lootTableId: undefined,
    x: 0,
    z: 0,
    culled: false,
  };
}

/** The {@link RewardLedger} slot value meaning "no grant recorded for this slot". */
const NO_GRANT = -1;

/**
 * The per-run reward bookkeeping.
 *
 * `grantedBySlot` is the `R-5.14`/`R-7.6` once-latch: entry `i` holds the handle
 * of the entity in slot `i` whose rewards have been granted, or `NO_GRANT`. A
 * later tick of the same `DYING` window finds its own handle and grants nothing;
 * a recycled slot carries a new generation, so its handle differs and the new
 * occupant is not latched. The array grows only when a higher slot index dies
 * for the first time and is otherwise reused, so the tick path does not allocate
 * per death. It is indexed, never iterated for a result (`R-16.4`).
 */
export interface RewardLedger {
  readonly grantedBySlot: number[];
  /** The running count of rewards granted, for tests and diagnostics. */
  grantedCount: number;
}

/** Build the per-run reward ledger. Called once per run. */
export function createRewardLedger(): RewardLedger {
  return { grantedBySlot: [], grantedCount: 0 };
}

/** Whether `handle`'s death rewards are latched (`R-5.14`: granted once). */
export function rewardLatched(ledger: RewardLedger, slot: number, handle: EntityHandle): boolean {
  return slot < ledger.grantedBySlot.length && ledger.grantedBySlot[slot] === handle;
}

/** Latch `handle`'s death rewards so no later tick grants them again. */
export function latchReward(ledger: RewardLedger, slot: number, handle: EntityHandle): void {
  const bySlot = ledger.grantedBySlot;
  while (bySlot.length < slot) bySlot.push(NO_GRANT);
  bySlot[slot] = handle;
}

/** The progression surface the reward step writes, kept structural so this
 * module needs no upward import. */
export interface RewardRun {
  essenceEarned: number;
  /** `R-1.21` — the run's challenge reward multiplier, 1 with no challenge; required, so no caller pays ×1 by omission. */
  readonly challenge: { readonly rewardMult: number };
}

/** The seeded stream surface the reward step draws from (`R-16.1`). */
export interface RewardRng {
  nextFloat(): number;
}

/**
 * The orb-spawn surface (`R-9.1`/`R-9.3`), supplied by the caller. Typed
 * generically over the run so `spawnXpOrbs`' own `RunProgression` parameter is
 * accepted without this module importing it upward — the caller instantiates it
 * at its real type.
 */
export type SpawnHealGlobeFn<R extends RewardRun = RewardRun> = (
  run: R,
  healAmount: number,
  x: number,
  z: number,
) => void;

/** The orb-spawn surface for XP orbs (`R-9.1`/`R-9.3`). */
export type SpawnXpOrbsFn<R extends RewardRun = RewardRun> = (
  run: R,
  tier: string,
  regionIndex: number,
  dropCount: number | undefined,
  x: number,
  z: number,
) => void;

/**
 * `R-9.3` — a probability gate in `[0,1]`. `1.0` always passes and `0.0` never
 * does, and **neither certain case consumes a draw**, so the documented default
 * of 1.0 leaves the stream position untouched.
 */
export function rollSucceeds(chance: number, rng: RewardRng): boolean {
  if (chance >= 1) return true;
  if (chance <= 0) return false;
  return rng.nextFloat() < chance;
}

/**
 * `R-9.3` — grant one kill's rewards, in `R-5.14` step 4's order.
 *
 * The Essence award is **banked directly rather than dropped as an entity**
 * (`R-9.3`), so this adds to `run.essenceEarned` and creates no pickup. **No
 * `UpgradeEffect` is created** here.
 *
 * `R-7.9` is checked first and returns before any mutation, so no later line can
 * grant anything to a culled entity.
 */
export function grantKillRewards<R extends RewardRun>(
  claim: KillRewardClaim,
  run: R,
  regionIndex: number,
  ledger: RewardLedger,
  rng: RewardRng,
  spawnXpOrbs: SpawnXpOrbsFn<R>,
  spawnHealGlobe?: SpawnHealGlobeFn<R>,
): void {
  // `R-7.9`: a cull is not a kill — no orb, no Essence, no latch consumption.
  if (claim.culled === true) return;

  // 1. `R-9.1`/`R-9.3` — the XP orb(s). This is `spawnXpOrbs`' production caller.
  spawnXpOrbs(run, claim.tier, regionIndex, claim.xpOrbCount, claim.x, claim.z);

  // 2. `R-9.3` — the Essence is banked directly, gated by `essenceDropChance`.
  // Default 1.0 banks always; 0.0 banks never. The tests assert both directions,
  // because an ungated `+=` would pass a one-directional check vacuously.
  // `R-1.21`: a challenge's reward multiplier scales the award once, with no floor. The award
  // does not pass through `bankEssence`, so it is never multiplied a second time.
  if (rollSucceeds(claim.essenceDropChance, rng)) {
    const mult = run.challenge.rewardMult;
    run.essenceEarned += mult === 1 ? claim.essenceValue : claim.essenceValue * mult;
  }

  // 3. `R-9.3` — an elite additionally drops a heal globe with probability
  // `ELITE_HEAL_GLOBE_CHANCE`: one draw per elite kill, the globe spawning where
  // it fell. The roll does not depend on the record declaring a loot table.
  if (claim.isElite && rng.nextFloat() < ELITE_HEAL_GLOBE_CHANCE) {
    spawnHealGlobe?.(run, ELITE_HEAL_AMOUNT, claim.x, claim.z);
  }

  ledger.grantedCount += 1;
}
