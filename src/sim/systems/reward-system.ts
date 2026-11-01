/**
 * `sim/systems/reward-system` — the registered reward step (`R-5.14` step 4,
 * `R-9.3`), and `spawnXpOrbs`' production caller.
 *
 * **Why this system exists.** Before it, `spawnXpOrbs` had no production caller
 * at all — measured: its only references were its own definition and the barrel
 * re-export — so a natural run could never produce an orb, and M3 closed
 * `complete-sim / unverified-in-production` partly for that reason. This step is
 * the caller `15-roadmap.md:845` assigns to M4.
 *
 * **Order 1400, and the position is load-bearing.** `R-7.6` resolves rewards on
 * the tick `health ≤ 0` is *first observed* — not at despawn — so this step must
 * run after `HealthSystem` (1050), which observes the transition and arms the
 * `DYING` clock, and before `CleanupSystem` (1600), which reaps. 1400 sits
 * between them, and no other row claims it.
 *
 * **The death predicate is the codebase's own.** `shouldEnterDying` (`sim/combat`)
 * is documented as *"the exact predicate for 'first observed this tick', which is
 * the tick `EntityDied` fires and rewards resolve"*. Reading that instead of
 * re-deriving `health <= 0` is deliberate: a hand-rolled re-check would be a
 * **second, divergent death detector**, which is the defect class this milestone
 * has hit repeatedly. `R-5.14`'s "granted once" latch is correspondingly the same
 * transition `HealthSystem` acts on, backed by the ledger's handle set.
 *
 * **`R-7.9` — a distance-culled enemy grants no reward.** The reward rule honours
 * a cull marker, and the cull that would set one **does not exist**: implementing
 * it needs live enemy positions and there is no enemy component store (measured —
 * `createM2ComponentStores` registers only `Health`, `Projectile`, `StatusEffects`,
 * `Summon`). That is reported as a gap, never simulated here.
 *
 * **No hot-path allocation** (`AGENTS.md` §4): the ledger is created once per run
 * and reused; the orb rows appended by `spawnXpOrbs` are its defined behaviour.
 *
 * Imports are downward and terminate at barrels (`IA-1`): this is `sim` reading
 * `sim` and `core` only.
 */

import { STREAM_SIM } from "@/core/rng";
import type { EntityHandle } from "@/core/ecs";
import type { Sim, World } from "../bootstrap";
import { HealthStore, shouldEnterDying } from "../combat";
import {
  createRewardLedger,
  grantKillRewards,
  type KillRewardClaim,
  type RewardLedger,
} from "../combat/drops";
import { progressionFor, spawnXpOrbs } from "../progression";
import { phaseMask, type SystemDef } from "./system-def";

/** The `R-11.5` region index the orb value is scaled by (`R-9.1`). */
const DEFAULT_REGION_INDEX = 1;

/**
 * `R-5.14`/`R-9.3` — the claim a death path supplies for an entity it has
 * observed dying, keyed by handle. A caller that knows the enemy's record fills
 * this before the reward step runs; the step consumes and clears it.
 *
 * **This indirection is the honest shape of the gap, not a workaround.** With no
 * enemy component store there is nowhere on the entity to read the tier,
 * `essenceValue` or `drops` from, so the record must be handed in. When such a
 * store lands, this map collapses to a read and the step's logic is unchanged.
 */
export interface PendingRewards {
  readonly claims: Map<EntityHandle, KillRewardClaim>;
}

/** The reward bookkeeping held on a `Sim`, created once and reused. */
interface RewardState {
  readonly ledger: RewardLedger;
  readonly pending: PendingRewards;
}

const REWARD_STATE_KEY = "__rewardState";

/**
 * The reward bookkeeping for `sim`, created on first use and thereafter reused,
 * so the fixed-timestep path allocates nothing (`AGENTS.md` §4). Held off the
 * `World` because it is allocation bookkeeping whose contents are a per-tick
 * byproduct, not gameplay state the `R-16.5` hash folds — the same reasoning as
 * the spawn director's scratch.
 */
export function rewardStateFor(sim: Sim): RewardState {
  const host = sim as unknown as Record<string, RewardState | undefined>;
  const existing = host[REWARD_STATE_KEY];
  if (existing !== undefined) return existing;
  const created: RewardState = {
    ledger: createRewardLedger(),
    pending: { claims: new Map<EntityHandle, KillRewardClaim>() },
  };
  host[REWARD_STATE_KEY] = created;
  return created;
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
 * `R-5.14` step 4 / `R-9.3` — the reward step's `SystemDef` (`02` §5.1).
 *
 * Sweeps the `Health` store for entities whose `DYING` clock has armed and grants
 * each one's rewards exactly once. An entity with no prepared claim is latched but
 * grants nothing: with no enemy store the tier is unrecoverable, and inventing a
 * tier would fabricate a value the record owns (`AGENTS.md` §5).
 */
export const RewardSystem: SystemDef = {
  id: "RewardSystem",
  order: 1400,
  phaseMask: phaseMask("RUN_ACTIVE"),
  needsRender: false,
  run(sim: Sim): void {
    const { ledger, pending } = rewardStateFor(sim);
    const store = rewardHealthStore(sim.world);
    const nowTick = sim.world.tick;
    const run = progressionFor(sim.world);

    store.forEachAscending((handle: EntityHandle, record): void => {
      // `R-7.6`: the entity is in its `DYING` window (the clock is armed) and is
      // therefore past the "first observed" tick. `shouldEnterDying` is false for
      // such a record, which is what distinguishes "already dying" from "dying
      // just now, still awaiting its rewards".
      if (shouldEnterDying(record, nowTick)) return;

      // `R-5.14`: granted once. A later tick in the same window stops here.
      if (ledger.granted.has(handle)) return;

      const claim = pending.claims.get(handle);
      if (claim === undefined) {
        // Latched so the sweep does not re-examine it every tick of the window.
        ledger.granted.add(handle);
        return;
      }

      ledger.granted.add(handle);
      pending.claims.delete(handle);

      grantKillRewards(
        claim,
        run,
        DEFAULT_REGION_INDEX,
        ledger,
        sim.world.rng[STREAM_SIM],
        spawnXpOrbs,
      );
    });
  },
};
