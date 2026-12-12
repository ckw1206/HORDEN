/**
 * `sim/combat/damage-instance` — the `DamageInstance` carrier and its fixed
 * pool (`03-combat.md` §2, `10-modules.md` §3.1's `sim/combat`).
 *
 * One `DamageInstance` is the single carrier for one unit of incoming damage.
 * Every source constructs one and feeds it through the pipeline (`03` §2: "There
 * is no second damage path"). The record's field groups match `03` §2's shape
 * exactly:
 *
 * - provenance and magnitude carries are set once at construction;
 * - `working`/`wasCrit`/`finalDamage`/`absorbed`/`healthDamage`/`overkill` are
 *   written only by the pipeline (`ownership rule`, `03` §2);
 * - `applied` is the terminal marker the pool reset clears.
 *
 * **Pooled, fixed capacity, reset-on-acquire** (`03` §2's decision, `13` §5.2).
 * The pool reuses `sim/ecs/pools`' `Pool<T>` mechanism; a damage instance is
 * never silently dropped on exhaustion — dropping it would lose real damage
 * (`03` §2) — so `acquire` returns `null` and the caller handles the documented
 * overflow arena. Capacity is a `13` §5.5 tunable; this module declares a named
 * default and lets a caller override it.
 *
 * Determinism (`AGENTS.md` §4). The record is a plain object, the pool's
 * free-list is an array, and `resetDamageInstance` assigns **every** working
 * field, so no stale value survives a reuse (the round-trip invariant `14` §9
 * checks).
 */

import type { AbilityDefId, EntityHandle } from "@/core/ids";
import type { Element } from "@/core/content-enums";
import { Pool } from "../ecs/pools/pool";

/**
 * The default damage-instance pool capacity. `03` §2 fixes the mechanism, not
 * the number ("The exact capacity is a performance tunable owned by
 * `13-performance.md`"); this named default is the size a caller gets when it
 * does not read one from `13` §5.5.
 */
export const DAMAGE_INSTANCE_POOL_CAPACITY = 256;

/**
 * One unit of incoming damage (`03` §2). Read the field-group comments in the
 * module docstring for which are construction-only and which the pipeline owns.
 */
export interface DamageInstance {
  // --- stage 0: provenance (set once at construction, never mutated) ---
  /** Attacker; `null` for hazards (`R-2.6`). */
  sourceHandle: EntityHandle | null;
  targetHandle: EntityHandle;
  /** `null` for hazards and DoT ticks. */
  abilityId: AbilityDefId | null;
  /** Exactly one element (`R-6.6`). */
  element: Element;
  /** Sim tick at construction. */
  tick: number;
  /** Monotonic instance ordinal within the tick. */
  seq: number;

  // --- magnitude carries (set once at construction) ---
  /** Float64 damage units. */
  baseDamage: number;
  /** Sum of attacker flat adds (`R-6.1` step 1). */
  flatAdds: number;
  /** The one percentage pool product, evaluated once (`R-6.2`). */
  pctPool: number;
  /** Clamped crit chance (`R-6.3`). */
  critChance: number;
  /** Clamped crit multiplier (`R-6.3`). */
  critMultiplier: number;

  // --- defender carries read at stages 4–6 (set once at construction) ---
  /** Defender damage reduction, pre-clamp; the pipeline clamps (`R-6.4`). */
  defenderDR: number;
  /** Defender resistance for `element`, pre-clamp; the pipeline clamps (`R-6.5`). */
  defenderResistance: number;
  /** Defender per-hit cap; `0` means **uncapped** (`R-12.10`). */
  damageCapPerHit: number;
  /** Defender live Shock stacks (`R-8.7`). */
  shockStacks: number;
  /** Defender live Vulnerability stacks (`R-8.7`). */
  vulnStacks: number;
  /** Defender shield before absorb (`R-7.3`). */
  shield: number;
  /** Defender health before apply (`R-6.9`). */
  healthBefore: number;

  // --- flags (set once) ---
  /** `R-6.3`: false for hazard + DoT ticks. */
  critEligible: boolean;
  /** `R-7.3`: true for damage-over-time only. */
  bypassShield: boolean;
  /** `R-2.6`: true for hazard ticks (no attacker). */
  ignoresAttackerPools: boolean;
  /** D-651: true for a lingering zone tick, which deals damage but rolls none of its ability's statuses. */
  skipStatuses: boolean;
  /**
   * `R-6.11`: true when source and target are friendly (player↔player/summons,
   * summon↔summon, enemy↔enemy). A friendly instance is rejected at stage 0 —
   * it deals no damage and publishes no `DamageDealt`. Resolved by the caller's
   * targeting/relations layer; the pipeline is the one place the rejection takes
   * effect.
   */
  friendlyFire: boolean;

  // --- working value (mutated only by pipeline stages) ---
  /** The running `Dn` value, through every stage up to and including `5b`. */
  working: number;
  wasCrit: boolean;
  /** The pipeline output: set ONCE after the last multiplier (`5b`), never before. */
  finalDamage: number;
  /** Shield absorption (step 6, `R-7.3`). */
  absorbed: number;
  /** `finalDamage − absorbed`, ≥ 0. */
  healthDamage: number;
  /** `R-6.9`. */
  overkill: number;
  /** Terminal marker for pool reset. */
  applied: boolean;
}

/** Assign every working field of `instance` its default (`13` §5.2). */
export function resetDamageInstance(instance: DamageInstance): void {
  instance.sourceHandle = null;
  instance.targetHandle = 0 as EntityHandle;
  instance.abilityId = null;
  instance.element = "Physical";
  instance.tick = 0;
  instance.seq = 0;
  instance.baseDamage = 0;
  instance.flatAdds = 0;
  instance.pctPool = 1;
  instance.critChance = 0;
  instance.critMultiplier = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.damageCapPerHit = 0;
  instance.shockStacks = 0;
  instance.vulnStacks = 0;
  instance.shield = 0;
  instance.healthBefore = 0;
  instance.critEligible = false;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = false;
  instance.skipStatuses = false;
  instance.friendlyFire = false;
  instance.working = 0;
  instance.wasCrit = false;
  instance.finalDamage = 0;
  instance.absorbed = 0;
  instance.healthDamage = 0;
  instance.overkill = 0;
  instance.applied = false;
}

/** A freshly-created, fully-reset instance (the pool's `create`). */
export function createDamageInstance(): DamageInstance {
  const instance = {} as DamageInstance;
  resetDamageInstance(instance);
  return instance;
}

/**
 * The damage-instance pool (`03` §2). Slots are preallocated; `acquire` resets
 * on the way out; `release` returns a consumed slot.
 */
export class DamageInstancePool {
  private readonly pool: Pool<DamageInstance>;

  constructor(capacity: number = DAMAGE_INSTANCE_POOL_CAPACITY) {
    this.pool = new Pool<DamageInstance>({
      capacity,
      create: createDamageInstance,
      reset: resetDamageInstance,
    });
  }

  /** Fixed capacity (`13` §5.5). */
  get capacity(): number {
    return this.pool.capacity;
  }

  /** Slots currently held (`13` §11.1). */
  get liveCount(): number {
    return this.pool.liveCount;
  }

  /** Take a reset slot, or `null` at capacity (the caller applies overflow). */
  acquire(): DamageInstance | null {
    return this.pool.acquire();
  }

  /** Return a consumed slot for reuse. */
  release(instance: DamageInstance): void {
    this.pool.release(instance);
  }
}
