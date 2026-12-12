/**
 * `sim/abilities/behaviors/table` — the **production** behaviour table: the one
 * place each `DeliveryKind` is bound to the factory that implements it
 * (`04` §4.1/§4.5, `R-10.14`, `R-18.16`; L2).
 *
 * `registry.ts` owns the *seam* — the `Behavior`/`BehaviorFactory` contract, the
 * totality check and the lookup. This file owns the *contents*: the rows of
 * `04` §4.1's and §15.2's tables, each one factory file. Every kind is implemented, so
 * the table has no placeholder row. A new `DeliveryKind` member is a compile
 * error here until it has a factory (`10` §9 E2).
 */

import type { DeliveryKind } from "@/content/keys";
import { aoeBurstBehaviorFactory } from "./aoe-burst";
import { auraBehaviorFactory } from "./aura";
import { chainBehaviorFactory } from "./chain";
import { groundLineBehaviorFactory } from "./ground-line";
import { groundZoneBehaviorFactory } from "./ground-zone";
import { meleeArcBehaviorFactory } from "./melee-arc";
import { projectileBehaviorFactory } from "./projectile";
import { selfBuffBehaviorFactory } from "./self-buff";
import { skyStrikeBehaviorFactory } from "./sky-strike";
import type { BehaviorFactoryTable } from "./registry";
import { summonBehaviorFactory } from "./summon";

/** The production table, one factory per `DeliveryKind`. */
export const PRODUCTION_BEHAVIOR_TABLE: BehaviorFactoryTable = {
  projectile: projectileBehaviorFactory,
  melee_arc: meleeArcBehaviorFactory,
  aoe_burst: aoeBurstBehaviorFactory,
  aura: auraBehaviorFactory,
  ground_zone: groundZoneBehaviorFactory,
  chain: chainBehaviorFactory,
  summon: summonBehaviorFactory,
  self_buff: selfBuffBehaviorFactory,
  ground_line: groundLineBehaviorFactory,
  sky_strike: skyStrikeBehaviorFactory,
};

/** `R-20.4` — each delivery's area flag, declared beside the table (`04` §15.2). */
export { DELIVERY_IS_AREA } from "./area-flags";

/** The delivery kinds with a real behaviour implementation, in `04` §4.1 order. */
export const IMPLEMENTED_DELIVERY_KINDS: readonly DeliveryKind[] = [
  "projectile",
  "melee_arc",
  "aoe_burst",
  "aura",
  "ground_zone",
  "chain",
  "summon",
  "self_buff",
  "ground_line",
  "sky_strike",
];

/**
 * Whether a kind has a real implementation. The offer filter
 * (`sim/upgrades/deliverable`) asks this rather than comparing kind strings
 * itself (`AGENTS.md` §3).
 */
export function deliveryKindIsImplemented(kind: DeliveryKind): boolean {
  for (let i = 0; i < IMPLEMENTED_DELIVERY_KINDS.length; i += 1) {
    if (IMPLEMENTED_DELIVERY_KINDS[i] === kind) return true;
  }
  return false;
}
