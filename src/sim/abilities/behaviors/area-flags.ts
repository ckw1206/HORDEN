/**
 * `sim/abilities/behaviors/area-flags` — which deliveries are area-flagged (`R-20.4`,
 * `03` §16.1, `04` §15.2). The table lives with the `DeliveryKind` union in `content/keys`,
 * so the class validator (`R-20.9`) reads the same one; this leaf re-exports it so the damage
 * stamp reads the flag without importing the factory table.
 */

export { DELIVERY_IS_AREA } from "@/content/keys";
