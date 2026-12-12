/**
 * `sim/loot/sources` — what each source drops (`R-23.9`, `R-23.18`): kill, boss and round
 * clear. Every draw is from `STREAM_GEAR` (`R-23.13`) except the Lodestone and Mending Sigil
 * rolls, which take one `STREAM_FIND` draw each (`R-23.33`). The sources take a structural
 * {@link LootWorld} so this module imports nothing above `sim`'s leaves.
 *
 * Draw order within one source follows the order the rule table lists its columns, and each
 * pickup draws its scatter angle (round-clear drops only, `R-23.12`) right after the draws
 * that decide it.
 */

import type { EventSink } from "@/core/contracts";
import type { ClassId, GearRarity } from "@/content/keys";
import { sinCosOf, type SinCos } from "@/core/math";
import {
  ELITE_GEAR_CHANCE,
  ELITE_SHARDS,
  FINAL_BOSS_CORES,
  FINAL_BOSS_GEAR_COUNT,
  GOLD_DIFFICULTY_MULT,
  GOLD_ELITE,
  GOLD_FINAL_BOSS,
  GOLD_GUARDIAN,
  GOLD_KILL_AMOUNT_HEAVY,
  GOLD_KILL_AMOUNT_LIGHT,
  GOLD_KILL_CHANCE,
  GOLD_ROUND_BASE,
  GOLD_ROUND_STEP,
  GOLD_TREASURE_IMP,
  GUARDIAN_CORES,
  GUARDIAN_GEAR_COUNT,
  LODESTONE_CHANCE,
  LOOT_GEAR_CHANCE_MULT,
  LOOT_QTY_MULT,
  LOOT_SCATTER_RADIUS_M,
  ROUND_CORE_CHANCE_BASE,
  ROUND_CORE_CHANCE_MAX,
  ROUND_CORE_CHANCE_STEP,
  ROUND_GEAR_CHANCE,
  ROUND_SHARDS_BASE,
  ROUND_SHARDS_EVERY,
  SIGIL_FINAL_BOSS_CHANCE,
  SIGIL_GUARDIAN_CHANCE,
} from "@/content/gear";
import { loadRegion } from "@/content/maps";
import { enemySolidsFor, groundFor, sampleGroundHeight, slideXZ, type SlideOut } from "../world";
import { acquireGear, announceGear, discardGear, spawnGold, spawnMaterial } from "./pickups";
import { rollGearInto, type GearRng } from "./rolls";
import type { LootState, OrbMagnet } from "./types";

/** Scratch for `sinCosOf`, written and read inside one call (`R-16.6`'s platform-safe set). */
const trig: SinCos = { sin: 0, cos: 0 };

type Setting = "easy" | "normal" | "hard";

/** Where a drop lands: set by {@link settle}, read right after. */
const spot: SlideOut & { y: number } = { x: 0, z: 0, y: 0 };

/** The capsule a pickup stands for when it slides off an obstacle: a small, short one. */
const DROP_RADIUS_M = 0.3;
const DROP_HEIGHT_M = 0.6;

/**
 * D-651 / `R-23.12` — place a drop meant for (`toX`,`toZ`), sliding from (`fromX`,`fromZ`) so it
 * never ends inside an obstacle or outside the arena, and lift it onto the walkable surface
 * (platform or ramp) under it. Writes {@link spot}. Without a loaded region (a bare fixture)
 * the drop lands as asked, on the floor.
 */
function settle(world: LootWorld, fromX: number, fromZ: number, toX: number, toZ: number): void {
  spot.x = toX;
  spot.z = toZ;
  spot.y = 0;
  const id = world.stage?.regionId;
  const region = id === undefined ? undefined : loadRegion(id as Parameters<typeof loadRegion>[0]);
  if (region === undefined) return;
  slideXZ(
    enemySolidsFor(region),
    region.bounds,
    fromX,
    fromZ,
    toX,
    toZ,
    DROP_RADIUS_M,
    DROP_HEIGHT_M,
    spot,
  );
  spot.y = sampleGroundHeight(groundFor(region), spot.x, spot.z);
}

/** What the sources read of the `World`; `World` satisfies it structurally. */
export interface LootWorld {
  readonly tick: number;
  readonly loot: LootState;
  readonly rng: { readonly STREAM_GEAR: GearRng; readonly STREAM_FIND: GearRng };
  readonly playerClass: { readonly classId: ClassId } | null;
  readonly difficultySetting: Setting;
  /** The loaded region, for placing a drop on walkable ground (D-651); absent in a bare fixture. */
  readonly stage?: { readonly regionId: string };
  readonly round: { readonly roundIndex: number };
  readonly progression: {
    readonly playerX: number;
    readonly playerZ: number;
    /** The run's orbs (XP orbs and heal globes), for `R-23.30`'s vacuum. */
    readonly orbs: readonly OrbMagnet[];
    /** `R-1.21` — the run's challenge reward multiplier, 1 with no challenge; required, so no caller pays ×1 by omission. */
    readonly challenge: { readonly rewardMult: number };
    /** `R-1.21` — the unpaid fraction of a gold unit carried between gold drops. */
    goldRewardRemainder: number;
  };
}

type Emit = Pick<EventSink, "emit">;

/** `R-23.18` — scale a gold amount by difficulty, floor, minimum 1. */
function goldAmount(base: number, setting: Setting): number {
  const scaled = Math.floor(base * GOLD_DIFFICULTY_MULT[setting]);
  return scaled < 1 ? 1 : scaled;
}

/** `R-23.9` — scale a material quantity by difficulty, floored. */
function quantity(base: number, setting: Setting): number {
  return Math.floor(base * LOOT_QTY_MULT[setting]);
}

/** `R-23.9` — a gear chance after difficulty, clamped to 1. */
function gearChance(base: number, setting: Setting): number {
  const c = base * LOOT_GEAR_CHANCE_MULT[setting];
  return c > 1 ? 1 : c;
}

/** Roll and spawn one item at (`x`,`z`); `scatter` offsets it around the player (`R-23.12`). */
function dropGear(
  world: LootWorld,
  events: Emit,
  x: number,
  z: number,
  scatter: boolean,
  floor: GearRarity,
): void {
  const classId = world.playerClass?.classId;
  if (classId === undefined) return;
  const loot = world.loot;
  const slot = acquireGear(loot, world.progression.orbs, world.tick, events);
  if (slot === null) return;
  const rng = world.rng.STREAM_GEAR;
  if (
    !rollGearInto(
      slot,
      rng,
      classId,
      world.round.roundIndex,
      world.difficultySetting,
      floor,
      loot.affixScratch,
    )
  ) {
    discardGear(loot, slot);
    return;
  }
  let px = x;
  let pz = z;
  if (scatter) {
    const angle = 2 * Math.PI * rng.nextFloat();
    sinCosOf(angle, trig);
    px += LOOT_SCATTER_RADIUS_M * trig.cos;
    pz += LOOT_SCATTER_RADIUS_M * trig.sin;
  }
  settle(world, x, z, px, pz);
  announceGear(loot, slot, spot.x, spot.z, world.tick, events, spot.y);
}

function dropMaterial(
  world: LootWorld,
  events: Emit,
  kind: "ember_shard" | "aether_core" | "lodestone" | "mending_sigil",
  qty: number,
  x: number,
  z: number,
  scatter: boolean,
): void {
  if (qty <= 0) return;
  let px = x;
  let pz = z;
  if (scatter) {
    const angle = 2 * Math.PI * world.rng.STREAM_GEAR.nextFloat();
    sinCosOf(angle, trig);
    px += LOOT_SCATTER_RADIUS_M * trig.cos;
    pz += LOOT_SCATTER_RADIUS_M * trig.sin;
  }
  settle(world, x, z, px, pz);
  spawnMaterial(
    world.loot,
    world.progression.orbs,
    kind,
    qty,
    spot.x,
    spot.z,
    world.tick,
    events,
    spot.y,
  );
}

function dropGold(
  world: LootWorld,
  events: Emit,
  amount: number,
  x: number,
  z: number,
  scatter: boolean,
): void {
  let px = x;
  let pz = z;
  if (scatter) {
    const angle = 2 * Math.PI * world.rng.STREAM_GEAR.nextFloat();
    sinCosOf(angle, trig);
    px += LOOT_SCATTER_RADIUS_M * trig.cos;
    pz += LOOT_SCATTER_RADIUS_M * trig.sin;
  }
  // `R-1.21`: a challenge's reward multiplier scales the drop; the whole part is paid and the
  // fraction carried to the next drop, so the run's gold is the multiple over the run. At 1 the
  // drop is as given and the carry is never touched.
  const progression = world.progression;
  const mult = progression.challenge.rewardMult;
  let paid = amount;
  if (mult !== 1) {
    const owed = amount * mult + progression.goldRewardRemainder;
    paid = Math.floor(owed);
    progression.goldRewardRemainder = owed - paid;
  }
  settle(world, x, z, px, pz);
  spawnGold(world.loot, world.progression.orbs, paid, spot.x, spot.z, world.tick, events, spot.y);
}

/**
 * `R-23.18`, `R-23.9` — an enemy death at (`x`,`z`). `tier` is the dying unit's tier row
 * (`R-9.1`); `treasureImp` marks the Gilded Imp, which pays its fixed gold in place of the
 * normal-death roll (`R-23.18`).
 */
export function dropKillLoot(
  world: LootWorld,
  events: Emit,
  tier: string,
  treasureImp: boolean,
  x: number,
  z: number,
): void {
  const setting = world.difficultySetting;
  const rng = world.rng.STREAM_GEAR;
  if (treasureImp) {
    dropGold(world, events, goldAmount(GOLD_TREASURE_IMP, setting), x, z, false);
    return;
  }
  switch (tier) {
    case "basic":
    case "fast":
    case "tank":
    case "ranged":
    case "explosive":
      if (rng.nextFloat() < GOLD_KILL_CHANCE) {
        const base =
          tier === "basic" || tier === "fast" ? GOLD_KILL_AMOUNT_LIGHT : GOLD_KILL_AMOUNT_HEAVY;
        dropGold(world, events, goldAmount(base, setting), x, z, false);
      }
      return;
    case "elite":
      dropGold(world, events, goldAmount(GOLD_ELITE, setting), x, z, false);
      if (rng.nextFloat() < gearChance(ELITE_GEAR_CHANCE, setting)) {
        dropGear(world, events, x, z, false, "common");
      }
      dropMaterial(world, events, "ember_shard", quantity(ELITE_SHARDS, setting), x, z, false);
      // R-23.29, R-23.33: the Lodestone rolls last, on STREAM_FIND, scaled like a gear chance.
      if (world.rng.STREAM_FIND.nextFloat() < gearChance(LODESTONE_CHANCE, setting)) {
        dropMaterial(world, events, "lodestone", 1, x, z, false);
      }
      return;
    default:
      return;
  }
}

/**
 * `R-23.9`, `R-23.18` — a boss death at (`x`,`z`): `final` is the final boss, otherwise a
 * Guardian or a Survival boss.
 */
export function dropBossLoot(
  world: LootWorld,
  events: Emit,
  final: boolean,
  x: number,
  z: number,
): void {
  const setting = world.difficultySetting;
  dropGold(
    world,
    events,
    goldAmount(final ? GOLD_FINAL_BOSS : GOLD_GUARDIAN, setting),
    x,
    z,
    false,
  );
  const count = final ? FINAL_BOSS_GEAR_COUNT : GUARDIAN_GEAR_COUNT;
  const floor: GearRarity = final ? "epic" : "rare";
  for (let i = 0; i < count; i += 1) dropGear(world, events, x, z, false, floor);
  dropMaterial(
    world,
    events,
    "aether_core",
    quantity(final ? FINAL_BOSS_CORES : GUARDIAN_CORES, setting),
    x,
    z,
    false,
  );
  // R-23.31, R-23.33: the Mending Sigil rolls last, on STREAM_FIND, at its boss's chance, with
  // no difficulty multiplier.
  const sigilChance = final ? SIGIL_FINAL_BOSS_CHANCE : SIGIL_GUARDIAN_CHANCE;
  if (world.rng.STREAM_FIND.nextFloat() < sigilChance) {
    dropMaterial(world, events, "mending_sigil", 1, x, z, false);
  }
}

/**
 * One Lodestone (`R-23.29`) or Mending Sigil (`R-23.31`) at (`x`,`z`), as its source spawns it,
 * with no roll: the dev admin's grant.
 */
export function dropOneFind(
  world: LootWorld,
  events: Emit,
  kind: "lodestone" | "mending_sigil",
  x: number,
  z: number,
): void {
  dropMaterial(world, events, kind, 1, x, z, false);
}

/**
 * `R-23.18`, `R-23.9` — a round clear: gold first, then the gear roll, the shards and the
 * core roll, each placed around the player (`R-23.12`).
 */
export function dropRoundClearLoot(world: LootWorld, events: Emit): void {
  const setting = world.difficultySetting;
  const rng = world.rng.STREAM_GEAR;
  const round = world.round.roundIndex;
  const { playerX, playerZ } = world.progression;
  dropGold(
    world,
    events,
    goldAmount(GOLD_ROUND_BASE + GOLD_ROUND_STEP * round, setting),
    playerX,
    playerZ,
    true,
  );
  if (rng.nextFloat() < gearChance(ROUND_GEAR_CHANCE, setting)) {
    dropGear(world, events, playerX, playerZ, true, "common");
  }
  dropMaterial(
    world,
    events,
    "ember_shard",
    quantity(ROUND_SHARDS_BASE + Math.floor(round / ROUND_SHARDS_EVERY), setting),
    playerX,
    playerZ,
    true,
  );
  const coreChance = Math.min(
    ROUND_CORE_CHANCE_BASE + ROUND_CORE_CHANCE_STEP * round,
    ROUND_CORE_CHANCE_MAX,
  );
  if (rng.nextFloat() < coreChance) {
    dropMaterial(world, events, "aether_core", quantity(1, setting), playerX, playerZ, true);
  }
}
