/**
 * `sim/player/dash-styles/landing-strike` — the leap's landing strike (`R-21.4`,
 * `03` §16.3): one Physical instance to every enemy whose capsule meets the landing
 * circle, in gather order, area-flagged and crit-eligible, with knockback away from the
 * player. Its `abilityId` is the dash-style key, so `DamageDealt` consumers can name it.
 *
 * Imported by the movement system directly, not through the `sim/player` barrel: it reads
 * the damage stamp in `sim/systems`, which the barrel's importers must not reach.
 */

import {
  LEAP_LANDING_DAMAGE,
  LEAP_LANDING_KNOCKBACK_MPS,
  LEAP_LANDING_RADIUS_M,
} from "@/content/classes";
import type { DashStyleKey } from "@/content/keys";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import { applyKnockback } from "../../abilities/behaviors/area";
import type { Sim } from "../../bootstrap";
import { createDamageInstance } from "../../combat";
import { stampPlayerDamage } from "../../systems/ability-damage";
import { createHostileList, gatherHostiles } from "../../systems/ability-targets";

/** The gather buffer, refilled by every call and never read across calls. */
const list = createHostileList();

/** Resolve the landing strike at `(x, z)` for the player `owner`. */
export function resolveLandingStrike(
  sim: Sim,
  owner: EntityHandle,
  styleKey: DashStyleKey,
  x: number,
  z: number,
): void {
  gatherHostiles(sim, x, z, LEAP_LANDING_RADIUS_M, list);
  for (let i = 0; i < list.count; i += 1) {
    const hit = list.items[i]!;
    const dx = hit.x - x;
    const dz = hit.z - z;
    const reach = LEAP_LANDING_RADIUS_M + hit.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 > reach * reach) continue;
    const instance = createDamageInstance();
    instance.sourceHandle = owner;
    instance.targetHandle = hit.handle;
    instance.abilityId = styleKey as string as AbilityDefId;
    instance.element = "Physical";
    instance.tick = sim.world.tick;
    instance.baseDamage = LEAP_LANDING_DAMAGE;
    instance.critEligible = true;
    instance.bypassShield = false;
    stampPlayerDamage(sim, instance, "Physical", 0, null, true);
    sim.world.queues.damage.enqueue(instance);
    const len = Math.sqrt(d2);
    if (len > 0) {
      applyKnockback(sim, hit.handle, dx / len, dz / len, LEAP_LANDING_KNOCKBACK_MPS, owner);
    }
  }
}
