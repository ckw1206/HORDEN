/**
 * `render/effects/skill-fx-data` — the data of the layered normal-skill effects (`23` §6, R-25.7).
 * L4, headless: no three.js, so the budgets are unit-testable.
 *
 * A normal skill with an entry here is drawn by the skill stage (`skill-stage`) instead of the
 * primitive layers of `shapes`: every instance of the skill, wherever it is on screen, is batched
 * into the stage's pre-built instanced layers, so a skill costs a fixed number of draw calls however
 * many casts, projectiles and hits are live (`23` §2). Its set in `sets` stays for the registry's
 * event bindings; the run renderer asks {@link skillFxIndex} and plays only one of the two.
 */

import type { VfxColourToken } from "./constants";

/** The ramps (`23` §4) a normal skill uses: the element's, the Ice variant of Water, and the Star Fall event's gold. */
export type SkillRampKey =
  "fire" | "ice" | "lightning" | "poison" | "wind" | "physical" | "earth" | "shadow" | "star";

export interface SkillFxDef {
  /** The skill id of its set in `sets`. */
  readonly skillId: string;
  readonly colour: VfxColourToken;
  readonly ramp: SkillRampKey;
  /** The draw calls the skill costs at most: one per layer of its builder (R-25.7). */
  readonly drawCalls: number;
  /** The most projectile bodies it draws at once; further bodies fall back to the generic bolt. */
  readonly bodiesMax: number;
  /** A cue, not a skill: it has no ability set in sets. */
  readonly cue?: boolean;
}

/** The most draw calls one skill's layers cost (`23` §2). */
export const SKILL_FX_LAYERS_MAX = 6;

/** Every layered normal skill's data, one record each. */
export const SKILL_FX_DEFS: readonly SkillFxDef[] = [
  { skillId: "ember_mote", colour: "fire", ramp: "fire", drawCalls: 5, bodiesMax: 8 },
  { skillId: "cinder_bolt", colour: "fire", ramp: "fire", drawCalls: 5, bodiesMax: 8 },
  { skillId: "frost_shard", colour: "water", ramp: "ice", drawCalls: 5, bodiesMax: 8 },
  { skillId: "voltaic_arc", colour: "lightning", ramp: "lightning", drawCalls: 3, bodiesMax: 0 },
  { skillId: "thunderfall", colour: "lightning", ramp: "lightning", drawCalls: 4, bodiesMax: 0 },
  { skillId: "flame_nova", colour: "fire", ramp: "fire", drawCalls: 3, bodiesMax: 0 },
  { skillId: "creeping_blight", colour: "poison", ramp: "poison", drawCalls: 5, bodiesMax: 8 },
  { skillId: "inferno_maelstrom", colour: "fire", ramp: "fire", drawCalls: 3, bodiesMax: 0 },
  { skillId: "glacial_bloom", colour: "water", ramp: "ice", drawCalls: 4, bodiesMax: 0 },
  {
    skillId: "mage_blink",
    colour: "lightning",
    ramp: "lightning",
    drawCalls: 4,
    bodiesMax: 0,
    cue: true,
  },
  {
    skillId: "star_fall",
    colour: "lightning",
    ramp: "star",
    drawCalls: 4,
    bodiesMax: 0,
    cue: true,
  },
];

const BY_SKILL = new Map<string, number>();
SKILL_FX_DEFS.forEach((def, i) => BY_SKILL.set(def.skillId, i));

/** The index in {@link SKILL_FX_DEFS} of the layered effect of `skillId`, or `-1`. */
export function skillFxIndex(skillId: string): number {
  return BY_SKILL.get(skillId) ?? -1;
}
