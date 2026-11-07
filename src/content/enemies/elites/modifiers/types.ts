/**
 * `content/enemies/elites/modifiers/types` — the `EliteModifierDef` record
 * (`06` §6.2, `R-11.3`).
 *
 * A modifier is **data**, applied by a generic applier that reads named numeric
 * params; there is no branch on a modifier id or kind. The params the applier
 * reads are `armorDRAdd` (`R-6.4`), `moveSpeedPct`, `attackIntervalPct`
 * (`R-11.6`'s floor still holds) and, for an on-death burst, `radiusM`,
 * `damageFrac` and `element`. A param a record omits contributes nothing.
 */

import type { EliteModifierId } from "@/content/keys";

/** `06` §6.2's four kinds; informational for the reader, never branched on. */
export type EliteModifierKind = "stat" | "aura" | "onDeath" | "behaviourOverride";

export interface EliteModifierDef {
  readonly id: EliteModifierId;
  readonly kind: EliteModifierKind;
  readonly params: Readonly<Record<string, number | string>>;
}
