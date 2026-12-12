/**
 * `sim/loot/pickups` — spawning, merging and collecting loot pickups (`R-23.12`, `R-23.14`,
 * `R-23.19`). Pickups are pooled slots (`world.loot.pool`); nothing here allocates on the tick
 * path except the ledger record of a collected item, which is a rare, run-long record.
 */

import type { EventSink } from "@/core/contracts";
import type { GearRarity, LootKind } from "@/core/events";
import {
  AFFIXES,
  BASE_ITEMS,
  GOLD_MERGE_RADIUS_M,
  GOLD_PICKUP_LIVE_MAX,
  LOOT_PICKUP_LIVE_MAX,
} from "@/content/gear";
import type { LootPickup, LootState, OrbMagnet } from "./types";

type Emit = Pick<EventSink, "emit">;

/** The run's orbs (XP orbs and heal globes) a collection marks for `R-23.30`. */
type Orbs = readonly OrbMagnet[];

/** The 16-bit `lootIndex` of `LootDropped` (`02` §8.2). */
const LOOT_INDEX_MASK = 0xffff;

/** Count the live pickups of the gold class (`gold`) or the loot class (everything else). */
function liveInClass(loot: LootState, gold: boolean): number {
  let n = 0;
  for (let i = 0; i < loot.pickups.length; i += 1) {
    if ((loot.pickups[i]!.lootKind === "gold") === gold) n += 1;
  }
  return n;
}

/** Index in `pickups` of the oldest live pickup of the class, or `-1`. */
function oldestInClass(loot: LootState, gold: boolean): number {
  for (let i = 0; i < loot.pickups.length; i += 1) {
    if ((loot.pickups[i]!.lootKind === "gold") === gold) return i;
  }
  return -1;
}

/**
 * `R-23.14` — move one pickup into the run ledger and emit `LootCollected`. Does not unlink it.
 * Returns whether the pickup was a Lodestone (`R-23.30`).
 */
function creditToLedger(loot: LootState, pickup: LootPickup, tick: number, events: Emit): boolean {
  const ledger = loot.ledger;
  switch (pickup.lootKind) {
    case "gear": {
      const affixes: { affixId: string; q: number }[] = [];
      for (let i = 0; i < pickup.affixCount; i += 1) {
        affixes.push({ affixId: AFFIXES[pickup.affixIndex[i]!]!.id, q: pickup.affixQ[i]! });
      }
      ledger.items.push({
        baseId: BASE_ITEMS[pickup.baseIndex]!.id,
        rarity: pickup.rarity,
        affixes,
      });
      break;
    }
    case "ember_shard":
      ledger.emberShards += pickup.amount;
      break;
    case "aether_core":
      ledger.aetherCores += pickup.amount;
      break;
    case "gold":
      ledger.gold += pickup.amount;
      break;
    case "mending_sigil":
      ledger.mendingSigils += pickup.amount;
      break;
    case "lodestone":
      // R-23.30: in-run only, never banked; the collection marks what is left on the ground.
      break;
  }
  events.emit({ kind: "LootCollected", tick, lootIndex: pickup.index });
  return pickup.lootKind === "lodestone";
}

/**
 * `R-23.30` — a collection took a Lodestone: mark every pickup still on the ground and every
 * orb as vacuumed. The collection calls it before it returns, so nothing spawned later is
 * marked.
 */
export function markVacuumed(loot: LootState, orbs: Orbs): void {
  for (let i = 0; i < loot.pickups.length; i += 1) loot.pickups[i]!.magnetState = "vacuumed";
  for (let i = 0; i < orbs.length; i += 1) orbs[i]!.magnetState = "vacuumed";
}

/**
 * Collect and release the pickup at `pickups[at]`, keeping the order of the rest. Returns
 * whether it was a Lodestone.
 */
function collectAt(loot: LootState, at: number, tick: number, events: Emit): boolean {
  const pickup = loot.pickups[at]!;
  const lodestone = creditToLedger(loot, pickup, tick, events);
  loot.pickups.splice(at, 1);
  loot.pool.release(pickup);
  return lodestone;
}

/**
 * Take a slot for a new pickup of `kind`, first collecting the oldest of its class when the
 * class is at its cap (`R-23.12`, `R-23.19`). Returns `null` only when the pool is exhausted
 * (unreachable: the pool holds both caps).
 */
function acquire(
  loot: LootState,
  orbs: Orbs,
  kind: LootKind,
  tick: number,
  events: Emit,
): LootPickup | null {
  const gold = kind === "gold";
  const cap = gold ? GOLD_PICKUP_LIVE_MAX : LOOT_PICKUP_LIVE_MAX;
  if (liveInClass(loot, gold) >= cap) {
    const oldest = oldestInClass(loot, gold);
    if (oldest >= 0 && collectAt(loot, oldest, tick, events)) markVacuumed(loot, orbs);
  }
  const slot = loot.pool.acquire();
  if (slot === null) return null;
  slot.index = loot.nextIndex & LOOT_INDEX_MASK;
  loot.nextIndex += 1;
  slot.lootKind = kind;
  return slot;
}

function announce(
  loot: LootState,
  slot: LootPickup,
  x: number,
  z: number,
  tick: number,
  events: Emit,
  rarity: GearRarity | null,
  y: number,
): void {
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.magnetState = "idle";
  loot.pickups.push(slot);
  events.emit({
    kind: "LootDropped",
    tick,
    lootIndex: slot.index,
    lootKind: slot.lootKind,
    rarity,
    amount: slot.amount,
    x,
    z,
  });
}

/**
 * `R-23.12` — spawn a pickup of `quantity` of a material at (`x`,`z`); also a Lodestone
 * (`R-23.29`) or a Mending Sigil (`R-23.31`), each with quantity 1.
 */
export function spawnMaterial(
  loot: LootState,
  orbs: Orbs,
  kind: "ember_shard" | "aether_core" | "lodestone" | "mending_sigil",
  quantity: number,
  x: number,
  z: number,
  tick: number,
  events: Emit,
  y = 0,
): void {
  if (quantity <= 0) return;
  const slot = acquire(loot, orbs, kind, tick, events);
  if (slot === null) return;
  slot.amount = quantity;
  announce(loot, slot, x, z, tick, events, null, y);
}

/**
 * `R-23.19` — spawn gold at (`x`,`z`), or merge it into the lowest-index live gold pickup
 * within `GOLD_MERGE_RADIUS_M` that is not vacuumed (`R-23.30`).
 */
export function spawnGold(
  loot: LootState,
  orbs: Orbs,
  amount: number,
  x: number,
  z: number,
  tick: number,
  events: Emit,
  y = 0,
): void {
  if (amount <= 0) return;
  const radiusSq = GOLD_MERGE_RADIUS_M * GOLD_MERGE_RADIUS_M;
  for (let i = 0; i < loot.pickups.length; i += 1) {
    const p = loot.pickups[i]!;
    if (p.lootKind !== "gold" || p.magnetState === "vacuumed") continue;
    const dx = p.x - x;
    const dz = p.z - z;
    if (dx * dx + dz * dz <= radiusSq) {
      p.amount += amount;
      events.emit({ kind: "GoldMerged", tick, lootIndex: p.index, amount: p.amount });
      return;
    }
  }
  const slot = acquire(loot, orbs, "gold", tick, events);
  if (slot === null) return;
  slot.amount = amount;
  announce(loot, slot, x, z, tick, events, null, y);
}

/**
 * `R-23.12` — acquire a gear pickup slot; the caller rolls the item into it with `rollGearInto`
 * and then calls {@link announceGear}. Returns `null` when the pool is exhausted.
 */
export function acquireGear(
  loot: LootState,
  orbs: Orbs,
  tick: number,
  events: Emit,
): LootPickup | null {
  const slot = acquire(loot, orbs, "gear", tick, events);
  if (slot !== null) slot.amount = 1;
  return slot;
}

/** Release a gear slot whose roll failed, before it was announced. */
export function discardGear(loot: LootState, slot: LootPickup): void {
  loot.pool.release(slot);
}

/** Place and announce a rolled gear pickup. */
export function announceGear(
  loot: LootState,
  slot: LootPickup,
  x: number,
  z: number,
  tick: number,
  events: Emit,
  y = 0,
): void {
  announce(loot, slot, x, z, tick, events, slot.rarity, y);
}

/**
 * `R-23.12` — collect every live pickup, oldest first. Called at each round clear, when the
 * player enters a portal and when the final boss falls. A Lodestone among them marks `orbs`
 * (`R-23.30`).
 */
export function collectAllLoot(loot: LootState, orbs: Orbs, tick: number, events: Emit): void {
  let lodestone = false;
  while (loot.pickups.length > 0) {
    if (collectAt(loot, 0, tick, events)) lodestone = true;
  }
  if (lodestone) markVacuumed(loot, orbs);
}

/**
 * `R-23.12` — collect, in ascending list index, every live pickup for which `collects` returns
 * `true`; the rest keep their order. The caller owns the pull and the radius test (`R-9.2`,
 * `R-9.4`), which `LootSystem` runs with the same rule as XP orbs. A Lodestone among them
 * marks the rest and `orbs` (`R-23.30`).
 */
export function collectLootWhere(
  loot: LootState,
  orbs: Orbs,
  tick: number,
  events: Emit,
  collects: (pickup: LootPickup) => boolean,
): void {
  let write = 0;
  let lodestone = false;
  const pickups = loot.pickups;
  for (let i = 0; i < pickups.length; i += 1) {
    const p = pickups[i]!;
    if (collects(p)) {
      if (creditToLedger(loot, p, tick, events)) lodestone = true;
      loot.pool.release(p);
    } else {
      pickups[write] = p;
      write += 1;
    }
  }
  pickups.length = write;
  if (lodestone) markVacuumed(loot, orbs);
}
