/**
 * `sim/systems/ability-damage` — the one helper every player ability damage
 * instance is built through (`R-6.1`–`R-6.3`, `R-5.14`, `R-19.7`).
 *
 * A player instance carries the run's flat adds, the single multiplicative pool
 * (damage, ability, evolution and the instance's own `elementPct`, plus the round
 * event's buff), the clamped crit stats and the ability's own crit bonus.
 * Projectiles, melee arcs, bursts, zones, auras and chains all call
 * {@link enqueuePlayerHit} or {@link stampPlayerDamage}, so none of them can omit
 * a term. The instance carries the emitting ability's id, which is what the
 * `R-5.14` status step and the `DamageDealt` event key on.
 */

import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import type { AbilityDef } from "@/content/abilities";
import type { Element } from "@/core/content-enums";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import type { Sim } from "../bootstrap";
import { CRIT_CHANCE_CAP, createDamageInstance } from "../combat";
import type { DamageInstance } from "../combat";
import {
  runClassDamagePct,
  runCritChance,
  runCritMultiplier,
  runDamageFlat,
  runDamagePctPool,
} from "../progression";
import { DELIVERY_IS_AREA } from "../abilities/behaviors/area-flags";
import { statusChanceAddAt } from "../abilities/stats";
import { tuningSum } from "../abilities/tunings";

const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById(ABILITY_DEFS);

/** The level of the owned ability `abilityId`, or `1` when it is not in a slot. */
export function ownedAbilityLevel(sim: Sim, abilityId: string): number {
  const slots = sim.world.slots;
  if (slots === null) return 1;
  for (let i = 0; i < slots.active.length; i += 1) {
    const instance = slots.active[i];
    if (instance !== null && instance !== undefined && instance.defId === abilityId) {
      return instance.level;
    }
  }
  const ultimate = slots.ultimate;
  if (ultimate !== null && ultimate.defId === abilityId) return ultimate.level;
  return 1;
}

/** `04` §6.1: the ability's cumulative `critChanceBonus` at its owned level. */
export function abilityCritBonus(sim: Sim, abilityId: string): number {
  const def = ABILITY_BY_ID.get(abilityId);
  if (def === undefined) return 0;
  let bonus = def.critChanceBonus;
  const level = ownedAbilityLevel(sim, abilityId);
  for (let i = 0; i < def.upgradeTrack.length; i += 1) {
    const entry = def.upgradeTrack[i]!;
    if (entry.level <= level && entry.critChanceAdd !== undefined) bonus += entry.critChanceAdd;
  }
  return bonus + tuningSum(sim.world.progression.tunings, abilityId, "critChanceAdd");
}

/** `04` §6.1: `statusApplications[statusIndex].chance` bonus at the owned level. */
export function abilityStatusChanceBonus(sim: Sim, abilityId: string, statusIndex: number): number {
  const def = ABILITY_BY_ID.get(abilityId);
  if (def === undefined) return 0;
  return (
    statusChanceAddAt(def, ownedAbilityLevel(sim, abilityId), statusIndex) +
    (statusIndex === 0 ? tuningSum(sim.world.progression.tunings, abilityId, "statusChanceAdd") : 0)
  );
}

/**
 * `R-20.4` — the class keys' share of the pool for an instance of `abilityId`:
 * `basicAttackDamagePct` when it is the run's basic attack (`R-20.6`), `areaDamagePct` when
 * its delivery is area-flagged or `areaFlagged` says so (the leap landing, `R-21.4`).
 */
function classDamagePct(sim: Sim, abilityId: string | null, areaFlagged: boolean): number {
  const world = sim.world;
  const def = abilityId === null ? undefined : ABILITY_BY_ID.get(abilityId);
  const isBasic = abilityId !== null && world.playerClass?.basicAttackId === abilityId;
  const isArea = areaFlagged || (def !== undefined && DELIVERY_IS_AREA[def.deliveryKind]);
  return runClassDamagePct(world.progression, isBasic, isArea);
}

/**
 * Stamp the player's damage terms onto `instance` (`R-6.1` flat, `R-6.2` pool,
 * `R-6.3` crit). The crit chance is held at or below the class's `critChanceMax` (`R-20.12`);
 * the pipeline clamps it to its cap. The instance's `abilityId` must already be set: the class
 * keys of `R-20.4` are resolved from it.
 */
export function stampPlayerDamage(
  sim: Sim,
  instance: DamageInstance,
  element: Element,
  critChanceBonus: number,
  critMultOverride: number | null,
  areaFlagged = false,
): void {
  const run = sim.world.progression;
  instance.flatAdds = runDamageFlat(run);
  instance.pctPool = runDamagePctPool(
    run,
    sim.world.round.buffDamagePct,
    element,
    classDamagePct(sim, instance.abilityId, areaFlagged),
  );
  // R-20.12: the class ceiling lowers the chance only; the pipeline still draws once when eligible.
  const critMax = sim.world.playerClass?.critChanceMax ?? CRIT_CHANCE_CAP;
  const critChance = runCritChance(run) + critChanceBonus;
  instance.critChance = critChance < critMax ? critChance : critMax;
  instance.critMultiplier = critMultOverride === null ? runCritMultiplier(run) : critMultOverride;
}

/**
 * Queue one player damage instance from ability `def` onto `target` (`R-5.14`
 * step 1 onward happens in `DamageSystem`). `baseDamage` is the level-scaled value.
 */
export function enqueuePlayerHit(
  sim: Sim,
  def: AbilityDef,
  owner: EntityHandle | null,
  target: EntityHandle,
  baseDamage: number,
  critChanceBonus: number,
  skipStatuses = false,
): void {
  const instance = createDamageInstance();
  instance.skipStatuses = skipStatuses;
  instance.sourceHandle = owner;
  instance.targetHandle = target;
  instance.abilityId = def.id as AbilityDefId;
  instance.element = def.element;
  instance.tick = sim.world.tick;
  instance.baseDamage = baseDamage;
  instance.critEligible = def.critEligible;
  instance.bypassShield = false;
  stampPlayerDamage(sim, instance, def.element, critChanceBonus, def.critMultOverride);
  sim.world.queues.damage.enqueue(instance);
}
