/**
 * `render/scene/skill-action` — which action clip a skill plays on the player model
 * (`R-27.14`, `23` §10). L4.
 *
 * The choice reads the skill's `deliveryKind` from `content/abilities`: a weapon swing
 * (`melee_arc`) or a shot (`projectile`) plays the class's `attack`; every other delivery (a
 * burst, a zone, a line, an aura, a chain, a buff, a summon) plays its `cast`. A skill id the
 * content does not know (an evolution's, a future one) plays `attack`.
 */

import { ABILITY_DEFS, abilityRowOf } from "@/content/abilities";
import type { ActionKind } from "./player-animation";

/** `R-27.14`: the delivery kinds that play the `attack` clip. */
const ATTACK_DELIVERIES: ReadonlySet<string> = new Set(["melee_arc", "projectile"]);

const KIND_OF_ROW: readonly ActionKind[] = ABILITY_DEFS.map((def) =>
  ATTACK_DELIVERIES.has(def.deliveryKind) ? "attack" : "cast",
);

/** The action clip the skill `skillId` plays (`R-27.14`). Allocates nothing. */
export function skillActionKind(skillId: string): ActionKind {
  const row = abilityRowOf(skillId);
  return row < 0 ? "attack" : KIND_OF_ROW[row]!;
}
