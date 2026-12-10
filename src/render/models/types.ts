/**
 * `render/models/types` — the procedural model-recipe shapes (`09` §11.11, `16` §12).
 *
 * One {@link ModelRecipe} per mesh-kind lane: a list of primitive parts that the
 * builder merges into a single geometry. A recipe is plain data, so adding a model is
 * one recipe file plus one registry line (`10` §8 R20) and never an edit to the
 * renderer. Presentation only: nothing here reaches the simulation (R-2.12).
 *
 * The lane value is `core/contracts`' {@link MeshKindId}, the one table `sim` writes
 * and `render` reads (`16` §12.1); this module declares no lane of its own.
 */

import type { MeshKindId } from "@/core/contracts";

/**
 * A colour token (`09` §10.8). The table that resolves a token to a colour lives in
 * `render/models/palette`, the only place a hex appears in code; a recipe names a token
 * and never a hex.
 */
export type PaletteToken =
  | "ink"
  | "sky_top"
  | "sky_mid"
  | "ridge"
  | "rim"
  | "sky_horizon"
  | "sun_warm"
  | "grass_light"
  | "grass_mid"
  | "grass_dark"
  | "grove_light"
  | "grove_mid"
  | "grove_dark"
  | "sanctum_light"
  | "sanctum_mid"
  | "sanctum_dark"
  | "ash_light"
  | "ash_mid"
  | "ash_dark"
  | "basalt_light"
  | "basalt_mid"
  | "basalt_dark"
  | "cinder_light"
  | "cinder_mid"
  | "cinder_dark"
  | "path_sand"
  | "flower_pink"
  | "hero_mage_robe"
  | "hero_mage_tunic"
  | "hero_mage_trim"
  | "hero_mage_fabric"
  | "hero_mage_hood"
  | "hero_warrior_tabard"
  | "hero_warrior_trim"
  | "hero_warrior_plate"
  | "hero_warrior_skin"
  | "hero_warrior_steel"
  | "hero_archer_cloak"
  | "hero_archer_leather"
  | "hero_archer_copper"
  | "hero_archer_hair"
  | "hero_archer_slate"
  | "flower_gold"
  | "flower_white"
  | "bark"
  | "leaf_light"
  | "leaf_dark"
  | "stone"
  | "ember_body"
  | "ember_flame"
  | "ember_cream"
  | "aqua_body"
  | "aqua_fin"
  | "aqua_pale"
  | "thorn_body"
  | "thorn_shell"
  | "thorn_belly"
  | "demon_imp"
  | "demon_fast"
  | "demon_tank"
  | "demon_ranged"
  | "demon_blast"
  | "demon_horn"
  | "demon_glow"
  | "demon_dark"
  | "demon_pale"
  | "demon_fast_dark"
  | "demon_ranged_dark"
  | "demon_gold_dark"
  | "demon_storm"
  | "elite_gold"
  | "boss_main"
  | "boss_dark"
  | "boss_glow"
  | "boss_bark"
  | "boss_moss"
  | "boss_heart"
  | "tint_imp_gold"
  | "orb_xp"
  | "orb_heal"
  | "drop.common"
  | "drop.rare"
  | "drop.epic"
  | "drop.ultimate"
  | "drop.shard"
  | "drop.core"
  | "gold.small"
  | "gold.medium"
  | "gold.large"
  | "fire"
  | "water"
  | "lightning"
  | "earth"
  | "shadow"
  | "physical"
  | "warning"
  | "hp_red"
  | "hp_light"
  | "plum_900"
  | "plum_700"
  | "plum_500"
  | "ink_soft"
  | "ink_faint"
  | "on_dark_soft"
  | "focus_green"
  | "status_burn"
  | "status_slow"
  | "status_shock"
  | "status_poison"
  | "status_freeze"
  | "status_vulnerability"
  | "status_stun";

/** The primitive a part is built from (`09` §11.11). */
export type ModelShape =
  | "sphere"
  | "box"
  | "cylinder"
  | "cone"
  | "capsule"
  | "torus"
  | "octahedron"
  | "icosahedron"
  | "wedge";

/**
 * The joint names of the model standard (`R-27.2`, `23` §4). A part naming none belongs to
 * the implicit `torso`.
 */
export type JointName = "head" | "arm_l" | "arm_r" | "leg_l" | "leg_r" | "tail";

/** Three metres or three degrees, in X, Y, Z order. */
export type ModelVec3 = readonly [number, number, number];

/** One primitive in a recipe. */
export interface ModelPart {
  readonly shape: ModelShape;
  /** Extents in metres. */
  readonly size: ModelVec3;
  /** Offset from the model's pivot (the feet centre), in metres. */
  readonly offset: ModelVec3;
  /** Rotation in degrees, applied before the offset. */
  readonly rotationDeg?: ModelVec3;
  /** Written to the vertex-colour attribute as a linear-light colour. */
  readonly color: PaletteToken;
  /** Radial segments; the class budget's default when absent. */
  readonly segments?: number;
  /** A small accent the coarse level leaves out (`13` §7.5); absent is part of both levels. */
  readonly detail?: boolean;
  /** The joint this part moves with (`R-27.2`); absent is the torso, which has no joint of its own. */
  readonly joint?: JointName;
}

/** One declared joint of a recipe (`R-27.2`, `R-27.3`). */
export interface JointSpec {
  /** The point the joint turns about, metres from the feet-centre pivot. */
  readonly pivot: ModelVec3;
  /** Multiplier on the joint's `R-27.3` amplitudes; absent is 1, at most `MODEL_JOINT_AMP_MAX`. */
  readonly amp?: number;
}

/** Which outline a kind draws (`09` §10.9): none, the unit width, or the thicker boss width. */
export type ModelOutline = "none" | "unit" | "boss";

/** The recipe's multipliers for the procedural animation of `09` §10.10. */
export interface ModelAnim {
  /** Idle bob frequency, Hz. */
  readonly bobHz: number;
  /** Walk squash-and-stretch multiplier. */
  readonly squash: number;
  /** Walk cycles per metre travelled. */
  readonly cyclesPerM: number;
  /** Lean-into-heading multiplier. */
  readonly lean: number;
  /** Side-to-side walk roll multiplier (`09` §10.10 waddle row). */
  readonly waddle: number;
}

/** One model: the parts that merge into one geometry, drawn for one mesh-kind lane. */
export interface ModelRecipe {
  /** The snapshot lane this recipe draws (`16` §12.1). */
  readonly meshKind: MeshKindId;
  /** The roster `objectId` (`16` §4). */
  readonly id: string;
  /** The parts, merged into one geometry. */
  readonly parts: readonly ModelPart[];
  readonly outline: ModelOutline;
  readonly anim: ModelAnim;
  /** The recipe's joints (`R-27.2`); absent is a rigid model. */
  readonly joints?: Readonly<Partial<Record<JointName, JointSpec>>>;
}
