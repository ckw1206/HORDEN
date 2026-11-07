/**
 * `core/contracts/mesh-kind` — the `meshKind` lane values of `RenderSnapshot.entities`
 * (`02` §9.1, `09` §3.1). `sim` writes the lane for each entity kind and `render`
 * picks a visual from it, so the numbers live here, below both (`AGENTS.md` §3):
 * one owner, imported downward by the producer and the consumer.
 *
 * Lane 0 is both the projectile and the fallback for an entity whose kind the
 * producer does not know, so a producer gap draws as the small "unspecified" mark
 * rather than as a different archetype.
 */

/** The mesh-kind lane values (`RenderSnapshot.entities`, lane 5). */
export const MESH_KIND = {
  /** Projectiles, and the fallback for an entity of unknown kind. */
  UNSPECIFIED_OR_PROJECTILE: 0,
  ENEMY_BASIC: 1,
  ENEMY_ELITE: 2,
  BOSS: 3,
  PLAYER: 4,
  XP_ORB: 5,
  HEAL_GLOBE: 6,
} as const;

/** One defined mesh-kind lane value. */
export type MeshKindId = (typeof MESH_KIND)[keyof typeof MESH_KIND];
