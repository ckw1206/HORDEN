/**
 * `sim/loot` — the run's loot (`R-23.9`–`R-23.14`, `R-23.18`, `R-23.19`, L2): the pooled
 * pickups, the gear draw, the sources and the run ledger.
 */

export { createLootState, createLootPickup, MAX_AFFIXES } from "./types";
export type { LootLedgerState, LootPickup, LootState, MagnetState, OrbMagnet } from "./types";
export { rollGearInto, rollRarity } from "./rolls";
export type { GearRng } from "./rolls";
export { collectAllLoot, collectLootWhere, markVacuumed } from "./pickups";
export { dropBossLoot, dropKillLoot, dropOneFind, dropRoundClearLoot } from "./sources";
export type { LootWorld } from "./sources";
export { lootLedgerSnapshot } from "./ledger";
