/**
 * `sim/loot/types` — the run's loot state (`R-23.12`, `R-23.14`, `R-23.19`): the pooled
 * pickups on the ground and the ledger of what has been collected.
 *
 * A pickup holds one item, one material kind with its quantity, or a gold amount. Its slot is
 * written field by field on spawn, so a reused slot carries nothing of its previous pickup.
 */

import type { LootKind, GearRarity } from "@/core/events";
import type { LootItemDrop } from "@/core/contracts";
import { Pool } from "../ecs/pools/pool";
import { AFFIXES, GOLD_PICKUP_LIVE_MAX, LOOT_PICKUP_LIVE_MAX } from "@/content/gear";

/** The most affixes an item carries (`R-23.4`: an Ultimate has four). */
export const MAX_AFFIXES = 4;

/** One live pickup (`R-23.12`). */
export interface LootPickup {
  /** `LootDropped.lootIndex`: the pickup's position in the run's drop order, mod 2^16. */
  index: number;
  lootKind: LootKind;
  /** Gear: `1`. A material: the quantity. Gold: the amount (`R-23.19`). */
  amount: number;
  /** Gear only; `common` otherwise. */
  rarity: GearRarity;
  /** Gear only: the index into `BASE_ITEMS`. */
  baseIndex: number;
  /** Gear only: how many of `affixIndex`/`affixQ` are in use. */
  affixCount: number;
  /** Gear only: the indices into `AFFIXES`, in draw order. */
  readonly affixIndex: number[];
  /** Gear only: the rolled qualities (`R-23.5`), parallel to `affixIndex`. */
  readonly affixQ: number[];
  /** `R-9.4` pulled or idle; `R-23.30` vacuumed by a collected Lodestone. */
  magnetState: "idle" | "pulled" | "vacuumed";
  x: number;
  y: number;
  z: number;
}

export function createLootPickup(): LootPickup {
  const slot: LootPickup = {
    index: 0,
    lootKind: "gold",
    amount: 0,
    rarity: "common",
    baseIndex: 0,
    affixCount: 0,
    affixIndex: [],
    affixQ: [],
    magnetState: "idle",
    x: 0,
    y: 0,
    z: 0,
  };
  for (let i = 0; i < MAX_AFFIXES; i += 1) {
    slot.affixIndex.push(0);
    slot.affixQ.push(0);
  }
  return slot;
}

export function resetLootPickup(slot: LootPickup): void {
  slot.index = 0;
  slot.lootKind = "gold";
  slot.amount = 0;
  slot.rarity = "common";
  slot.baseIndex = 0;
  slot.affixCount = 0;
  for (let i = 0; i < MAX_AFFIXES; i += 1) {
    slot.affixIndex[i] = 0;
    slot.affixQ[i] = 0;
  }
  slot.magnetState = "idle";
  slot.x = 0;
  slot.y = 0;
  slot.z = 0;
}

/**
 * `R-23.14` — what the run has collected. Written only by collection; read by the run result,
 * the results screen and the HUD's run-gold counter.
 */
export interface LootLedgerState {
  /** Collected items in collection order. One record is created per collected item. */
  readonly items: LootItemDrop[];
  emberShards: number;
  aetherCores: number;
  gold: number;
  /** `R-23.31` — Mending Sigils collected. */
  mendingSigils: number;
}

/** The loot aggregate on the `World` (`world.loot`, `R-23.14`). */
export interface LootState {
  /** Live pickups, oldest first; compacted in place on collection. */
  readonly pickups: LootPickup[];
  readonly pool: Pool<LootPickup>;
  /** The next `lootIndex` (`R-23.12`), counting every spawned pickup. */
  nextIndex: number;
  /** Scratch for the affix draw; written before it is read on every use. */
  readonly affixScratch: number[];
  readonly ledger: LootLedgerState;
  /**
   * `R-23.30` — a Lodestone was collected and the pickups on the ground are not yet marked.
   * Set by the collection, cleared by the same collection call once it has marked them.
   */
  vacuumPending: boolean;
  /**
   * `R-23.30` — the pickups are marked and the orbs are not yet: cleared by `vacuumOrbs`, which
   * every caller of a collection runs before anything new can spawn.
   */
  orbVacuumPending: boolean;
}

/** Build a run's loot state. Called once per run; every pickup slot is allocated here. */
export function createLootState(): LootState {
  return {
    pickups: [],
    pool: new Pool<LootPickup>({
      capacity: LOOT_PICKUP_LIVE_MAX + GOLD_PICKUP_LIVE_MAX,
      create: createLootPickup,
      reset: resetLootPickup,
    }),
    nextIndex: 0,
    affixScratch: new Array<number>(AFFIXES.length).fill(0),
    ledger: { items: [], emberShards: 0, aetherCores: 0, gold: 0, mendingSigils: 0 },
    vacuumPending: false,
    orbVacuumPending: false,
  };
}
