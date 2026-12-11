/**
 * `ui/overlays/level-up/upgrade-copy` — resolves an offered `upgradeDefId` to its card
 * copy (`08` §7.1: name and description from the `UpgradeDef`) and to what the F3 compare
 * row needs (UI v2 C10): the ability an upgrade levels, with its track's effect text
 * (`04` §6), or the abilities an evolution replaces (`R-10.12`). `content` is below `ui`, so
 * this reads the authored records directly and never touches `sim` (IR-5).
 *
 * An effect is read structurally (`"abilityId" in effect`), never by branching on its `kind`
 * (NS-1).
 */

import type { UpgradeCategory } from "@/core/content-enums";
import type { UpgradeDefId } from "@/core/ids";
import { ABILITY_DEFS } from "@/content/abilities";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { firstDrawnIcon, pickLocalized, type Locale } from "../../root/kit";

/** The ability an upgrade touches, as the compare row shows it. */
export interface AbilityTrackCopy {
  readonly abilityId: string;
  /** The ability's content `iconId` (`AbilityDef.iconId`). */
  readonly iconId: string;
  /** The ability's last level (`AbilityDef.levelMax`). */
  readonly levelMax: number;
  readonly name: string;
  /** The zh-Hant-TW name, when the record carries one (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** The track's effect text by level (`04` §6); a level with no entry is absent. */
  readonly effectByLevel: Readonly<Record<number, string>>;
  /** The same text in zh-Hant-TW; a level without localized text is absent. */
  readonly effectByLevelZhHant?: Readonly<Record<number, string>>;
}

/** The authored text and category a card shows. */
export interface UpgradeCopy {
  readonly name: string;
  readonly description: string;
  /** The zh-Hant-TW texts, when the record carries them (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  readonly descriptionZhHant?: string;
  readonly category: UpgradeCategory;
  /** The last level the card's skill or stackable reaches; `null` for a one-off (new ability, evolution). */
  readonly levelMax?: number | null;
  /**
   * The icon the card draws (UI v3 §4.2): the upgrade's own `iconId` when it has a drawn icon,
   * else the icon of the ability it grants or levels, else `null` (the card shows the monogram).
   * Absent on a hand-built record, which reads as `null`.
   */
  readonly iconId?: string | null;
  /** The ability this upgrade grants or levels, or `null`. */
  readonly ability: AbilityTrackCopy | null;
  /** The ingredient abilities an evolution consumes (`R-10.12`); empty otherwise. */
  readonly replaces: readonly string[];
  /** The same names in zh-Hant-TW, each falling back to English; empty with no evolution. */
  readonly replacesZhHant?: readonly string[];
  /** `R-21.14` — the arrow attribute an attribute card sets; absent on every other card. */
  readonly attributeId?: string;
}

/** Looks up an upgrade's card copy; `undefined` for an id with no record. */
export type UpgradeCopyResolver = (id: UpgradeDefId) => UpgradeCopy | undefined;

let copyById: ReadonlyMap<string, UpgradeCopy> | null = null;
let abilityById: ReadonlyMap<string, AbilityTrackCopy> | null = null;

function buildAbilities(): ReadonlyMap<string, AbilityTrackCopy> {
  const abilities = new Map<string, AbilityTrackCopy>();
  for (const def of ABILITY_DEFS) {
    const effectByLevel: Record<number, string> = {};
    const effectByLevelZhHant: Record<number, string> = {};
    for (const entry of def.upgradeTrack) {
      effectByLevel[entry.level] = entry.effectText;
      if (entry.effectTextZhHant !== undefined) {
        effectByLevelZhHant[entry.level] = entry.effectTextZhHant;
      }
    }
    abilities.set(def.id, {
      abilityId: def.id,
      iconId: def.iconId,
      levelMax: def.levelMax,
      name: def.name,
      ...(def.nameZhHant === undefined ? {} : { nameZhHant: def.nameZhHant }),
      effectByLevel,
      effectByLevelZhHant,
    });
  }
  return abilities;
}

/** An owned ability's name (in `locale`), icon and last level, for the replace step (`R-10.9`). */
export function contentAbilityCopy(
  abilityId: string,
  locale: Locale,
):
  { readonly name: string; readonly iconId: string; readonly levelMax: number | null } | undefined {
  abilityById ??= buildAbilities();
  const track = abilityById.get(abilityId);
  if (track === undefined) return undefined;
  return {
    name: pickLocalized(locale, track.name, track.nameZhHant),
    iconId: track.iconId,
    levelMax: ABILITY_DEFS.find((d) => d.id === abilityId)?.levelMax ?? null,
  };
}

function buildCopy(): ReadonlyMap<string, UpgradeCopy> {
  abilityById ??= buildAbilities();
  const abilities = abilityById;
  const evolutions = new Map<
    string,
    { readonly names: readonly string[]; readonly namesZhHant: readonly string[] }
  >();
  for (const evo of EVOLUTION_DEFS) {
    evolutions.set(evo.id, {
      names: evo.recipe.ingredients.map(
        (i) => abilities.get(i.abilityDefId)?.name ?? i.abilityDefId,
      ),
      namesZhHant: evo.recipe.ingredients.map((i) => {
        const track = abilities.get(i.abilityDefId);
        return pickLocalized("zh-Hant-TW", track?.name ?? i.abilityDefId, track?.nameZhHant);
      }),
    });
  }
  const built = new Map<string, UpgradeCopy>();
  for (const def of UPGRADE_DEFS) {
    let ability: AbilityTrackCopy | null = null;
    let replaces: readonly string[] = [];
    let replacesZhHant: readonly string[] = [];
    let attributeId: string | undefined;
    for (const effect of def.effects) {
      if ("attributeId" in effect) attributeId = effect.attributeId;
      if ("abilityId" in effect) ability = abilities.get(effect.abilityId) ?? null;
      if ("evolutionId" in effect) {
        replaces = evolutions.get(effect.evolutionId)?.names ?? [];
        replacesZhHant = evolutions.get(effect.evolutionId)?.namesZhHant ?? [];
      }
    }
    built.set(def.id, {
      name: def.name,
      description: def.description,
      ...(def.nameZhHant === undefined ? {} : { nameZhHant: def.nameZhHant }),
      ...(def.descriptionZhHant === undefined ? {} : { descriptionZhHant: def.descriptionZhHant }),
      category: def.category,
      levelMax:
        def.category === "AbilityUpgrade"
          ? (ability?.levelMax ?? null)
          : def.category === "Passive" || def.category === "Attribute"
            ? def.maxLevel
            : null,
      iconId: firstDrawnIcon(def.iconId, ability?.iconId),
      ability,
      replaces,
      replacesZhHant,
      ...(attributeId === undefined ? {} : { attributeId }),
    });
  }
  return built;
}

/** The level map selected for `locale`; a level without localized text keeps English. */
function levelsFor(
  base: Readonly<Record<number, string>>,
  zhHant: Readonly<Record<number, string>> | undefined,
  locale: Locale,
): Readonly<Record<number, string>> {
  if (locale !== "zh-Hant-TW" || zhHant === undefined) return base;
  const out: Record<number, string> = {};
  for (const [key, en] of Object.entries(base)) {
    out[Number(key)] = zhHant[Number(key)] ?? en;
  }
  return out;
}

/**
 * The copy with every text selected for `locale` (`11` §4 (11.4.9)). `en-US` returns the
 * record itself, so the English display stays byte-identical.
 */
export function localizeUpgradeCopy(copy: UpgradeCopy, locale: Locale): UpgradeCopy {
  if (locale !== "zh-Hant-TW") return copy;
  const ability = copy.ability;
  return {
    ...copy,
    name: pickLocalized(locale, copy.name, copy.nameZhHant),
    description: pickLocalized(locale, copy.description, copy.descriptionZhHant),
    replaces: copy.replacesZhHant ?? copy.replaces,
    ability:
      ability === null
        ? null
        : {
            ...ability,
            name: pickLocalized(locale, ability.name, ability.nameZhHant),
            effectByLevel: levelsFor(ability.effectByLevel, ability.effectByLevelZhHant, locale),
          },
  };
}

/** The resolver over the shipped content records. */
export const contentUpgradeCopy: UpgradeCopyResolver = (id) => {
  copyById ??= buildCopy();
  return copyById.get(id);
};
