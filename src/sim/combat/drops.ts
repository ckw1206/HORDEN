/**
 * `sim/combat/drops` — the kill → reward rule (`R-5.14` step 4, `R-9.3`).
 *
 * **Why this file exists.** `spawnXpOrbs` (`sim/progression/run-progression`) had
 * no production caller — measured, its only references were its own definition
 * and the barrel re-export — so a natural run could never produce an orb. This
 * module is its production caller, and it is the step `15-roadmap.md:845` assigns
 * to M4. The `SystemDef` that drives it per tick is `sim/systems/reward-system`,
 * which is where every system in this project lives.
 *
 * **`R-7.6` fixes *when* the reward resolves, and it is not at despawn.** Verbatim:
 * *"The same tick `health ≤ 0` is first observed, `EntityDied` fires and rewards
 * are resolved (`R-5.14`); death rewards are granted once."* The entity then
 * spends `DEATH_DURATION_S` in `DYING` and is despawned later (`R-7.6`), so
 * nothing here waits for a reaper. The death predicate is `shouldEnterDying`'s —
 * the codebase's single definition of "first observed this tick" — rather than a
 * second `health <= 0` check that could diverge from it.
 *
 * **`R-7.9` — a distance-culled enemy contributes no rewards.** A cull is a
 * different path from death and the two are never conflated: it banks no Essence
 * and drops no orb. **The cull itself does not exist yet** — it needs live enemy
 * positions and there is no enemy component store — so this step honours a cull
 * marker **when one is present** and states plainly that the producer of that
 * marker is outstanding. Do not read this file as evidence that culling ships.
 *
 * **Honest limitation — the claim source.** There is no enemy component store
 * (`02` §4.4 names one; measured, `createM2ComponentStores` registers only
 * `Health`, `Projectile`, `StatusEffects`, `Summon`), so a live enemy has nowhere
 * to hold its tier, `essenceValue` or `drops`. A caller that knows the record
 * passes a {@link KillRewardClaim}; nothing here invents one from the entity.
 *
 * Determinism (`R-16.1`, `R-16.3`): the loot and Essence rolls draw from the run's
 * seeded stream. No unseeded random source, no wall clock, no `sort`, and no
 * gameplay iteration over `Map`/`Set` or object-key order.
 */

import type { EntityHandle } from "@/core/ecs";

/**
 * `R-9.3` — the per-kill reward inputs. `06` §2.1 puts these on the enemy record;
 * this is the hand-off by which the death path supplies them, not a claim that
 * they are already reachable from the entity.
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

/**
 * The per-run reward bookkeeping, so the hot path allocates nothing.
 *
 * `granted` is the `R-5.14` latch: handles whose rewards have been granted, so a
 * later tick in the `DYING` window cannot grant a second time. Membership is only
 * ever queried and added — **never iterated for a gameplay result** — so it
 * introduces no order-dependence (`R-16.4`).
 */
export interface RewardLedger {
  readonly granted: Set<EntityHandle>;
  /** The running count of rewards granted, for tests and diagnostics. */
  grantedCount: number;
}

/** Build the per-run reward ledger. Called once per run. */
export function createRewardLedger(): RewardLedger {
  return { granted: new Set<EntityHandle>(), grantedCount: 0 };
}

/** The progression surface the reward step writes, kept structural so this
 * module needs no upward import. */
export interface RewardRun {
  essenceEarned: number;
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
 * `UpgradeEffect` is created** — `M4-DECISION-ADJUDICATION.md` A-2 keeps O-1 out
 * of M4.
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
): void {
  // `R-7.9`: a cull is not a kill — no orb, no Essence, no latch consumption.
  if (claim.culled === true) return;

  // 1. `R-9.1`/`R-9.3` — the XP orb(s). This is `spawnXpOrbs`' production caller.
  spawnXpOrbs(run, claim.tier, regionIndex, claim.xpOrbCount, claim.x, claim.z);

  // 2. `R-9.3` — the Essence is banked directly, gated by `essenceDropChance`.
  // Default 1.0 banks always; 0.0 banks never. The tests assert both directions,
  // because an ungated `+=` would pass a one-directional check vacuously.
  if (rollSucceeds(claim.essenceDropChance, rng)) {
    run.essenceEarned += claim.essenceValue;
  }

  // 3. `R-9.3` — the loot table (elite heal globes). Rolled only when the record
  // declares a table. The loot table's *contents* are content data that does not
  // exist yet, so the roll advances the stream to a stable position for whatever
  // the table later declares, and **no globe is fabricated**.
  if (claim.isElite && claim.lootTableId !== undefined) {
    rng.nextFloat();
  }

  ledger.grantedCount += 1;
}
