/**
 * `sim/abilities/behaviors/area` — the per-fire inputs and shared helpers of the
 * non-projectile delivery kinds (`04` §4.1, `R-5.12`, `R-5.13`).
 *
 * {@link AreaFire} is a per-world record the firing path fills in place before
 * each fire; `melee_arc`, `aoe_burst`, `aura`, `ground_zone`, `chain` and `summon`
 * read it through the behaviour context and write nothing back, so a cast
 * allocates nothing (`AGENTS.md` §4). Hostile enumeration is always ascending by
 * entity index (`R-2.11`).
 */

import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";
import { secondsToTicks } from "@/core/time";
import type { Sim } from "../../bootstrap";
import type { KnockbackStateStore } from "../../combat";
import { createHostileList, type HostileList } from "../../systems/ability-targets";

/** The `R-12.10` knockback cap, metres per second (`R-3.12`'s `KNOCKBACK_MAX_MPS`). */
const KNOCKBACK_MAX_MPS = 18.0;

/** `R-3.12` — `KNOCKBACK_IMMUNITY_S`: after a knockback the victim ignores further knockback this long. */
const KNOCKBACK_IMMUNITY_S = 0.5;
const KNOCKBACK_IMMUNITY_TICKS = secondsToTicks(KNOCKBACK_IMMUNITY_S);

/** The chain hit set never exceeds this many units (`chainCount` + 1 stays well below). */
export const CHAIN_HIT_CAPACITY = 16;

/** Per-fire inputs for the area delivery kinds. */
export interface AreaFire {
  /** The sim being fired in; `null` before the scratch is bound. */
  sim: Sim | null;
  /** The caster, or `null` when unresolved. */
  ownerHandle: EntityHandle | null;
  /** The cast origin (the caster), metres. */
  originX: number;
  originY: number;
  originZ: number;
  /** Unit aim direction on XZ: the caster's aim when `aimInherit`, else toward the target. */
  aimX: number;
  aimZ: number;
  /** The slot's resolved target, or `null` (`self_centered` has none). */
  targetHandle: EntityHandle | null;
  /** The enumeration list reused by every fire. */
  readonly hostiles: HostileList;
  /** Handles already hit by the current chain, ascending insertion order. */
  readonly chainHits: EntityHandle[];
}

/** Build the per-world {@link AreaFire}, with every list preallocated. */
export function createAreaFire(): AreaFire {
  const chainHits: EntityHandle[] = [];
  for (let i = 0; i < CHAIN_HIT_CAPACITY; i += 1) chainHits.push(0 as EntityHandle);
  return {
    sim: null,
    ownerHandle: null,
    originX: 0,
    originY: 0,
    originZ: 0,
    aimX: 1,
    aimZ: 0,
    targetHandle: null,
    hostiles: createHostileList(),
    chainHits,
  };
}

/** The `Velocity` and `Boss` store reads knockback needs. */
interface VelocityColumns {
  has(index: number): boolean;
  vxOf(index: number): number;
  vzOf(index: number): number;
  setXZ(index: number, vx: number, vz: number): void;
}

/**
 * `R-3.12` — a knockback impulse of `force` m/s (capped) along `(dirX, dirZ)`,
 * added to the target's carried velocity. A boss is immune (`R-12.10`), and a
 * target inside its `KNOCKBACK_IMMUNITY_S` window ignores the shove.
 *
 * A shove that landed is announced to render as `KnockbackApplied` (`02` §8.2)
 * carrying the impulse the unit actually received, so the cue is published after
 * the write and only for a write that happened. A shove with no resolved caster
 * publishes no cue, exactly as the damage pipeline publishes no `DamageDealt`
 * without one.
 */
export function applyKnockback(
  sim: Sim,
  target: EntityHandle,
  dirX: number,
  dirZ: number,
  force: number,
  source: EntityHandle | null,
): void {
  if (force <= 0) return;
  const index = idx(target);
  const boss = sim.world.stores.byName.get("Boss") as { has(index: number): boolean } | undefined;
  if (boss !== undefined && boss.has(index)) return;
  const velocity = sim.world.stores.byName.get("Velocity") as VelocityColumns | undefined;
  if (velocity === undefined || !velocity.has(index)) return;
  const immunity = sim.world.stores.byName.get("KnockbackState") as KnockbackStateStore | undefined;
  const tick = sim.world.tick;
  if (immunity !== undefined && immunity.isImmune(index, tick)) return;
  const k = force > KNOCKBACK_MAX_MPS ? KNOCKBACK_MAX_MPS : force;
  velocity.setXZ(index, velocity.vxOf(index) + dirX * k, velocity.vzOf(index) + dirZ * k);
  immunity?.startImmunity(index, tick + KNOCKBACK_IMMUNITY_TICKS);
  if (source !== null) {
    sim.events.emit({
      kind: "KnockbackApplied",
      tick: sim.world.tick,
      targetHandle: target,
      sourceHandle: source,
      impulse: k,
    });
  }
}
