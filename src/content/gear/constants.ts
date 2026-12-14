/**
 * `content/gear/constants` — the rulebook constants of `01` §22 (the budget weights, the
 * permanent-build clamps) and §23 (gear, loot, gold). Each is declared once, here.
 */

import type { GearRarity, GearSlot } from "@/content/keys";
import type { BuildStatKey } from "./types";

type ByRarity = Readonly<Record<GearRarity, number>>;
type BySetting = Readonly<Record<"easy" | "normal" | "hard", number>>;

/** `R-22.5` — one budget point of each stat key, in the stat's own unit. */
export const BP_WEIGHT: Readonly<Record<BuildStatKey, number>> = {
  damagePct: 0.01,
  maxHealthPct: 0.015,
  maxHealthFlat: 2,
  moveSpeedPct: 0.005,
  critChance: 0.004,
  critMultiplier: 0.02,
  basicAttackDamagePct: 0.015,
  basicAttackSpeedPct: 0.0075,
  skillCooldownPct: 0.006,
  areaDamagePct: 0.012,
  elementPct: 0.015,
  damageReduction: 0.003,
  healthRegenPerSecond: 0.1,
  pickupRadiusPct: 0.02,
  evadeChance: 0.003,
  dashRechargePct: 0.008,
};

/** `R-22.8` — the lower clamp of a stat's summed `pct` entries. */
export const PERMANENT_BUILD_PCT_MIN = -0.5;
/** `R-22.8` — the upper clamp of a stat's summed `pct` entries. */
export const PERMANENT_BUILD_PCT_MAX = 1.0;
/** `R-22.8` — the upper clamp of a chance key's summed entries (lower is 0). */
export const PERMANENT_BUILD_CHANCE_MAX = 0.3;

/** `R-23.4` — affixes per rarity. */
export const GEAR_AFFIX_COUNT: ByRarity = { common: 1, rare: 2, epic: 3, ultimate: 4 };
/** `R-23.4` — budget points per rarity. */
export const GEAR_RARITY_BP: ByRarity = { common: 6, rare: 10, epic: 15, ultimate: 22 };
/** `R-23.4` — slot multiplier on the budget: weapon, robe, every other slot. */
export const GEAR_SLOT_MULT: Readonly<Record<GearSlot, number>> = {
  weapon: 1.5,
  hat: 1.0,
  top: 1.0,
  pants: 1.0,
  robe: 2.0,
  gloves: 1.0,
  earring: 1.0,
  necklace: 1.0,
};
/** `R-23.4` — budget growth per upgrade level. */
export const GEAR_UPGRADE_BP_PCT = 0.08;
/** `R-23.4` — the implicit's share of the budget. */
export const GEAR_IMPLICIT_SHARE = 0.4;
/** `R-23.5` — the lowest affix roll quality. */
export const GEAR_AFFIX_ROLL_MIN = 0.8;
/** `R-23.6` — the highest upgrade level per rarity. */
export const GEAR_UPGRADE_MAX: ByRarity = { common: 10, rare: 10, epic: 10, ultimate: 10 };
/** `R-23.6` — Ember Shards: base. */
export const UPGRADE_SHARD_BASE = 3;
/** `R-23.6` — Ember Shards: per level. */
export const UPGRADE_SHARD_STEP = 2;
/** `R-23.6` — the level from which an upgrade costs Aether Cores. */
export const UPGRADE_CORE_FROM_LEVEL = 5;
/** `R-23.6` — gold: base. */
export const GOLD_UPGRADE_BASE = 14;
/** `R-23.6` — the gold multiplier per rarity (upgrades and rerolls). */
export const GEAR_RARITY_COST_MULT: ByRarity = { common: 1, rare: 1.5, epic: 2, ultimate: 3 };
/** `R-23.7` — shards returned by salvaging an item of each rarity. */
export const GEAR_SALVAGE_SHARDS: ByRarity = { common: 2, rare: 5, epic: 10, ultimate: 20 };
/** `R-23.7` — cores returned by salvaging an item of each rarity. */
export const GEAR_SALVAGE_CORES: ByRarity = { common: 0, rare: 0, epic: 1, ultimate: 3 };
/** `R-23.7` — the share of upgrade materials refunded. */
export const SALVAGE_UPGRADE_REFUND_PCT = 0.5;
/** `R-23.7` — the share of the gold spent that is refunded. */
export const SALVAGE_GOLD_REFUND_PCT = 0.25;
/** `R-23.8` — the unequipped-item capacity. */
export const INVENTORY_CAPACITY = 60;
/** `R-23.8` — the cap of one material count. */
export const MATERIAL_STACK_MAX = 99999;

/** `R-23.9` — chance of a round-clear item. */
export const ROUND_GEAR_CHANCE = 0.3;
/** `R-23.9` — round-clear shards, base. */
export const ROUND_SHARDS_BASE = 2;
/** `R-23.9` — one more shard every this many rounds. */
export const ROUND_SHARDS_EVERY = 2;
/** `R-23.9` — round-clear core chance: base, step per round, max. */
export const ROUND_CORE_CHANCE_BASE = 0.04;
export const ROUND_CORE_CHANCE_STEP = 0.01;
export const ROUND_CORE_CHANCE_MAX = 0.25;
/** `R-23.9` — elite death: item chance and shards. */
export const ELITE_GEAR_CHANCE = 0.08;
export const ELITE_SHARDS = 1;
/** `R-23.9` — Guardian or Survival boss: items and cores. */
export const GUARDIAN_GEAR_COUNT = 1;
export const GUARDIAN_CORES = 1;
/** `R-23.9` — final boss: items and cores. */
export const FINAL_BOSS_GEAR_COUNT = 2;
export const FINAL_BOSS_CORES = 3;
/** `R-23.9` — the multiplier on each gear chance, by difficulty setting. */
export const LOOT_GEAR_CHANCE_MULT: BySetting = { easy: 0.8, normal: 1.0, hard: 1.25 };
/** `R-23.9` — the multiplier on each material quantity, by difficulty setting. */
export const LOOT_QTY_MULT: BySetting = { easy: 0.75, normal: 1.0, hard: 1.5 };
/** `R-23.10` — the base rarity weights. */
export const GEAR_RARITY_WEIGHT: ByRarity = { common: 60, rare: 28, epic: 10, ultimate: 2 };
/** `R-23.10` — non-common weight growth per round past the first. */
export const GEAR_RARITY_ROUND_STEP = 0.04;
/** `R-23.10` — the cap of that growth factor. */
export const GEAR_RARITY_ROUND_MULT_MAX = 2.0;
/** `R-23.10` — the non-common weight multiplier by difficulty setting. */
export const GEAR_RARITY_DIFFICULTY_MULT: BySetting = { easy: 0.8, normal: 1.0, hard: 1.4 };
/** `R-23.12` — the round-clear scatter radius, metres. */
export const LOOT_SCATTER_RADIUS_M = 1.5;
/** `R-23.12` — the live loot-pickup cap. */
export const LOOT_PICKUP_LIVE_MAX = 24;

/** `R-23.22` — the gold balance cap. */
export const GOLD_BALANCE_MAX = 9_999_999;
/** `R-23.22` — chance a normal kill drops gold. */
export const GOLD_KILL_CHANCE = 0.2;
/** `R-23.22` — kill gold for the basic and fast tiers. */
export const GOLD_KILL_AMOUNT_LIGHT = 1;
/** `R-23.22` — kill gold for the tank, ranged and explosive tiers. */
export const GOLD_KILL_AMOUNT_HEAVY = 2;
export const GOLD_TREASURE_IMP = 30;
export const GOLD_ELITE = 8;
export const GOLD_GUARDIAN = 60;
export const GOLD_FINAL_BOSS = 150;
export const GOLD_ROUND_BASE = 10;
export const GOLD_ROUND_STEP = 4;
/** `R-23.22` — the gold multiplier by difficulty setting. */
export const GOLD_DIFFICULTY_MULT: BySetting = { easy: 0.8, normal: 1.0, hard: 1.4 };
/** `R-23.22` — gold pickups within this distance merge, metres. */
export const GOLD_MERGE_RADIUS_M = 1.0;
/** `R-23.22` — the live gold-pickup cap. */
export const GOLD_PICKUP_LIVE_MAX = 48;
/** `R-23.22` — reroll gold: base. */
export const GOLD_REROLL_BASE = 150;
/** `R-23.22` — the reroll price stops doubling after this many rerolls. */
export const GOLD_REROLL_DOUBLINGS_MAX = 4;
/** `R-23.22` — Ember Shards per reroll. */
export const REROLL_SHARDS = 5;
/** `R-23.21` — the runs-to-max target and its band. */
export const GOLD_RUNS_TO_MAX_TARGET = 30;
export const GOLD_RUNS_TO_MAX_MIN = 22;
export const GOLD_RUNS_TO_MAX_MAX = 39;
/** `R-23.34` — the fewest victories the economy medians of R-22.22 and R-23.21 are read over. */
export const ECONOMY_MIN_VICTORIES = 15;
/** `R-23.23` — the modelled kills per run and mean kill amount. */
export const GOLD_MODEL_KILLS = 1000;
export const GOLD_MODEL_KILL_AMOUNT_MEAN = 1.3;

/** `R-23.24` — the first level whose attempt can fail; attempts below it always succeed. */
export const GEAR_UPGRADE_RISK_FROM = 5;
/**
 * `R-23.24` — the outcome weights, in percent, of the attempt from level
 * `GEAR_UPGRADE_RISK_FROM + i`: success, fail with no change, back to +0, break. Each row sums
 * to 100.
 */
export const GEAR_UPGRADE_ODDS: readonly (readonly [number, number, number, number])[] = [
  [75, 22, 2, 1],
  [65, 28, 5, 2],
  [55, 33, 8, 4],
  [45, 37, 12, 6],
  [35, 40, 16, 9],
  // `R-23.35` — the awakened attempts, from +10 up to +21.
  [34, 46, 10, 10],
  [33, 47, 10, 10],
  [32, 48, 10, 10],
  [31, 49, 10, 10],
  [30, 50, 10, 10],
  [30, 50, 10, 10],
  [28, 52, 10, 10],
  [28, 52, 10, 10],
  [26, 54, 10, 10],
  [26, 54, 10, 10],
  [24, 56, 10, 10],
  [24, 56, 10, 10],
];
/** `R-23.24`, `R-23.35` — the budget multiplier at level `GEAR_UPGRADE_RISK_FROM + 1 + i` (`R-23.4`). */
export const GEAR_UPGRADE_RISK_MULT: readonly number[] = [
  1.52, 1.64, 1.76, 1.92, 2.1, 2.15, 2.2, 2.25, 2.3, 2.35, 2.4, 2.45, 2.5, 2.55, 2.6, 2.65, 2.7,
];

/** `R-23.35` — the level cap at each awakening, ★0 to ★3; ★0's is `GEAR_UPGRADE_MAX`. */
export const GEAR_AWAKEN_CAPS: readonly number[] = [10, 14, 18, 22];
/** `R-23.35` — the most awakenings an item can hold. */
export const GEAR_AWAKEN_MAX = 3;
/**
 * `R-23.35` — the cost of awakening from ★`i` to ★`i + 1` (index `i`). Gold is multiplied by the
 * item's `GEAR_RARITY_COST_MULT`.
 */
export const GEAR_AWAKEN_COST: readonly {
  readonly ember_shard: number;
  readonly aether_core: number;
  readonly gold: number;
}[] = [
  { ember_shard: 60, aether_core: 12, gold: 2500 },
  { ember_shard: 120, aether_core: 24, gold: 6000 },
  { ember_shard: 200, aether_core: 40, gold: 12000 },
];
/**
 * `R-23.37` — the seals awakening from ★`i` to ★`i + 1` also costs (index `i`): ★1 → ★2 takes
 * Warden Seals and ★2 → ★3 takes Hardened Seals, so the top of the ladder asks for harder
 * victories and not only more gold. Not multiplied by rarity.
 */
export const GEAR_AWAKEN_SEALS: readonly {
  readonly warden: number;
  readonly hardened: number;
}[] = [
  { warden: 0, hardened: 0 },
  { warden: 8, hardened: 0 },
  { warden: 0, hardened: 5 },
];
/** `R-23.37` — the Warden Seals a Normal or Hard victory pays before its Guardians. */
export const WARDEN_SEALS_PER_VICTORY = 1;
/** `R-23.37` — the Hardened Seals a Hard victory pays before its challenge's own. */
export const HARDENED_SEALS_PER_HARD_VICTORY = 1;
/** `R-23.27` — the Mending Sigils one repair consumes. */
export const REPAIR_SIGILS = 1;

/** `R-23.29` — chance an elite death drops a Lodestone, before the gear-chance multiplier. */
export const LODESTONE_CHANCE = 0.04;
/** `R-23.30` — how fast a vacuumed pickup flies to the player, metres per second. */
export const LODESTONE_PULL_SPEED_MPS = 30;
/** `R-23.31` — chance the final boss drops a Mending Sigil. */
export const SIGIL_FINAL_BOSS_CHANCE = 0.08;
/** `R-23.31` — chance a Guardian or a Survival boss drops a Mending Sigil. */
export const SIGIL_GUARDIAN_CHANCE = 0.02;

/** `R-23.40` — the highest glyph level; fusing stops here. */
export const GLYPH_LEVEL_MAX = 5;
/** `R-23.40` — budget points a glyph's main trait gives per level. */
export const GLYPH_BP_PER_LEVEL = 1.5;
/** `R-23.40` — budget points a glyph's sub-trait gives, at any level. */
export const GLYPH_SUB_BP = 1;
/** `R-23.40` — the most budget points one trait may take from one weapon's glyphs. */
export const GLYPH_TRAIT_CAP_BP = 9;
/** `R-23.40` — sockets on a weapon at ★0; each awakening adds one. */
export const GLYPH_SOCKETS_BASE = 1;
/** `R-23.41` — glyphs each boss defeated pays on Normal or Hard, at settle, on any outcome. */
export const GLYPHS_PER_BOSS = 1;
/** `R-23.41` — the most loose glyphs the inventory holds; the settle dissolves the rest. */
export const GLYPH_CAPACITY = 40;
/** `R-23.41` — the ink fusing two glyphs of level `i + 1` costs (index `i`). */
export const GLYPH_FUSE_INK: readonly number[] = [4, 8, 16, 32];
/** `R-23.41` — the ink one sub-trait reroll costs. */
export const GLYPH_REROLL_INK = 6;
/** `R-23.41` — the ink a dissolved glyph returns per level. */
export const GLYPH_DISSOLVE_INK = 2;
/** `R-23.41` — the ink salvaging an item returns, by rarity. */
export const GEAR_SALVAGE_INK: ByRarity = { common: 1, rare: 2, epic: 4, ultimate: 8 };
/**
 * `R-23.43` — the Normal or Hard victories with a weapon base equipped that reach mastery rank
 * `i + 1` (index `i`). Each rank reached pays one signature glyph at that rank's level.
 */
export const MASTERY_RANK_VICTORIES: readonly number[] = [5, 15, 30, 50, 80];
