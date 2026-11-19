/**
 * `sim/upgrades/deliverable` — whether an upgrade's ability can actually fire.
 *
 * An offer must never hold a card that freezes the run when picked
 * (`AGENTS.md` §5, no fake functionality). The behaviour table
 * (`sim/abilities`) owns which `deliveryKind`s have an implementation
 * (`IMPLEMENTED_DELIVERY_KINDS`) and which targeting strategies resolve a
 * target the readiness test can see; this module asks it, through
 * `deliveryKindIsImplemented` and `strategyYieldsTarget`, for every ability an
 * upgrade grants, raises or evolves into. The offer pool drops an upgrade that
 * names an ability that cannot fire, so the pool, the throwing table rows and
 * the readiness test share one source of truth.
 *
 * An upgrade that names no ability (an attribute, a passive, a heal) is always
 * deliverable. An ability id the catalogue does not know is not blocked here:
 * the content loader owns that error (`R-18.16`).
 */

import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { EVOLUTION_DEFS, evolutionsById } from "@/content/evolutions";
import type { EvolutionDef } from "@/content/evolutions";
import type { UpgradeDef, UpgradeEffect } from "@/content/upgrades";
import { LIVE_TUNING } from "@/content/tuning";
import { deliveryKindIsImplemented, strategyYieldsTarget } from "@/sim/abilities";

const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById(ABILITY_DEFS);
const EVOLUTION_BY_ID: ReadonlyMap<string, EvolutionDef> = evolutionsById(EVOLUTION_DEFS);

/** Whether a delivery kind and a targeting strategy together can fire. */
function canFire(
  kind: AbilityDef["deliveryKind"],
  strategy: AbilityDef["targetStrategy"],
): boolean {
  return deliveryKindIsImplemented(kind) && strategyYieldsTarget(strategy);
}

/** Whether the ability `id` can fire: delivery implemented and a target resolves (unknown ids pass). */
function abilityFires(id: string): boolean {
  // The dev admin overlay's skill toggle: a disabled skill is never offered (`D-541`).
  if (LIVE_TUNING.disabledAbilityIds.has(id)) return false;
  const def = ABILITY_BY_ID.get(id);
  return def === undefined || canFire(def.deliveryKind, def.targetStrategy);
}

/** Whether an evolution's output ability, with its overrides applied, fires. */
function evolutionFires(evolutionId: string): boolean {
  const evo = EVOLUTION_BY_ID.get(evolutionId);
  if (evo === undefined) return true;
  const output = ABILITY_BY_ID.get(evo.recipe.outputAbilityDefId);
  const kind = evo.overrides.deliveryKind ?? output?.deliveryKind;
  const strategy = evo.overrides.targetStrategy ?? output?.targetStrategy;
  return kind === undefined || strategy === undefined || canFire(kind, strategy);
}

/**
 * One check per effect kind, keyed by the effect union's own discriminator, so
 * there is no `switch` on a content kind (`10` §9, NS-1). Kinds with no ability
 * reference are absent and pass.
 */
const EFFECT_FIRES: Readonly<
  Partial<Record<UpgradeEffect["kind"], (e: UpgradeEffect) => boolean>>
> = {
  grantAbility: (e) => abilityFires((e as { abilityId: string }).abilityId),
  abilityUpgrade: (e) => abilityFires((e as { abilityId: string }).abilityId),
  evolution: (e) => evolutionFires((e as { evolutionId: string }).evolutionId),
};

/** True when every ability an upgrade grants, raises or evolves into can fire. */
export function upgradeIsDeliverable(def: UpgradeDef): boolean {
  for (let i = 0; i < def.effects.length; i += 1) {
    const effect = def.effects[i]!;
    const check = EFFECT_FIRES[effect.kind];
    if (check !== undefined && !check(effect)) return false;
  }
  return true;
}
