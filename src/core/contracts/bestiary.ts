/**
 * `core/contracts/bestiary` — the Bestiary's entries (D-667): which content id each published
 * `meshKind` lane stands for. A lane in a run's snapshot means that kind of enemy, elite or boss
 * is on the field, which is what "seen" means; the sim is not touched. Ordered as the codex
 * shows them.
 */

import { MESH_KIND, type MeshKindId } from "./mesh-kind";

/** One Bestiary entry: its content id, what it is, and the lane that marks it on the field. */
export interface BestiaryEntryRef {
  readonly id: string;
  readonly kind: "enemy" | "elite" | "boss";
  readonly lane: MeshKindId;
}

/** Every Bestiary entry, in display order (`EnemyDef` ids, then elites, then bosses). */
export const BESTIARY_ENTRIES: readonly BestiaryEntryRef[] = [
  { id: "basic_crawler", kind: "enemy", lane: MESH_KIND.ENEMY_BASIC },
  { id: "fast_skitter", kind: "enemy", lane: MESH_KIND.ENEMY_FAST },
  { id: "tank_bulwark", kind: "enemy", lane: MESH_KIND.ENEMY_TANK },
  { id: "ranged_spitter", kind: "enemy", lane: MESH_KIND.ENEMY_RANGED },
  { id: "explosive_bloom", kind: "enemy", lane: MESH_KIND.ENEMY_EXPLOSIVE },
  { id: "treasure_imp", kind: "enemy", lane: MESH_KIND.ENEMY_TREASURE },
  { id: "elite_alpha", kind: "elite", lane: MESH_KIND.ENEMY_ELITE },
  { id: "elite_stormshell", kind: "elite", lane: MESH_KIND.ELITE_STORMSHELL },
  { id: "guardian_rootbeast", kind: "boss", lane: MESH_KIND.BOSS },
  { id: "finalboss_rootheart", kind: "boss", lane: MESH_KIND.BOSS_FINAL },
];
