/**
 * `render/models/recipes/demons/dims` — the collider extents the demon recipes are
 * authored against (`16` §12 "Units").
 *
 * `w` is the collider's width `2 × radius` and `h` its full height. Each row names the
 * rule that owns its capsule: `R-11.2` for the archetypes, the elites and the bosses,
 * `R-19.7` for the Gilded Imp. Presentation only: no simulation code reads this table.
 *
 * Three rows are authored wider than the `R-11.2` row they cite, because the content
 * record the simulation collides with is wider (`16` §3.1: the mesh is never narrower
 * than the collider). `elite_stormshell` takes the `elite_alpha` capsule (its base is
 * unresolved, `16` §4.3), and the two bosses take their content records' radius.
 */

/** A collider's lateral width and full height, in metres. */
export interface Dims {
  readonly w: number;
  readonly h: number;
}

/** The extents per roster `objectId` (`16` §4). */
export const DEMON_DIMS = {
  basic_crawler: { w: 0.8, h: 1.2 }, // R-11.2
  fast_skitter: { w: 0.7, h: 1.0 }, // R-11.2
  tank_bulwark: { w: 1.1, h: 1.6 }, // R-11.2
  ranged_spitter: { w: 0.8, h: 1.3 }, // R-11.2
  explosive_bloom: { w: 0.9, h: 1.1 }, // R-11.2
  treasure_imp: { w: 0.7, h: 1.0 }, // R-19.7
  elite_alpha: { w: 1.2, h: 1.8 }, // R-11.2
  elite_stormshell: { w: 1.2, h: 1.8 }, // R-11.2, the elite_alpha capsule
  guardian_rootbeast: { w: 3.2, h: 3.4 }, // R-11.2 height, content radius
  finalboss_rootheart: { w: 4.0, h: 4.5 }, // R-11.2 height, content radius
} as const satisfies Record<string, Dims>;
