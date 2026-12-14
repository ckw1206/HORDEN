/**
 * `ui/hub/armory/armory-view` — the view-model of the Armory tab (`08` §16.2), built from the
 * durable profile, the selections and `content/gear`. Stat values are `itemStatEntries`
 * formatted for display (`R-23.4`); costs, refunds and the disabled reasons come from
 * {@link ./armory-model}. A control's reason is its label's companion text, so a disabled
 * button names what is missing (`08` §12: never colour alone).
 */

import { CLASS_DEFS, classById, critStatInert } from "@/content/classes";
import {
  affixById,
  baseItemById,
  GEAR_AWAKEN_MAX,
  GLYPH_CAPACITY,
  GLYPH_FUSE_INK,
  GLYPH_LEVEL_MAX,
  GLYPH_REROLL_INK,
  glyphSocketsOf,
  glyphStatEntries,
  isGlyphMainTrait,
  isGlyphTrait,
  MASTERY_RANK_VICTORIES,
  masteryRankOf,
  signatureTraitById,
  signatureTraitOf,
  awakenSealCost,
  INVENTORY_CAPACITY,
  itemStatEntries,
  levelCapOf,
  REPAIR_SIGILS,
  resetFloorOf,
  upgradeOdds,
  type BuildEntry,
} from "@/content/gear";
import { GEAR_RARITIES, GEAR_SLOTS, type GearRarity, type GearSlot } from "@/content/keys";
import type { GearItemView, GlyphView, ProfileReadModel } from "@/core/contracts";
import {
  DEFAULT_LOCALE,
  fill,
  formatNumber,
  gearAmountsText,
  gearRarityWord,
  gearStrings,
  pickLocalized,
  type Locale,
} from "../../root/kit";
import {
  awakenCostOf,
  balancesOf,
  refundOf,
  rerollCostOf,
  shortfallOf,
  upgradeCostOf,
  type Amounts,
} from "./armory-model";
import type { ArmoryBagTab, ArmoryDone, ArmoryState } from "./armory-store";
import { armoryStrings, type ArmoryStrings } from "./armory-strings";

/** One item as a list row or a doll cell shows it. */
export interface ArmoryChip {
  readonly uid: number;
  readonly name: string;
  readonly rarity: GearRarity;
  /** The rarity as a word: colour never carries it alone (`08` §12). */
  readonly rarityWord: string;
  readonly slotWord: string;
  readonly slot: GearSlot;
  /** The drawn gear-slot icon id (`gear_<slot>`). */
  readonly iconId: string;
  /** The rarity's mark glyph (`RARITY_MARK`). */
  readonly rarityMark: string;
  readonly level: number;
  readonly selected: boolean;
  /** The first letter of the class an item of another class belongs to, else `null`. */
  readonly otherClassLetter: string | null;
}

export interface ArmorySlotView {
  readonly slot: GearSlot;
  readonly label: string;
  readonly item: ArmoryChip | null;
  readonly selected: boolean;
}

/** One stat line of the card: `word · label +value`, with the next level's value greyed. */
export interface ArmoryLineView {
  readonly id: string;
  /** The affix word, or `null` for the implicit line. */
  readonly word: string | null;
  readonly label: string;
  readonly value: string;
  /** The next level's value, or `null` at the maximum. */
  readonly next: string | null;
  /** The index a reroll replaces, or `null` for the implicit (it is never rerolled). */
  readonly affixIndex: number | null;
  /** "No effect for the {class}" when the viewed class's crit ceiling voids the stat (`R-20.12`). */
  readonly inert: string | null;
}

/** A card control: enabled, its label, and why it is not enabled. */
export interface ArmoryActionView {
  readonly enabled: boolean;
  readonly label: string;
  readonly reason: string | null;
  /** The price or the refund line shown beside the control, or `null`. */
  readonly amountText: string | null;
}

/** One glyph row of a weapon card (`R-23.40`): its name, its sub-trait and its three controls. */
export interface ArmoryGlyphView {
  readonly uid: number;
  readonly name: string;
  readonly subText: string;
  /** Socket (a loose glyph) or Remove (a socketed one). */
  readonly place: ArmoryActionView & { readonly target: number | null };
  readonly fuse: ArmoryActionView;
  readonly reroll: ArmoryActionView;
}

/** `R-23.40` — a weapon card's glyph panel: the socketed glyphs, their lines, and the loose glyphs. */
export interface ArmoryGlyphPanel {
  readonly heading: string;
  readonly socketed: readonly ArmoryGlyphView[];
  /** The socketed glyphs' summed stat lines, each held to its trait cap. */
  readonly lines: readonly {
    readonly id: string;
    readonly label: string;
    readonly value: string;
  }[];
  readonly loose: readonly ArmoryGlyphView[];
  /** Shown when the player holds no glyph at all. */
  readonly emptyText: string | null;
  /** `R-23.43` — the weapon base's mastery: its rank, then the next rank's reward or that it is done. */
  readonly mastery: readonly string[];
}

export interface ArmoryCardView {
  readonly uid: number;
  readonly name: string;
  readonly rarity: GearRarity;
  readonly rarityWord: string;
  readonly rarityMark: string;
  readonly iconId: string;
  readonly slotWord: string;
  readonly classText: string;
  readonly weaponWord: string | null;
  readonly levelText: string;
  readonly level: number;
  readonly maxed: boolean;
  /** `R-23.35` — awakening stars; `starsMark` draws them (`★★☆`), `starsText` says them. */
  readonly awakening: number;
  readonly starsMark: string;
  readonly starsText: string;
  /** `R-23.35` — the Awaken control, shown only at the level cap below the last star. */
  readonly awaken: ArmoryActionView | null;
  readonly equippedHere: boolean;
  readonly lines: readonly ArmoryLineView[];
  readonly rerollsText: string;
  /** `R-23.26` — the item is broken; `brokenText` says what that means. */
  readonly broken: boolean;
  readonly brokenText: string | null;
  /** `R-23.24` — the next attempt's odds, or `null` at the maximum. */
  readonly oddsText: string | null;
  /** `Equip` or `Unequip`, whichever applies. */
  readonly equip: ArmoryActionView & {
    readonly mode: "equip" | "unequip";
    readonly slot: GearSlot;
  };
  readonly upgrade: ArmoryActionView;
  readonly reroll: ArmoryActionView;
  /** `R-23.27` — the repair control, shown only for a broken item. */
  readonly repair: ArmoryActionView | null;
  readonly salvage: ArmoryActionView & { readonly confirm: boolean };
  /** The salvage confirm dialog's sentence, while it is open. */
  readonly confirmMessage: string | null;
  /** `R-23.40` — the glyph panel, on a weapon only. */
  readonly glyphs: ArmoryGlyphPanel | null;
}

/** `08` §16.2 — the batch salvage control: the items it would take and its confirm dialog. */
export interface ArmoryBatchView extends ArmoryActionView {
  readonly uids: readonly number[];
  /** The confirm dialog's sentence, while it is open. */
  readonly confirmMessage: string | null;
}

export interface ArmoryView {
  readonly classes: readonly {
    readonly id: string;
    readonly name: string;
    readonly selected: boolean;
  }[];
  readonly slots: readonly ArmorySlotView[];
  /** `08` §16.2 — the inventory window's tabs, in order. */
  readonly bagTabs: readonly {
    readonly id: ArmoryBagTab;
    readonly label: string;
    readonly selected: boolean;
  }[];
  readonly bagTab: ArmoryBagTab;
  /** The Materials tab: each material held, the loose marks first against their cap. */
  readonly materialRows: readonly {
    readonly id: string;
    readonly name: string;
    readonly amount: string;
    readonly shape: "gold" | "diamond" | "round" | "ink";
  }[];
  /** `R-23.41` — the loose-mark cap, and how many marks sit in weapons. */
  readonly marksNote: string;
  readonly inventory: readonly ArmoryChip[];
  readonly batch: ArmoryBatchView;
  /** `n / INVENTORY_CAPACITY`. */
  readonly countText: string;
  readonly over: boolean;
  /** The Slot filter button's text, `Slot: <current>`. */
  readonly slotFilterText: string;
  /** The slot the Slot filter button selects next (`null` wraps to All). */
  readonly slotNext: GearSlot | null;
  readonly slotOptions: readonly { readonly id: string; readonly label: string }[];
  readonly rarityOptions: readonly {
    readonly id: string;
    readonly label: string;
    readonly mark: string;
  }[];
  readonly gold: string;
  readonly shards: string;
  readonly cores: string;
  /** `R-23.27` — Mending Sigils held. */
  readonly sigils: string;
  /** `R-23.37` — Warden Seals held. */
  readonly wardenSeals: string;
  /** `R-23.37` — Hardened Seals held. */
  readonly hardenedSeals: string;
  /** `R-23.41` — ink held. */
  readonly ink: string;
  readonly card: ArmoryCardView | null;
}

export const FILTER_ALL = "all";

/** The rarity chip marks of `08` §16.2; the rarity word always travels with them. */
export const RARITY_MARK: Readonly<Record<GearRarity, string>> = {
  common: "◇",
  rare: "◆",
  epic: "✦",
  ultimate: "★",
};

function baseName(baseId: string, locale: Locale): string {
  const base = baseItemById(baseId);
  return base === undefined ? baseId : pickLocalized(locale, base.displayName, base.nameZhHant);
}

function className(classId: string, locale: Locale): string {
  const def = classById(classId);
  return def === undefined ? classId : pickLocalized(locale, def.displayName, def.nameZhHant);
}

/** The class's hero, who holds or may hold an item (`DECISIONS.md` D-562). */
function heroName(classId: string, locale: Locale): string {
  const def = classById(classId);
  return def === undefined ? classId : pickLocalized(locale, def.heroName, def.heroNameZhHant);
}

/** The stat's label (`21` §3.5); an element line names its element. */
function statLabel(entry: BuildEntry, t: ArmoryStrings): string {
  const key =
    entry.stat === "elementPct" && entry.element !== undefined
      ? `element_${entry.element}`
      : `stat_${entry.stat}`;
  return (t as Readonly<Record<string, string>>)[key] ?? entry.stat;
}

/**
 * A stat value for display: a flat Max HP in points, HP regen per second, every other stat as a
 * percentage (a chance and the crit multiplier are fractions; `R-22.5`).
 */
function statValue(entry: BuildEntry, locale: Locale): string {
  const round1 = (n: number): string => formatNumber(Math.round(n * 10) / 10, locale);
  if (entry.stat === "maxHealthFlat") return `+${round1(entry.value)}`;
  if (entry.stat === "healthRegenPerSecond") return `+${round1(entry.value)}/s`;
  return `+${round1(entry.value * 100)}%`;
}

/** "Need 4 more Ember Shards and 10 more Gold" for what `need` lacks. */
function shortfallText(need: Amounts, t: ArmoryStrings, locale: Locale): string {
  const g = gearStrings(locale);
  const parts: string[] = [];
  const add = (amount: number, what: string): void => {
    if (amount > 0) parts.push(fill(t.moreOf, { amount: formatNumber(amount, locale), what }));
  };
  add(need.ember_shard, g.emberShards);
  add(need.aether_core, g.aetherCores);
  add(need.gold, g.gold);
  return fill(t.need, { list: parts.join(t.and) });
}

function chip(
  item: GearItemView,
  selectedUid: number | null,
  classId: string,
  t: ArmoryStrings,
  locale: Locale,
): ArmoryChip {
  const base = baseItemById(item.baseId);
  const owner = base?.classId;
  return {
    uid: item.uid,
    name: baseName(item.baseId, locale),
    rarity: item.rarity,
    rarityWord: gearRarityWord(item.rarity, locale),
    slotWord: base === undefined ? "" : t[`slot_${base.slot}`],
    slot: base?.slot ?? "weapon",
    iconId: `gear_${base?.slot ?? "weapon"}`,
    rarityMark: RARITY_MARK[item.rarity],
    level: item.upgradeLevel,
    selected: item.uid === selectedUid,
    otherClassLetter:
      owner === undefined || owner === classId
        ? null
        : className(owner, locale).charAt(0).toUpperCase(),
  };
}

/** Every uid held in any class's equipped set, with the class that holds it. */
function holderOf(profile: ProfileReadModel, uid: number): string | null {
  for (const [classId, slots] of Object.entries(profile.inventory.equipped)) {
    if (Object.values(slots).includes(uid)) return classId;
  }
  return null;
}

function linesOf(
  item: GearItemView,
  classId: string,
  t: ArmoryStrings,
  locale: Locale,
): ArmoryLineView[] {
  const viewed = classById(classId);
  const inertOf = (entry: BuildEntry): string | null =>
    critStatInert(viewed, entry.stat)
      ? fill(t.noEffectFor, { class: className(classId, locale) })
      : null;
  // A broken item's lines are shown as a repair restores them; the card labels it broken (R-23.26).
  const now = itemStatEntries({ ...item, broken: false });
  const max = levelCapOf(item.awakening);
  const next =
    item.upgradeLevel < max
      ? itemStatEntries({ ...item, broken: false, upgradeLevel: item.upgradeLevel + 1 })
      : null;
  const lines: ArmoryLineView[] = [];
  let entryIndex = 0;
  const first = now[0];
  if (first !== undefined) {
    const nextEntry = next?.[0];
    lines.push({
      id: "implicit",
      word: null,
      label: statLabel(first, t),
      value: statValue(first, locale),
      next: nextEntry === undefined ? null : statValue(nextEntry, locale),
      affixIndex: null,
      inert: inertOf(first),
    });
    entryIndex = 1;
  }
  item.affixes.forEach((roll, index) => {
    const affix = affixById(roll.affixId);
    const entry = now[entryIndex];
    if (affix === undefined || entry === undefined) return;
    const nextEntry = next?.[entryIndex];
    entryIndex += 1;
    lines.push({
      id: `affix-${index}`,
      word: pickLocalized(locale, affix.displayName, affix.nameZhHant),
      label: statLabel(entry, t),
      value: statValue(entry, locale),
      next: nextEntry === undefined ? null : statValue(nextEntry, locale),
      affixIndex: index,
      inert: inertOf(entry),
    });
  });
  return lines;
}

function unequippedCount(profile: ProfileReadModel): number {
  const held = new Set<number>();
  for (const slots of Object.values(profile.inventory.equipped)) {
    for (const uid of Object.values(slots)) held.add(uid);
  }
  return profile.inventory.items.filter((item) => !held.has(item.uid)).length;
}

function cardOf(
  item: GearItemView,
  profile: ProfileReadModel,
  state: Pick<ArmoryState, "classId" | "rerollIndex" | "confirming">,
  t: ArmoryStrings,
  locale: Locale,
): ArmoryCardView {
  const base = baseItemById(item.baseId);
  const slot = base?.slot ?? "weapon";
  const holder = holderOf(profile, item.uid);
  const equippedHere = holder === state.classId;
  const held = balancesOf(profile.inventory, profile.goldBalance);
  const cap = levelCapOf(item.awakening);
  const maxed = item.upgradeLevel >= cap;
  const name = baseName(item.baseId, locale);

  let equipReason: string | null = null;
  if (equippedHere) {
    if (unequippedCount(profile) >= INVENTORY_CAPACITY) equipReason = t.inventoryFull;
  } else if (holder !== null) {
    equipReason = fill(t.equippedBy, { class: heroName(holder, locale) });
  } else if (base?.classId !== undefined && base.classId !== state.classId) {
    equipReason = fill(t.classOnly, { class: heroName(base.classId, locale) });
  }

  const upCost = upgradeCostOf(item);
  const upShort = upCost === null ? null : shortfallOf(upCost, held);
  const upReason =
    upCost === null
      ? null
      : item.broken
        ? t.upgradeBroken
        : upShort === null
          ? null
          : shortfallText(upShort, t, locale);
  const odds = upgradeOdds(item.upgradeLevel);
  const floor = resetFloorOf(item.awakening);
  const awCost = maxed ? awakenCostOf(item) : null;
  const awShort = awCost === null ? null : shortfallOf(awCost, held);
  // R-23.37: the seals this awakening also takes; a shortfall in them is named after the materials.
  const awSeals = awCost === null ? null : awakenSealCost(item.awakening);
  const sealParts: string[] = [];
  const sealShort: string[] = [];
  if (awSeals !== null) {
    const g = gearStrings(locale);
    const pairs = [
      [awSeals.warden, profile.inventory.wardenSeals, g.wardenSeals],
      [awSeals.hardened, profile.inventory.hardenedSeals, g.hardenedSeals],
    ] as const;
    for (const [need, have, what] of pairs) {
      if (need <= 0) continue;
      sealParts.push(`${formatNumber(need, locale)} ${what}`);
      if (have < need)
        sealShort.push(fill(t.moreOf, { amount: formatNumber(need - have, locale), what }));
    }
  }
  const awReason = item.broken
    ? t.awakenBroken
    : awShort !== null
      ? shortfallText(awShort, t, locale)
      : sealShort.length > 0
        ? fill(t.need, { list: sealShort.join(t.and) })
        : null;
  const sigilsHeld = profile.inventory.mendingSigils;
  const rrCost = rerollCostOf(item);
  const rrShort = shortfallOf(rrCost, held);
  const rerollReason =
    state.rerollIndex === null
      ? t.rerollSelect
      : rrShort === null
        ? null
        : shortfallText(rrShort, t, locale);
  const lines = linesOf(item, state.classId, t, locale);
  const pickedWord = lines.find((line) => line.affixIndex === state.rerollIndex)?.word ?? null;
  const refund = refundOf(item);
  const refundText = gearAmountsText(refund, locale);

  return {
    uid: item.uid,
    name,
    rarity: item.rarity,
    rarityWord: gearRarityWord(item.rarity, locale),
    rarityMark: RARITY_MARK[item.rarity],
    iconId: `gear_${slot}`,
    slotWord: t[`slot_${slot}`],
    classText:
      base?.classId === undefined
        ? t.anyClass
        : fill(t.classOnly, { class: heroName(base.classId, locale) }),
    weaponWord: base?.weaponType === undefined ? null : t[`weapon_${base.weaponType}`],
    level: item.upgradeLevel,
    levelText: `${t.levelShort} +${item.upgradeLevel} / ${cap}`,
    maxed,
    awakening: item.awakening,
    starsMark: "★".repeat(item.awakening) + "☆".repeat(GEAR_AWAKEN_MAX - item.awakening),
    starsText: fill(t.stars, { stars: item.awakening, max: GEAR_AWAKEN_MAX }),
    awaken:
      awCost === null
        ? null
        : {
            enabled: awReason === null,
            label: t.awaken,
            reason: awReason,
            amountText: `${[gearAmountsText(awCost, locale), ...sealParts].join(" · ")} · ${fill(
              t.awakenLine,
              {
                cap: levelCapOf(item.awakening + 1),
              },
            )}`,
          },
    equippedHere,
    lines,
    rerollsText: `${t.rerolls}: ${item.rerolls}`,
    broken: item.broken,
    brokenText: item.broken ? t.brokenLine : null,
    oddsText:
      upCost === null
        ? null
        : fill(t.oddsLine, {
            odds:
              odds === null
                ? t.oddsSafe
                : fill(floor === 0 ? t.odds : t.oddsAwakened, {
                    success: odds[0],
                    fail: odds[1],
                    reset: odds[2],
                    brk: odds[3],
                    floor,
                  }),
          }),
    equip: {
      mode: equippedHere ? "unequip" : "equip",
      slot,
      enabled: equipReason === null,
      label: equippedHere ? t.unequip : t.equip,
      reason: equipReason,
      amountText: null,
    },
    upgrade: {
      enabled: upCost !== null && upReason === null,
      label: upCost === null ? t.upgradeMax : t.upgrade,
      reason: upReason,
      amountText: upCost === null ? null : gearAmountsText(upCost, locale),
    },
    repair: item.broken
      ? {
          enabled: sigilsHeld >= REPAIR_SIGILS,
          label: t.repair,
          reason: sigilsHeld >= REPAIR_SIGILS ? null : t.repairNoSigil,
          amountText: fill(t.repairCost, {
            amount: formatNumber(REPAIR_SIGILS, locale),
            held: formatNumber(sigilsHeld, locale),
          }),
        }
      : null,
    reroll: {
      enabled: rerollReason === null,
      label: pickedWord === null ? t.reroll : `${t.reroll}: ${pickedWord}`,
      reason: rerollReason,
      amountText: gearAmountsText(rrCost, locale),
    },
    salvage: {
      enabled: holder === null,
      label: t.salvage,
      reason: holder === null ? null : t.salvageEquipped,
      amountText: refundText,
      // `08` §16.2: Epic and Ultimate items ask for confirmation.
      confirm: item.rarity === "epic" || item.rarity === "ultimate",
    },
    confirmMessage: state.confirming ? fill(t.confirmMessage, { name, refund: refundText }) : null,
    glyphs: slot === "weapon" ? glyphPanelOf(item, profile, t, locale) : null,
  };
}

/** A glyph trait's label: a signature trait's name (`R-23.43`), else `stat_<key>`, else the key. */
function traitLabel(trait: string, t: ArmoryStrings, locale: Locale): string {
  const signature = signatureTraitById(trait);
  if (signature !== undefined) {
    return pickLocalized(locale, signature.displayName, signature.nameZhHant);
  }
  return (t as Readonly<Record<string, string>>)[`stat_${trait}`] ?? trait;
}

/** `R-23.43` — the mastery lines of weapon base `baseId`: its rank, then the next rank's reward. */
function masteryLinesOf(
  baseId: string,
  profile: ProfileReadModel,
  t: ArmoryStrings,
  locale: Locale,
): readonly string[] {
  const signature = signatureTraitOf(baseId);
  if (signature === undefined) return [];
  const victories = profile.inventory.mastery[baseId] ?? 0;
  const rank = masteryRankOf(victories);
  const head = fill(t.masteryHead, {
    rank,
    ranks: MASTERY_RANK_VICTORIES.length,
    victories: formatNumber(victories, locale),
  });
  const next = MASTERY_RANK_VICTORIES[rank];
  if (next === undefined) return [head, t.masteryDone];
  return [
    head,
    fill(t.masteryNext, {
      victories: formatNumber(next, locale),
      level: rank + 1,
      trait: traitLabel(signature.id, t, locale),
    }),
  ];
}

/** `R-23.40`, `R-23.41` — the glyph panel of weapon `item`. */
function glyphPanelOf(
  item: GearItemView,
  profile: ProfileReadModel,
  t: ArmoryStrings,
  locale: Locale,
): ArmoryGlyphPanel {
  const inv = profile.inventory;
  const g = gearStrings(locale);
  const sockets = glyphSocketsOf(item.awakening);
  const socketed = inv.glyphs.filter((glyph) => glyph.socketedIn === item.uid);
  const loose = inv.glyphs.filter((glyph) => glyph.socketedIn === null);
  const inkText = (amount: number): string => `${formatNumber(amount, locale)} ${g.ink}`;
  const inkReason = (amount: number): string | null =>
    inv.ink >= amount
      ? null
      : fill(t.need, {
          list: fill(t.moreOf, { amount: formatNumber(amount - inv.ink, locale), what: g.ink }),
        });

  const rowOf = (glyph: GlyphView): ArmoryGlyphView => {
    const isSocketed = glyph.socketedIn === item.uid;
    const fuseInk =
      glyph.level < GLYPH_LEVEL_MAX ? (GLYPH_FUSE_INK[glyph.level - 1] ?? null) : null;
    const partner = loose.some(
      (other) =>
        other.uid !== glyph.uid && other.trait === glyph.trait && other.level === glyph.level,
    );
    const fitsBase = signatureTraitById(glyph.trait)?.baseId ?? item.baseId;
    const placeReason = isSocketed
      ? loose.length >= GLYPH_CAPACITY
        ? t.glyphLooseFull
        : null
      : fitsBase !== item.baseId
        ? fill(t.glyphWrongBase, { name: baseName(fitsBase, locale) })
        : socketed.length >= sockets
          ? t.glyphNoSocket
          : null;
    const fuseReason =
      fuseInk === null ? t.maxLevelLine : !partner ? t.glyphNoPartner : inkReason(fuseInk);
    const rerollReason = inkReason(GLYPH_REROLL_INK);
    return {
      uid: glyph.uid,
      name: fill(t.glyphName, { trait: traitLabel(glyph.trait, t, locale), level: glyph.level }),
      subText: fill(t.glyphSub, { sub: traitLabel(glyph.sub, t, locale) }),
      place: {
        target: isSocketed ? null : item.uid,
        enabled: placeReason === null,
        label: isSocketed ? t.glyphRemove : t.glyphSocket,
        reason: placeReason,
        amountText: null,
      },
      fuse: {
        enabled: fuseReason === null,
        label: t.glyphFuse,
        reason: fuseReason,
        amountText: fuseInk === null ? null : inkText(fuseInk),
      },
      reroll: {
        enabled: rerollReason === null,
        label: t.glyphReroll,
        reason: rerollReason,
        amountText: inkText(GLYPH_REROLL_INK),
      },
    };
  };

  const entries = glyphStatEntries(
    socketed.flatMap((glyph) =>
      isGlyphMainTrait(glyph.trait) && isGlyphTrait(glyph.sub)
        ? [{ trait: glyph.trait, level: glyph.level, sub: glyph.sub }]
        : [],
    ),
    item.baseId,
  );
  return {
    heading: fill(t.glyphsHead, { used: socketed.length, sockets }),
    socketed: socketed.map(rowOf),
    lines: entries.map((entry) => ({
      id: `glyph-${entry.stat}`,
      label: statLabel(entry, t),
      value: statValue(entry, locale),
    })),
    loose: loose.map(rowOf),
    emptyText: inv.glyphs.length === 0 ? t.glyphsNone : null,
    mastery: masteryLinesOf(item.baseId, profile, t, locale),
  };
}

/**
 * `08` §16.2 — batch salvage takes the shown (unequipped, filtered) items, except any item
 * upgraded, awakened or holding a glyph; under the All rarity filter only Common and Rare.
 */
function batchOf(
  shown: readonly GearItemView[],
  profile: ProfileReadModel,
  state: Pick<ArmoryState, "rarityFilter"> & Partial<Pick<ArmoryState, "batchConfirming">>,
  t: ArmoryStrings,
  locale: Locale,
): ArmoryBatchView {
  const glyphed = new Set(profile.inventory.glyphs.map((glyph) => glyph.socketedIn));
  const taken = shown.filter(
    (item) =>
      (state.rarityFilter !== null || item.rarity === "common" || item.rarity === "rare") &&
      item.upgradeLevel === 0 &&
      item.awakening === 0 &&
      !glyphed.has(item.uid),
  );
  const refund = { ember_shard: 0, aether_core: 0, gold: 0 };
  for (const item of taken) {
    const back = refundOf(item);
    refund.ember_shard += back.ember_shard;
    refund.aether_core += back.aether_core;
    refund.gold += back.gold;
  }
  const refundText = gearAmountsText(refund, locale);
  const items = (count: number): string => (count === 1 ? t.itemOne : t.itemMany);
  const parts = GEAR_RARITIES.flatMap((rarity) => {
    const count = taken.filter((item) => item.rarity === rarity).length;
    return count === 0
      ? []
      : [
          fill(t.batchPart, {
            count: formatNumber(count, locale),
            rarity: gearRarityWord(rarity, locale),
          }),
        ];
  });
  return {
    uids: taken.map((item) => item.uid),
    enabled: taken.length > 0,
    label: t.batchSalvage,
    reason: taken.length > 0 ? null : t.batchNone,
    amountText:
      taken.length === 0
        ? null
        : fill(t.batchAmount, {
            count: formatNumber(taken.length, locale),
            items: items(taken.length),
            refund: refundText,
          }),
    confirmMessage:
      state.batchConfirming === true && taken.length > 0
        ? fill(t.batchMessage, { list: parts.join(t.and), refund: refundText })
        : null,
  };
}

/** The whole tab for `state`. */
export function buildArmoryView(
  state: Pick<
    ArmoryState,
    | "profile"
    | "classId"
    | "selectedUid"
    | "slotFilter"
    | "rarityFilter"
    | "rerollIndex"
    | "confirming"
  > &
    Partial<Pick<ArmoryState, "batchConfirming" | "bagTab">>,
  locale: Locale = DEFAULT_LOCALE,
): ArmoryView {
  const t = armoryStrings(locale);
  const { profile, classId } = state;
  const equipped = profile.inventory.equipped[classId] ?? {};
  const byUid = new Map(profile.inventory.items.map((item) => [item.uid, item] as const));
  const slots: ArmorySlotView[] = (classById(classId)?.slots ?? []).map((slot) => {
    const uid = (equipped as Readonly<Record<string, number>>)[slot];
    const item = uid === undefined ? undefined : byUid.get(uid);
    return {
      slot,
      label: t[`slot_${slot}`],
      item: item === undefined ? null : chip(item, state.selectedUid, classId, t, locale),
      selected: item !== undefined && item.uid === state.selectedUid,
    };
  });

  const held = new Set<number>();
  for (const set of Object.values(profile.inventory.equipped)) {
    for (const uid of Object.values(set)) held.add(uid);
  }
  const unequipped = profile.inventory.items.filter((item) => !held.has(item.uid));
  const bagTab = state.bagTab ?? "weapons";
  // `08` §16.2: the Weapons tab holds the weapon slot, Apparel every other slot.
  const tabSlots = GEAR_SLOTS.filter((slot) => (slot === "weapon") === (bagTab === "weapons"));
  const shown = unequipped
    .filter((item) => {
      if (bagTab === "materials") return false;
      if (state.rarityFilter !== null && item.rarity !== state.rarityFilter) return false;
      const slot = baseItemById(item.baseId)?.slot;
      return slot !== undefined && tabSlots.includes(slot) && (state.slotFilter ?? slot) === slot;
    })
    // `08` §16.2: rarity first (best first), then drop order (ascending uid).
    .sort(
      (a, b) => GEAR_RARITIES.indexOf(b.rarity) - GEAR_RARITIES.indexOf(a.rarity) || a.uid - b.uid,
    );
  const inventory = shown.map((item) => chip(item, state.selectedUid, classId, t, locale));

  const selected = state.selectedUid === null ? undefined : byUid.get(state.selectedUid);
  return {
    classes: CLASS_DEFS.map((def) => ({
      id: def.id,
      name: pickLocalized(locale, def.displayName, def.nameZhHant),
      selected: def.id === classId,
    })),
    slots,
    bagTabs: (["materials", "weapons", "apparel"] as const).map((id) => ({
      id,
      label: { materials: t.materials, weapons: t.tabWeapons, apparel: t.tabApparel }[id],
      selected: id === bagTab,
    })),
    bagTab,
    materialRows: materialRowsOf(profile, locale),
    marksNote: fill(t.marksNote, {
      cap: formatNumber(GLYPH_CAPACITY, locale),
      socketed: formatNumber(
        profile.inventory.glyphs.filter((glyph) => glyph.socketedIn !== null).length,
        locale,
      ),
      ink: gearStrings(locale).ink,
    }),
    inventory,
    batch: batchOf(shown, profile, state, t, locale),
    countText: `${formatNumber(unequipped.length, locale)} / ${formatNumber(INVENTORY_CAPACITY, locale)}`,
    over: unequipped.length > INVENTORY_CAPACITY,
    slotFilterText: `${t.filterSlot}: ${
      state.slotFilter === null ? t.filterAll : t[`slot_${state.slotFilter}`]
    }`,
    slotNext:
      state.slotFilter === null
        ? (tabSlots[0] ?? null)
        : (tabSlots[tabSlots.indexOf(state.slotFilter) + 1] ?? null),
    slotOptions: [
      { id: FILTER_ALL, label: t.filterAll },
      ...GEAR_SLOTS.map((slot) => ({ id: slot, label: t[`slot_${slot}`] })),
    ],
    rarityOptions: [
      { id: FILTER_ALL, label: t.filterAll, mark: t.filterAll },
      ...GEAR_RARITIES.map((rarity) => ({
        id: rarity,
        label: gearRarityWord(rarity, locale),
        mark: RARITY_MARK[rarity],
      })),
    ],
    gold: formatNumber(profile.goldBalance, locale),
    shards: formatNumber(profile.inventory.emberShards, locale),
    cores: formatNumber(profile.inventory.aetherCores, locale),
    sigils: formatNumber(profile.inventory.mendingSigils, locale),
    wardenSeals: formatNumber(profile.inventory.wardenSeals, locale),
    hardenedSeals: formatNumber(profile.inventory.hardenedSeals, locale),
    ink: formatNumber(profile.inventory.ink, locale),
    card: selected === undefined ? null : cardOf(selected, profile, state, t, locale),
  };
}

/** `08` §16.2 — the Materials tab's rows: loose marks against their cap, then each material. */
function materialRowsOf(profile: ProfileReadModel, locale: Locale): ArmoryView["materialRows"] {
  const t = armoryStrings(locale);
  const g = gearStrings(locale);
  const inv = profile.inventory;
  const n = (value: number): string => formatNumber(value, locale);
  const loose = inv.glyphs.filter((glyph) => glyph.socketedIn === null).length;
  return [
    { id: "marks", name: t.marks, amount: `${n(loose)} / ${n(GLYPH_CAPACITY)}`, shape: "ink" },
    { id: "ink", name: g.ink, amount: n(inv.ink), shape: "ink" },
    { id: "shards", name: g.emberShards, amount: n(inv.emberShards), shape: "diamond" },
    { id: "cores", name: g.aetherCores, amount: n(inv.aetherCores), shape: "round" },
    { id: "sigils", name: t.sigils, amount: n(inv.mendingSigils), shape: "round" },
    { id: "warden-seals", name: g.wardenSeals, amount: n(inv.wardenSeals), shape: "round" },
    { id: "hardened-seals", name: g.hardenedSeals, amount: n(inv.hardenedSeals), shape: "round" },
  ];
}

/** The toast sentence of each committed action, looked up by the action's kind (NS-1). */
const DONE_TEXT: {
  readonly [K in ArmoryDone["kind"]]: (
    done: Extract<ArmoryDone, { kind: K }>,
    name: string,
    locale: Locale,
  ) => string;
} = {
  equipped: (_done, name, locale) => fill(armoryStrings(locale).toastEquipped, { name }),
  unequipped: (_done, name, locale) => fill(armoryStrings(locale).toastUnequipped, { name }),
  upgraded: (done, name, locale) => {
    const t = armoryStrings(locale);
    const text = {
      success: t.toastUpgraded,
      fail: t.toastUpgradeFail,
      reset: done.level === 0 ? t.toastUpgradeReset : t.toastUpgradeResetFloor,
      break: t.toastUpgradeBreak,
    }[done.outcome];
    return fill(text, { name, level: done.level });
  },
  awakened: (done, name, locale) =>
    fill(armoryStrings(locale).toastAwakened, {
      name,
      stars: done.stars,
      cap: levelCapOf(done.stars),
    }),
  repaired: (_done, name, locale) => fill(armoryStrings(locale).toastRepaired, { name }),
  rerolled: (done, _name, locale) => {
    const word = (id: string): string => {
      const affix = affixById(id);
      return affix === undefined ? id : pickLocalized(locale, affix.displayName, affix.nameZhHant);
    };
    return fill(armoryStrings(locale).toastRerolled, { from: word(done.from), to: word(done.to) });
  },
  glyph: (done, name, locale) => {
    const t = armoryStrings(locale);
    const text = {
      socketed: t.toastGlyphSocketed,
      unsocketed: t.toastGlyphUnsocketed,
      fused: t.toastGlyphFused,
      rerolled: t.toastGlyphRerolled,
    }[done.action];
    return fill(text, {
      name,
      trait: traitLabel(done.trait, t, locale),
      level: done.level,
      sub: traitLabel(done.sub, t, locale),
    });
  },
  batchSalvaged: (done, _name, locale) => {
    const t = armoryStrings(locale);
    return fill(t.toastBatchSalvaged, {
      count: formatNumber(done.count, locale),
      items: done.count === 1 ? t.itemOne : t.itemMany,
      refund: gearAmountsText(done.refund, locale),
    });
  },
  salvaged: (done, name, locale) =>
    fill(armoryStrings(locale).toastSalvaged, {
      name,
      refund: gearAmountsText(done.refund, locale),
    }),
};

/** The toast sentence after a committed action. */
export function armoryDoneText(done: ArmoryDone, locale: Locale = DEFAULT_LOCALE): string {
  const name = baseName(done.baseId, locale);
  const text = DONE_TEXT[done.kind] as (d: ArmoryDone, n: string, l: Locale) => string;
  return text(done, name, locale);
}

/** `R-23.24` — whether the toast reports an upgrade attempt that did not succeed (fail, reset or break). */
export function armoryDoneFailed(done: ArmoryDone): boolean {
  return "outcome" in done && done.outcome !== "success";
}
