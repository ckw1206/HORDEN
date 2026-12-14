/**
 * `services/save/inventory.ts` — the pure half of the P4 inventory domain: the settle credit
 * (R-23.14, R-23.8, R-23.17) and the camp operations (R-23.1, R-23.6, R-23.7, R-23.20), each a
 * function `(ProfileDoc, …) → result` over the document and nothing else (`12-save.md` §16.4).
 * No I/O, no clock, no unseeded randomness; the `SaveService` wraps each operation in one
 * atomic profile write.
 *
 * Every function returns a fresh `ProfileDoc` for the parts it changes (the inventory is a deep
 * copy, `currency` a shallow one) and never mutates its input. A camp operation never throws:
 * it returns `{ ok: true, doc, … }` or `{ ok: false, reason, … }` with the document untouched.
 *
 * **Gold.** `goldBalance` is a whole number (R-23.17) but R-23.6's price is fractional for a
 * Rare item at odd steps; `chargedGold` rounds a price up to the next whole gold.
 */

import { splitmix64Next } from "@/core/rng";
import type { RunLootLedger, UpgradeAttemptOutcome } from "@/core/contracts";
import { classById } from "@/content/classes";
import {
  affixById,
  awakenCost,
  awakenSealCost,
  baseItemById,
  GEAR_AFFIX_ROLL_MIN,
  GEAR_SALVAGE_CORES,
  GEAR_SALVAGE_INK,
  GEAR_SALVAGE_SHARDS,
  GOLD_BALANCE_MAX,
  implicitKey,
  INVENTORY_CAPACITY,
  levelCapOf,
  MATERIAL_STACK_MAX,
  REPAIR_SIGILS,
  resetFloorOf,
  REROLL_SHARDS,
  rerollGold,
  rollableAffixes,
  SALVAGE_GOLD_REFUND_PCT,
  SALVAGE_UPGRADE_REFUND_PCT,
  upgradeCost,
  upgradeOdds,
  type GearStatKey,
  type MaterialId,
} from "@/content/gear";
import { CLASS_IDS, GEAR_RARITIES, type GearSlot } from "@/content/keys";
import type { InventoryDoc, ItemRecord, ProfileDoc } from "./types";

/* ------------------------------------------------------------------ *
 * Shapes                                                              *
 * ------------------------------------------------------------------ */

/** Materials and gold, the units of every cost and refund. */
export interface GearAmounts {
  readonly ember_shard: number;
  readonly aether_core: number;
  readonly gold: number;
}

/** What a credit or a refund could not bank because a balance was at its cap (R-23.8, R-23.17). */
export interface DiscardReport {
  readonly goldDiscarded: number;
  readonly materialsDiscarded: Readonly<Record<MaterialId, number>>;
}

/** One item the overflow salvage removed, and what it returned (R-23.8). */
export interface SalvagedItem {
  readonly item: ItemRecord;
  readonly refund: GearAmounts;
}

/** What a settle's glyph credit did, for the results screen (R-23.41). */
export interface GlyphCreditReport {
  /** Glyphs the run paid, before any overflow dissolved. */
  readonly found: number;
  /** Ink the overflow returned by dissolving loose glyphs past `GLYPH_CAPACITY`. */
  readonly dissolvedInk: number;
}

/** What one settle did to the equipped weapon's mastery (R-23.43). */
export interface MasteryCreditReport {
  readonly baseId: string;
  /** Normal or Hard victories with the base, after this settle. */
  readonly victories: number;
  /** The rank this settle reached and paid a signature glyph for, or `null`. */
  readonly rankReached: number | null;
}

/** What a settle credit did, for the results screen (`08` §16). */
export interface LootCreditReport extends DiscardReport {
  /** Every ledger item, in ledger order, with its fresh uid (including any the overflow then salvaged). */
  readonly added: readonly ItemRecord[];
  readonly salvaged: readonly SalvagedItem[];
  /** Seals the settle paid (R-23.37); absent when the settle had no run setup. */
  readonly seals?: { readonly warden: number; readonly hardened: number };
  /** Glyphs the settle paid and ink from any overflow (R-23.41); absent with no run setup. */
  readonly glyphs?: GlyphCreditReport;
  /** The run's weapon mastery (R-23.43); absent when the settle paid none. */
  readonly mastery?: MasteryCreditReport;
}

/** Whether a credit report has anything for the results screen: items added, items salvaged, or anything discarded at a cap. */
export function lootReportHasNews(report: LootCreditReport): boolean {
  return (
    report.added.length > 0 ||
    report.salvaged.length > 0 ||
    report.goldDiscarded > 0 ||
    report.materialsDiscarded.ember_shard > 0 ||
    report.materialsDiscarded.aether_core > 0 ||
    (report.seals !== undefined && report.seals.warden + report.seals.hardened > 0) ||
    (report.glyphs !== undefined && report.glyphs.found + report.glyphs.dissolvedInk > 0) ||
    report.mastery !== undefined
  );
}

export type LootCredit = { readonly doc: ProfileDoc; readonly report: LootCreditReport };

/** A camp operation's outcome: the next document, or a refusal that changed nothing. */
export type CampResult<Extra extends object = object> =
  | ({ readonly ok: true; readonly doc: ProfileDoc } & Extra)
  | { readonly ok: false; readonly reason: CampRefusal; readonly shortfall?: GearAmounts };

export type CampRefusal =
  | "unknown-class"
  | "no-such-item"
  | "slot-not-held" // the class has no such slot (R-23.1)
  | "wrong-class" // the item is another class's, or its slot does not fit (R-23.1)
  | "equipped-elsewhere"
  | "empty-slot"
  | "inventory-full" // unequipping would exceed R-23.8's capacity
  | "max-level" // R-23.6
  | "not-at-cap" // R-23.35: an item awakens only at its level cap
  | "max-awakening" // R-23.35
  | "item-broken" // R-23.26: a broken item cannot be upgraded
  | "not-broken" // R-23.27: only a broken item is repaired
  | "no-sigil" // R-23.27: a repair needs a Mending Sigil
  | "no-seal" // R-23.37: an awakening needs its seals
  | "insufficient" // `shortfall` names what is missing
  | "bad-affix-index"
  | "no-affix-candidate"
  | "item-equipped" // R-23.7: only an unequipped item may be salvaged
  | "no-such-glyph"
  | "not-a-weapon" // R-23.40: only a weapon has glyph sockets
  | "no-free-socket" // R-23.40
  | "wrong-base" // R-23.43: a signature glyph fits its own weapon base only
  | "glyphs-full" // R-23.41: taking a glyph out would pass GLYPH_CAPACITY
  | "max-glyph-level" // R-23.41
  | "no-fuse-partner" // R-23.41: fusing needs a loose glyph of the same trait and level
  | "no-ink"; // R-23.41

/* ------------------------------------------------------------------ *
 * Copies and queries                                                  *
 * ------------------------------------------------------------------ */

function cloneItem(item: ItemRecord): ItemRecord {
  return {
    ...item,
    affixes: item.affixes.map((affix) => ({ ...affix })),
    spent: { ...item.spent },
  };
}

/** A deep copy of a D9 document: no object is shared with the input. */
export function cloneInventory(inv: InventoryDoc): InventoryDoc {
  const equipped = {} as InventoryDoc["equipped"];
  for (const classId of CLASS_IDS) equipped[classId] = { ...inv.equipped[classId] };
  return {
    ...inv,
    items: inv.items.map(cloneItem),
    equipped,
    materials: { ...inv.materials },
    glyphs: inv.glyphs.map((glyph) => ({ ...glyph })),
    mastery: { ...inv.mastery },
    quarantined: inv.quarantined.map(cloneItem),
  };
}

/** The uids held in any class's equipped set. */
function equippedUidSet(inv: InventoryDoc): Set<number> {
  const uids = new Set<number>();
  for (const classId of CLASS_IDS) {
    for (const uid of Object.values(inv.equipped[classId])) uids.add(uid);
  }
  return uids;
}

/** The items held outside every equipped set — the ones R-23.8's capacity counts. */
export function unequippedItems(inv: InventoryDoc): ItemRecord[] {
  const equipped = equippedUidSet(inv);
  return inv.items.filter((item) => !equipped.has(item.uid));
}

/** Whether `item` may sit in `slot` of `classId`'s set (R-23.1): the class holds the slot, the base fits it, and the item is the class's or universal. */
export function itemFitsSlot(item: ItemRecord, classId: string, slot: string): boolean {
  const base = baseItemById(item.baseId);
  const classDef = classById(classId);
  if (base === undefined || classDef === undefined) return false;
  if (base.slot !== slot) return false;
  if (!classDef.slots.some((held) => held === slot)) return false;
  return base.classId === undefined || base.classId === classId;
}

function withInventory(
  profile: ProfileDoc,
  inventory: InventoryDoc,
  goldBalance: number = profile.currency.goldBalance,
): ProfileDoc {
  return { ...profile, currency: { ...profile.currency, goldBalance }, inventory };
}

function sanitizeCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** `current + add` held to `cap`; the excess is the discard. */
function addCapped(
  current: number,
  add: number,
  cap: number,
): { value: number; discarded: number } {
  const sum = current + add;
  return sum > cap ? { value: cap, discarded: sum - cap } : { value: sum, discarded: 0 };
}

/** R-23.6's gold price, rounded up to a whole gold (R-23.17: the balance is a whole number). */
function chargedGold(price: number): number {
  return Math.ceil(price);
}

/* ------------------------------------------------------------------ *
 * R-23.7 salvage value, shared by camp salvage and R-23.8 overflow    *
 * ------------------------------------------------------------------ */

/** R-23.7 — what salvaging `item` returns. */
export function salvageRefund(item: ItemRecord): GearAmounts {
  return {
    ember_shard:
      GEAR_SALVAGE_SHARDS[item.rarity] +
      Math.floor(SALVAGE_UPGRADE_REFUND_PCT * item.spent.ember_shard),
    aether_core:
      GEAR_SALVAGE_CORES[item.rarity] +
      Math.floor(SALVAGE_UPGRADE_REFUND_PCT * item.spent.aether_core),
    gold: Math.floor(SALVAGE_GOLD_REFUND_PCT * item.spent.gold),
  };
}

/** R-23.41 — on salvage, `item`'s glyphs go loose and its rarity's `GEAR_SALVAGE_INK` banks; returns the ink. */
function releaseGlyphsAndInk(inv: InventoryDoc, item: ItemRecord): number {
  for (const glyph of inv.glyphs) if (glyph.socketedIn === item.uid) glyph.socketedIn = null;
  const ink = GEAR_SALVAGE_INK[item.rarity];
  inv.ink = Math.min(MATERIAL_STACK_MAX, inv.ink + ink);
  return ink;
}

/** Bank `amounts` into the inventory's materials and `gold`, capped (R-23.8, R-23.17); returns the new gold and what was discarded. */
function bankAmounts(
  inv: InventoryDoc,
  gold: number,
  amounts: GearAmounts,
  discard: { gold: number; ember_shard: number; aether_core: number },
): number {
  for (const material of ["ember_shard", "aether_core"] as const) {
    const next = addCapped(inv.materials[material], amounts[material], MATERIAL_STACK_MAX);
    inv.materials[material] = next.value;
    discard[material] += next.discarded;
  }
  const nextGold = addCapped(gold, amounts.gold, GOLD_BALANCE_MAX);
  discard.gold += nextGold.discarded;
  return nextGold.value;
}

/* ------------------------------------------------------------------ *
 * R-23.14 — the settle credit                                         *
 * ------------------------------------------------------------------ */

/**
 * R-23.14 — credit a run's loot ledger to the profile: append its items with fresh uids from
 * `nextItemUid` (monotone), add its materials (R-23.8 cap, the excess discarded) and its gold
 * (R-23.17 cap, the excess discarded) and its Mending Sigils (R-23.31), then apply R-23.8's overflow salvage to the unequipped
 * set — lowest rarity first, then latest drop (highest uid) first — through R-23.7's return.
 * Gold enters the balance only here and through a salvage return (R-23.17).
 */
export function creditLoot(profile: ProfileDoc, ledger: RunLootLedger): LootCredit {
  const inv = cloneInventory(profile.inventory);
  const discard = { gold: 0, ember_shard: 0, aether_core: 0 };

  const added: ItemRecord[] = [];
  for (const drop of ledger.items) {
    const item: ItemRecord = {
      uid: inv.nextItemUid,
      baseId: drop.baseId,
      rarity: drop.rarity,
      upgradeLevel: 0,
      affixes: drop.affixes.map((affix) => ({ affixId: affix.affixId, q: affix.q })),
      spent: { ember_shard: 0, aether_core: 0, gold: 0 },
      rerolls: 0,
      attempts: 0,
      awakening: 0,
      broken: false,
    };
    inv.nextItemUid += 1;
    inv.items.push(item);
    added.push(cloneItem(item));
  }

  let gold = bankAmounts(
    inv,
    profile.currency.goldBalance,
    {
      ember_shard: sanitizeCount(ledger.emberShards),
      aether_core: sanitizeCount(ledger.aetherCores),
      gold: sanitizeCount(ledger.gold),
    },
    discard,
  );

  // R-23.31: the run's Mending Sigils bank into the inventory's own count, held to
  // MATERIAL_STACK_MAX like a material (R-23.8, R-23.27).
  inv.mendingSigils = addCapped(
    inv.mendingSigils,
    sanitizeCount(ledger.mendingSigils),
    MATERIAL_STACK_MAX,
  ).value;

  // R-23.8 overflow: one pass per surplus item, each removing the lowest-rarity, latest-drop one.
  const salvaged: SalvagedItem[] = [];
  const equipped = equippedUidSet(inv);
  let unequippedCount = inv.items.length - inv.items.filter((i) => equipped.has(i.uid)).length;
  while (unequippedCount > INVENTORY_CAPACITY) {
    let pick = -1;
    for (let i = 0; i < inv.items.length; i += 1) {
      const candidate = inv.items[i] as ItemRecord;
      if (equipped.has(candidate.uid)) continue;
      if (pick < 0) {
        pick = i;
        continue;
      }
      const best = inv.items[pick] as ItemRecord;
      const rankDiff = GEAR_RARITIES.indexOf(candidate.rarity) - GEAR_RARITIES.indexOf(best.rarity);
      if (rankDiff < 0 || (rankDiff === 0 && candidate.uid > best.uid)) pick = i;
    }
    const [removed] = inv.items.splice(pick, 1) as [ItemRecord];
    const refund = salvageRefund(removed);
    gold = bankAmounts(inv, gold, refund, discard);
    releaseGlyphsAndInk(inv, removed);
    salvaged.push({ item: cloneItem(removed), refund });
    unequippedCount -= 1;
  }

  return {
    doc: withInventory(profile, inv, gold),
    report: {
      added,
      salvaged,
      goldDiscarded: discard.gold,
      materialsDiscarded: { ember_shard: discard.ember_shard, aether_core: discard.aether_core },
    },
  };
}

/* ------------------------------------------------------------------ *
 * R-23.1 — equip and unequip                                          *
 * ------------------------------------------------------------------ */

/**
 * R-23.1 — put item `uid` in its slot of `classId`'s equipped set. The slot is the base's. The
 * item must be the class's or universal and the class must hold the slot; an item already
 * equipped by another class is refused (`equipped-elsewhere`). An item already in the slot goes
 * back to the inventory.
 */
export function equipItem(profile: ProfileDoc, classId: string, uid: number): CampResult {
  if (classById(classId) === undefined) return { ok: false, reason: "unknown-class" };
  const item = profile.inventory.items.find((candidate) => candidate.uid === uid);
  if (item === undefined) return { ok: false, reason: "no-such-item" };
  const base = baseItemById(item.baseId);
  if (base === undefined) return { ok: false, reason: "no-such-item" };
  const classDef = classById(classId);
  if (classDef !== undefined && !classDef.slots.some((held) => held === base.slot)) {
    return { ok: false, reason: "slot-not-held" };
  }
  if (!itemFitsSlot(item, classId, base.slot)) return { ok: false, reason: "wrong-class" };

  const inv = cloneInventory(profile.inventory);
  for (const other of CLASS_IDS) {
    if (other === classId) continue;
    if (Object.values(inv.equipped[other]).includes(uid)) {
      return { ok: false, reason: "equipped-elsewhere" };
    }
  }
  const set = inv.equipped[classId as keyof InventoryDoc["equipped"]];
  for (const slot of Object.keys(set) as GearSlot[]) {
    if (set[slot] === uid) delete set[slot]; // moving within one set, never held twice
  }
  set[base.slot] = uid;
  return { ok: true, doc: withInventory(profile, inv) };
}

/** R-23.1 and R-23.8 — empty `slot` of `classId`'s set; refused when the inventory is already at capacity. */
export function unequipSlot(profile: ProfileDoc, classId: string, slot: GearSlot): CampResult {
  if (classById(classId) === undefined) return { ok: false, reason: "unknown-class" };
  const inv = cloneInventory(profile.inventory);
  const set = inv.equipped[classId as keyof InventoryDoc["equipped"]];
  if (set[slot] === undefined) return { ok: false, reason: "empty-slot" };
  if (unequippedItems(inv).length >= INVENTORY_CAPACITY) {
    return { ok: false, reason: "inventory-full" };
  }
  delete set[slot];
  return { ok: true, doc: withInventory(profile, inv) };
}

/* ------------------------------------------------------------------ *
 * R-23.6 — upgrade                                                    *
 * ------------------------------------------------------------------ */

function shortfallOf(profile: ProfileDoc, cost: GearAmounts): GearAmounts | null {
  const need = {
    ember_shard: Math.max(0, cost.ember_shard - profile.inventory.materials.ember_shard),
    aether_core: Math.max(0, cost.aether_core - profile.inventory.materials.aether_core),
    gold: Math.max(0, cost.gold - profile.currency.goldBalance),
  };
  return need.ember_shard > 0 || need.aether_core > 0 || need.gold > 0 ? need : null;
}

/** R-23.25 — the XOR that keeps the upgrade seed apart from R-23.20's reroll seed. */
const UPGRADE_SEED_XOR = 1n << 63n;
/** R-23.24 — the outcome weights are percentages. */
const PERCENT = 100n;

/**
 * R-23.25 — the roll of attempt number `attempts` of item `uid`, an integer in `[0, 100)`: one
 * SplitMix64 step from `(uid × 2^20 + attempts) XOR 2^63`, its high 32 bits scaled by integer
 * multiply-shift. A pure function of the two counts, so a reload or a retry sees the same roll.
 */
export function upgradeRoll(uid: number, attempts: number): number {
  const seed =
    (((BigInt(uid) << REROLL_SEED_UID_SHIFT) + BigInt(attempts)) & MASK_64) ^ UPGRADE_SEED_XOR;
  const { value } = splitmix64Next(seed);
  return Number(((value >> 32n) * PERCENT) >> 32n);
}

/** R-23.24 — the outcome of `roll` against the attempt from `level`, walking success, fail, reset, break. */
export function upgradeOutcomeOf(level: number, roll: number): UpgradeAttemptOutcome {
  const odds = upgradeOdds(level);
  if (odds === null) return "success";
  const [success, fail, reset] = odds;
  if (roll < success) return "success";
  if (roll < success + fail) return "fail";
  if (roll < success + fail + reset) return "reset";
  return "break";
}

/**
 * R-23.6, R-23.24–R-23.26 — one upgrade attempt on item `uid`. The step's materials and gold are
 * paid in full whatever the outcome and recorded in `spent` for R-23.7's refund, and the
 * attempt count rises by one. Success raises the level, a fail changes nothing, a reset sets the
 * level to the item's reset floor (0 at ★0, R-23.35) and a break marks the item broken at its
 * level. Refused with no change for a broken item, at its level cap, or when any balance is short.
 */
export function upgradeItem(
  profile: ProfileDoc,
  uid: number,
): CampResult<{ readonly cost: GearAmounts; readonly outcome: UpgradeAttemptOutcome }> {
  const found = profile.inventory.items.find((candidate) => candidate.uid === uid);
  if (found === undefined) return { ok: false, reason: "no-such-item" };
  if (found.broken) return { ok: false, reason: "item-broken" };
  const step = upgradeCost(found.rarity, found.upgradeLevel, found.awakening);
  if (step === null) return { ok: false, reason: "max-level" };
  const cost: GearAmounts = {
    ember_shard: step.ember_shard,
    aether_core: step.aether_core,
    gold: chargedGold(step.gold),
  };
  const shortfall = shortfallOf(profile, cost);
  if (shortfall !== null) return { ok: false, reason: "insufficient", shortfall };

  const inv = cloneInventory(profile.inventory);
  const item = inv.items.find((candidate) => candidate.uid === uid) as ItemRecord;
  const outcome = upgradeOutcomeOf(item.upgradeLevel, upgradeRoll(item.uid, item.attempts));
  if (outcome === "success") item.upgradeLevel += 1;
  else if (outcome === "reset") item.upgradeLevel = resetFloorOf(item.awakening);
  else if (outcome === "break") item.broken = true;
  item.attempts += 1;
  item.spent.ember_shard += cost.ember_shard;
  item.spent.aether_core += cost.aether_core;
  item.spent.gold += cost.gold;
  inv.materials.ember_shard -= cost.ember_shard;
  inv.materials.aether_core -= cost.aether_core;
  return {
    ok: true,
    doc: withInventory(profile, inv, profile.currency.goldBalance - cost.gold),
    cost,
    outcome,
  };
}

/**
 * R-23.35 — awaken item `uid` by one star. The item must be at its level cap, not broken and below
 * `GEAR_AWAKEN_MAX`. The cost is paid in full and added to `spent` (R-23.7); the level and the
 * attempt count do not change, and an awakening never fails. Refused with no change otherwise or
 * when any balance is short.
 */
export function awakenItem(
  profile: ProfileDoc,
  uid: number,
): CampResult<{ readonly cost: GearAmounts; readonly awakening: number }> {
  const found = profile.inventory.items.find((candidate) => candidate.uid === uid);
  if (found === undefined) return { ok: false, reason: "no-such-item" };
  if (found.broken) return { ok: false, reason: "item-broken" };
  const step = awakenCost(found.rarity, found.awakening);
  if (step === null) return { ok: false, reason: "max-awakening" };
  if (found.upgradeLevel < levelCapOf(found.awakening)) return { ok: false, reason: "not-at-cap" };
  const cost: GearAmounts = {
    ember_shard: step.ember_shard,
    aether_core: step.aether_core,
    gold: chargedGold(step.gold),
  };
  const shortfall = shortfallOf(profile, cost);
  if (shortfall !== null) return { ok: false, reason: "insufficient", shortfall };
  // R-23.37: the seals are not tracked in `spent`, so a salvage never refunds them.
  const seals = awakenSealCost(found.awakening) ?? { warden: 0, hardened: 0 };
  if (
    profile.inventory.wardenSeals < seals.warden ||
    profile.inventory.hardenedSeals < seals.hardened
  ) {
    return { ok: false, reason: "no-seal" };
  }

  const inv = cloneInventory(profile.inventory);
  const item = inv.items.find((candidate) => candidate.uid === uid) as ItemRecord;
  item.awakening += 1;
  inv.wardenSeals -= seals.warden;
  inv.hardenedSeals -= seals.hardened;
  item.spent.ember_shard += cost.ember_shard;
  item.spent.aether_core += cost.aether_core;
  item.spent.gold += cost.gold;
  inv.materials.ember_shard -= cost.ember_shard;
  inv.materials.aether_core -= cost.aether_core;
  return {
    ok: true,
    doc: withInventory(profile, inv, profile.currency.goldBalance - cost.gold),
    cost,
    awakening: item.awakening,
  };
}

/** R-23.27 — repair broken item `uid`, consuming `REPAIR_SIGILS` Mending Sigils. Refused with no change for an item that is not broken or with too few sigils. */
export function repairItem(profile: ProfileDoc, uid: number): CampResult {
  const found = profile.inventory.items.find((candidate) => candidate.uid === uid);
  if (found === undefined) return { ok: false, reason: "no-such-item" };
  if (!found.broken) return { ok: false, reason: "not-broken" };
  if (profile.inventory.mendingSigils < REPAIR_SIGILS) return { ok: false, reason: "no-sigil" };
  const inv = cloneInventory(profile.inventory);
  (inv.items.find((candidate) => candidate.uid === uid) as ItemRecord).broken = false;
  inv.mendingSigils -= REPAIR_SIGILS;
  return { ok: true, doc: withInventory(profile, inv) };
}

/* ------------------------------------------------------------------ *
 * R-23.20 — reroll                                                    *
 * ------------------------------------------------------------------ */

/** R-23.20 — the exponent of the seed's uid factor: the seed is `uid × 2^20 + n`. */
const REROLL_SEED_UID_SHIFT = 20n;
const MASK_64 = 0xffffffffffffffffn;

/**
 * R-23.20 — the camp-side generator for reroll number `n` of item `uid`: R-16.1's SplitMix64
 * stream seeded with `uid × 2^20 + n`. Each draw is the stream's 53-bit float in `[0, 1)`.
 */
function rerollDraws(uid: number, n: number): () => number {
  let state = ((BigInt(uid) << REROLL_SEED_UID_SHIFT) + BigInt(n)) & MASK_64;
  return () => {
    const step = splitmix64Next(state);
    state = step.state;
    return Number(step.value >> 11n) / 2 ** 53;
  };
}

/** The stat identity (key plus element) of an affix id, or `null` for an id the content does not know. */
function statKeyOfAffix(affixId: string): GearStatKey | null {
  const affix = affixById(affixId);
  if (affix === undefined) return null;
  return affix.element === undefined
    ? { stat: affix.stat }
    : { stat: affix.stat, element: affix.element };
}

/**
 * R-23.20 — reroll the affix at `affixIndex` of item `uid` (equipped or not). The new id is a
 * uniform draw over `rollableAffixes` (ascending id) excluding the implicit stat and the item's
 * other affixes' stats, and `q = GEAR_AFFIX_ROLL_MIN + (1 − GEAR_AFFIX_ROLL_MIN) × u` (R-23.5).
 * The draws are a pure function of `uid` and the item's reroll count, so a reload cannot change
 * the result. Costs `rerollGold` and `REROLL_SHARDS`; increments `rerolls`; the gold joins
 * `spent.gold` (R-23.7). Refused with no change when a balance is short.
 */
export function rerollAffix(
  profile: ProfileDoc,
  uid: number,
  affixIndex: number,
): CampResult<{
  readonly cost: GearAmounts;
  readonly replaced: string;
  readonly rolled: { affixId: string; q: number };
}> {
  const found = profile.inventory.items.find((candidate) => candidate.uid === uid);
  if (found === undefined) return { ok: false, reason: "no-such-item" };
  if (!Number.isInteger(affixIndex) || affixIndex < 0 || affixIndex >= found.affixes.length) {
    return { ok: false, reason: "bad-affix-index" };
  }
  const base = baseItemById(found.baseId);
  if (base === undefined) return { ok: false, reason: "no-such-item" };

  const cost: GearAmounts = {
    ember_shard: REROLL_SHARDS,
    aether_core: 0,
    gold: chargedGold(rerollGold(found.rarity, found.rerolls)),
  };
  const shortfall = shortfallOf(profile, cost);
  if (shortfall !== null) return { ok: false, reason: "insufficient", shortfall };

  const excluded: GearStatKey[] = [implicitKey(base.slot)];
  found.affixes.forEach((affix, i) => {
    if (i === affixIndex) return;
    const key = statKeyOfAffix(affix.affixId);
    if (key !== null) excluded.push(key);
  });
  const candidates = rollableAffixes(base.slot, excluded);
  if (candidates.length === 0) return { ok: false, reason: "no-affix-candidate" };

  const draw = rerollDraws(found.uid, found.rerolls);
  const picked =
    candidates[Math.min(candidates.length - 1, Math.floor(draw() * candidates.length))];
  const rolled = {
    affixId: (picked as { id: string }).id,
    q: GEAR_AFFIX_ROLL_MIN + (1 - GEAR_AFFIX_ROLL_MIN) * draw(),
  };

  const inv = cloneInventory(profile.inventory);
  const item = inv.items.find((candidate) => candidate.uid === uid) as ItemRecord;
  const replaced = (item.affixes[affixIndex] as { affixId: string }).affixId;
  item.affixes[affixIndex] = rolled;
  item.rerolls += 1;
  item.spent.gold += cost.gold;
  inv.materials.ember_shard -= cost.ember_shard;
  return {
    ok: true,
    doc: withInventory(profile, inv, profile.currency.goldBalance - cost.gold),
    cost,
    replaced,
    rolled,
  };
}

/* ------------------------------------------------------------------ *
 * R-23.7 — salvage                                                    *
 * ------------------------------------------------------------------ */

/**
 * R-23.7 — salvage unequipped item `uid`: remove it and bank its return (materials capped at
 * R-23.8's stack maximum, gold at R-23.17's balance maximum; the excess is reported as
 * discarded), plus its ink, its glyphs going loose (R-23.41). An equipped item is refused.
 */
export function salvageItem(
  profile: ProfileDoc,
  uid: number,
): CampResult<{ readonly refund: GearAmounts; readonly ink: number } & DiscardReport> {
  const found = profile.inventory.items.find((candidate) => candidate.uid === uid);
  if (found === undefined) return { ok: false, reason: "no-such-item" };
  if (equippedUidSet(profile.inventory).has(uid)) return { ok: false, reason: "item-equipped" };

  const inv = cloneInventory(profile.inventory);
  inv.items = inv.items.filter((candidate) => candidate.uid !== uid);
  const refund = salvageRefund(found);
  const discard = { gold: 0, ember_shard: 0, aether_core: 0 };
  const gold = bankAmounts(inv, profile.currency.goldBalance, refund, discard);
  const ink = releaseGlyphsAndInk(inv, found);
  return {
    ok: true,
    doc: withInventory(profile, inv, gold),
    refund,
    ink,
    goldDiscarded: discard.gold,
    materialsDiscarded: { ember_shard: discard.ember_shard, aether_core: discard.aether_core },
  };
}
