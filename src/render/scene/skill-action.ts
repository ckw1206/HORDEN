/**
 * `render/scene/skill-action` — which action clip a skill plays on the player model
 * (`R-27.14`, `23` §10). L4.
 *
 * The choice reads the skill's `deliveryKind` from `content/abilities`: a weapon swing
 * (`melee_arc`) or a shot (`projectile`) plays the class's `attack`; every other delivery (a
 * burst, a zone, a line, an aura, a chain, a buff, a summon) plays its `cast`. A skill id the
 * content does not know (an evolution's, a future one) plays `attack`.
 *
 * Whether a skill fires along the aim reads its `aimInherit` (`R-14.7`): a cone, an arc, a line
 * or an area fired along the aim, or a directional shot near it, turns the model to the aim
 * (`R-27.20`); a radial cast does not.
 */

import { ABILITY_DEFS, abilityRowOf } from "@/content/abilities";
import type { ActionKind } from "./player-animation";

/** `R-27.14`: the delivery kinds that play the `attack` clip. */
const ATTACK_DELIVERIES: ReadonlySet<string> = new Set(["melee_arc", "projectile"]);

const KIND_OF_ROW: readonly ActionKind[] = ABILITY_DEFS.map((def) =>
  ATTACK_DELIVERIES.has(def.deliveryKind) ? "attack" : "cast",
);

const ALONG_AIM_OF_ROW: readonly boolean[] = ABILITY_DEFS.map((def) => def.aimInherit);

/** Whether the skill `skillId` fires along the aim (`R-27.20`). Allocates nothing. */
export function skillFiresAlongAim(skillId: string): boolean {
  const row = abilityRowOf(skillId);
  return row >= 0 && ALONG_AIM_OF_ROW[row]!;
}

/** The action clip the skill `skillId` plays (`R-27.14`). Allocates nothing. */
export function skillActionKind(skillId: string): ActionKind {
  const row = abilityRowOf(skillId);
  return row < 0 ? "attack" : KIND_OF_ROW[row]!;
}

const PROJECTILE_OF_ROW: readonly boolean[] = ABILITY_DEFS.map(
  (def) => def.deliveryKind === "projectile",
);

/** Whether the skill `skillId` launches a projectile (D-651: it leaves the cast socket). */
export function skillLaunchesProjectile(skillId: string): boolean {
  const row = abilityRowOf(skillId);
  return row >= 0 && PROJECTILE_OF_ROW[row]!;
}
