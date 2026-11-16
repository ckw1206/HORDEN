/**
 * `sim/abilities/behaviors/area-flags` — which deliveries are area-flagged (`R-20.4`,
 * `03` §16.1, `04` §15.2). A leaf, so the damage stamp reads the flag without importing the
 * factory table that imports it. Total over `DeliveryKind`: a new kind is a compile error
 * until it declares its flag.
 */

import type { DeliveryKind } from "@/content/keys";

/** `R-20.4` — `areaDamagePct` reaches the instances of the deliveries flagged `true`. */
export const DELIVERY_IS_AREA: Readonly<Record<DeliveryKind, boolean>> = {
  projectile: false,
  melee_arc: false,
  aoe_burst: true,
  aura: true,
  ground_zone: true,
  chain: false,
  summon: false,
  self_buff: false,
};
