/**
 * `render/effects/max-variants` — which shape and skill a max-level look belongs to (D-652). L4,
 * headless, no imports, so `looks`, `shapes` and `sets` can all read it without a cycle.
 *
 * A skill at its maximum level draws its own `<shape>_max` look from a set `<skillId>_max`
 * (`sets`, `variantOf`): the base look grown, with a golden accent layer. Selecting it is a table
 * lookup at the effect's spawn (`vfxSetIndex`), never a branch on the skill id.
 */

/** Max shape key → the shape it grows from. */
export const MAX_SHAPE_OF = {
  needle_max: "needle",
  arrow_rain_max: "arrow_rain",
  crescent_max: "crescent",
  multi_crescent_max: "multi_crescent",
  ground_crescent_max: "ground_crescent",
  spin_disc_max: "spin_disc",
  line_spikes_max: "line_spikes",
  smoke_bolt_max: "smoke_bolt",
  spin_shard_max: "spin_shard",
  spore_tendril_max: "spore_tendril",
} as const;

export type MaxShapeKey = keyof typeof MAX_SHAPE_OF;

/** The suffix of a max set's skill id. */
export const MAX_SKILL_SUFFIX = "_max";

/** The skills with a max-level look, and the shape that look draws. */
export const MAX_SKILLS: Readonly<Record<string, MaxShapeKey>> = {
  swiftshot: "needle_max",
  skyfall_volley: "arrow_rain_max",
  cleave: "crescent_max",
  thornstorm_flurry: "multi_crescent_max",
  cleaving_wave: "ground_crescent_max",
  wheeling_blade: "spin_disc_max",
  thornline_eruption: "line_spikes_max",
  cinder_bolt: "smoke_bolt_max",
  frost_shard: "spin_shard_max",
  creeping_blight: "spore_tendril_max",
};
