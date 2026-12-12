/**
 * `ui/hub/hub-view` — the view-models of Camp and the Collection
 * (`08` §4.2, §5.1, §5.3). Every figure is a formatting of an authored record or a profile value;
 * none is a game rule. Locked means "not in `ownedCreatureIds`" (`R-15.7`).
 */

import { ABILITY_DEFS, type AbilityDef } from "@/content/abilities";
import { classById, type WeaponType } from "@/content/classes";
import type { DashStyleKey } from "@/content/keys";
import type { CharacterDef } from "@/content/creatures";
import { DEFAULT_MAP_ID, requireMap } from "@/content/maps";
import { UNLOCK_DEFS, type UnlockDef } from "@/content/meta";
import { pickLocalized, type Locale } from "../root/kit";
import { UPGRADE_DEFS } from "@/content/upgrades";

/** An ability row: name, element and copy, or the bare id when no record exists. */
export interface AbilityRowView {
  readonly name: string;
  readonly element: string;
  readonly description: string;
  /** The ability record's icon id; `null` when no record exists. */
  readonly iconId: string | null;
}

/** One class trait: a stat modifier, as a signed whole percentage. */
export interface TraitView {
  /** The modifier's stat key (`UpgradeStatKey`). */
  readonly stat: string;
  /** Signed percentage points, rounded: `0.25` is `25`, `-0.3475` is `-35`. */
  readonly percent: number;
}

/** One creature, as the roster and the detail panel draw it. */
export interface CreatureCardView {
  readonly id: string;
  /** The played class's hero name (`ClassDef.heroName`); the creature's name when the class has no record. */
  readonly name: string;
  readonly description: string;
  /** The played class's display name (`R-20.1`). */
  readonly className: string;
  /** The played class's one-line role (`04` §15.4). */
  readonly roleLine: string;
  /** `CharacterDef.modelId`; keys the chip palette. */
  readonly modelId: string;
  readonly locked: boolean;
  /** The unlock requirement text; shown on a locked creature's banner and Select label. */
  readonly requirement: string;
  readonly maxHealth: string;
  readonly moveSpeed: string;
  /** `R-20.13` — the played class's `attackRangeMax` in metres; `null` when the class has no record. */
  readonly attackRangeM: number | null;
  /** `R-21.2` — the played class's dash style; `null` when the class has no record. */
  readonly dashStyle: DashStyleKey | null;
  /** `R-23.3` — the played class's default weapon type; `null` when the class has no record. */
  readonly weaponType: WeaponType | null;
  /** One line per `statModifiers` entry. */
  readonly modifiers: readonly string[];
  /** `ClassDef.id` of the played class (keys the hero art and frame colour); the creature's `classId` when the class has no record. */
  readonly classId: string;
  /** The class's `statModifiers` as data, for the 職業特性 block; the labels come from the hub strings. */
  readonly traits: readonly TraitView[];
  readonly startingAbility: AbilityRowView;
  /** The always-on passive trait (D-668): its name and what it does, or `null` for a record with none. */
  readonly passive: { readonly name: string; readonly description: string } | null;
  readonly ultimate: AbilityRowView & { readonly cooldown: string };
}

/**
 * The authored text of an unlock requirement: the `requirementText` of the `UnlockDef` with
 * that id (`R-15.7`, `05` §10.1). An id with no record throws, so a content gap is loud.
 */
export function unlockRequirementText(
  unlockRequirementId: string,
  unlocks: readonly UnlockDef[] = UNLOCK_DEFS,
  locale: Locale = "en-US",
): string {
  const def = unlocks.find((candidate) => candidate.id === unlockRequirementId);
  if (def === undefined) {
    throw new Error(`hub: no UnlockDef "${unlockRequirementId}" (R-15.7, 05 §10.1)`);
  }
  return pickLocalized(locale, def.requirementText, def.requirementTextZhHant);
}

function abilityRow(
  abilities: readonly AbilityDef[],
  id: string,
  locale: Locale,
): AbilityRowView & {
  readonly cooldown: string;
} {
  const def = abilities.find((candidate) => candidate.id === id);
  if (def === undefined)
    return { name: id, element: "", description: "", iconId: null, cooldown: "" };
  const seconds = def.ultimateCooldownS ?? def.cooldownS;
  return {
    name: pickLocalized(locale, def.name, def.nameZhHant),
    element: def.element,
    description: pickLocalized(locale, def.description, def.descriptionZhHant),
    iconId: def.iconId,
    cooldown: seconds === undefined ? "" : `${seconds} s`,
  };
}

function modifierLine(modifier: CharacterDef["statModifiers"][number]): string {
  return modifier.mode === "pct"
    ? `${modifier.stat} ${modifier.value >= 0 ? "+" : ""}${Math.round(modifier.value * 100)}%`
    : `${modifier.stat} ${modifier.value >= 0 ? "+" : ""}${modifier.value}`;
}

/** One card per record, in the records' order. */
export function buildCreatureCards(
  defs: readonly CharacterDef[],
  ownedCreatureIds: readonly string[],
  abilities: readonly AbilityDef[] = ABILITY_DEFS,
  locale: Locale = "en-US",
): readonly CreatureCardView[] {
  return defs.map((def) => {
    const ultimate = abilityRow(abilities, def.ultimateId, locale);
    const played = classById(def.classId);
    return {
      id: def.id,
      // The hero's personal name is the character's name; the class is its role label.
      name:
        played === undefined
          ? pickLocalized(locale, def.displayName, def.nameZhHant)
          : pickLocalized(locale, played.heroName, played.heroNameZhHant),
      description: pickLocalized(locale, def.description, def.descriptionZhHant),
      className:
        played === undefined
          ? def.classId
          : pickLocalized(locale, played.displayName, played.nameZhHant),
      roleLine:
        played === undefined ? "" : pickLocalized(locale, played.roleLine, played.roleLineZhHant),
      modelId: def.modelId,
      locked: !ownedCreatureIds.includes(def.id),
      requirement: unlockRequirementText(def.unlockRequirementId, UNLOCK_DEFS, locale),
      maxHealth: String(def.baseMaxHealth),
      moveSpeed: `×${def.baseMoveSpeedMult.toFixed(2)}`,
      attackRangeM: played?.attackRangeMax ?? null,
      dashStyle: played?.dashStyle ?? null,
      weaponType: played?.weaponTypes[0] ?? null,
      modifiers: def.statModifiers.map(modifierLine),
      classId: def.classId,
      traits: def.statModifiers.map((modifier) => ({
        stat: modifier.stat,
        percent: Math.round(modifier.value * 100),
      })),
      startingAbility: abilityRow(abilities, def.startingAbilityId, locale),
      passive: passiveView(def.passiveTraitId, locale),
      ultimate,
    };
  });
}

/** The trait record `traitId` names, localized; `null` for no trait or an id with no record. */
function passiveView(traitId: string | null, locale: Locale): CreatureCardView["passive"] {
  if (traitId === null) return null;
  const def = UPGRADE_DEFS.find((candidate) => candidate.id === traitId);
  if (def === undefined) return null;
  return {
    name: pickLocalized(locale, def.name, def.nameZhHant),
    description: pickLocalized(locale, def.description, def.descriptionZhHant),
  };
}

/** The display names of a map's regions, in route order (`R-13.1`, `R-26.1`, `08` §5.3). */
export function regionNames(
  locale: Locale = "en-US",
  mapId: string = DEFAULT_MAP_ID,
): readonly string[] {
  const map = requireMap(mapId);
  return map.regionOrder.map((id) => {
    const region = map.regions.get(id)!;
    return pickLocalized(locale, region.displayName, region.nameZhHant);
  });
}
