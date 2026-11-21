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
  // Lanes 7-16 give each P1.5 model its own lane (`16` §12.1); appended, never
  // renumbered, so lanes 0-6 keep their meaning.
  ENEMY_FAST: 7,
  ENEMY_TANK: 8,
  ENEMY_RANGED: 9,
  ENEMY_EXPLOSIVE: 10,
  ENEMY_TREASURE: 11,
  ELITE_STORMSHELL: 12,
  BOSS_FINAL: 13,
  PLAYER_AQUAFIN: 14,
  PLAYER_THORNBACK: 15,
  PROJECTILE_HOSTILE: 16,
  // Lanes 17-25 are the loot pickups (`R-23.12`, `R-24.7`, `R-24.9`): gear by rarity, the two
  // materials and gold by its current amount's tier. Appended, never renumbered.
  LOOT_GEAR_COMMON: 17,
  LOOT_GEAR_RARE: 18,
  LOOT_GEAR_EPIC: 19,
  LOOT_GEAR_ULTIMATE: 20,
  LOOT_EMBER_SHARD: 21,
  LOOT_AETHER_CORE: 22,
  GOLD_COIN: 23,
  GOLD_POUCH: 24,
  GOLD_HEAP: 25,
  // Lanes 26-27: the Lodestone (`R-23.29`) and the Mending Sigil (`R-23.31`). Appended.
  LOOT_LODESTONE: 26,
  LOOT_MENDING_SIGIL: 27,
} as const;

/** One defined mesh-kind lane value. */
export type MeshKindId = (typeof MESH_KIND)[keyof typeof MESH_KIND];
