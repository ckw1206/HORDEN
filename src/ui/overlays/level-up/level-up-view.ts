/**
 * `ui/overlays/level-up/level-up-view` — the pure view-model for the level-up overlay
 * (`08` §7.1). Cards keep the order the projection gives them (ascending `drawnIndex`,
 * `R-9.9`); the UI never re-sorts (`08` §7.1).
 *
 * Each card carries its level line (_Lv c → n_, _New_ or _Evolve_) and the UI v2 F3 compare
 * row: an ability upgrade's current and next track text (`04` §6), the free active slots for
 * a new ability (`R-5.1`), or the abilities an evolution replaces (`R-10.12`). The current
 * level of an owned ability comes from the projection's `activeAbilities`; an attribute's or
 * passive's from the F2 build tally's picks. Both are chosen through a table keyed by the
 * upgrade category, not a branch on it (NS-1). A card whose ability has a range shows it as the
 * projection resolved it (`R-20.13`).
 *
 * With every active slot full, a new ability's card reads "Replaces a skill" and picking it
 * opens the replace step: the owned active skills from the projection, each with its level
 * badge so the weakest is plain, slot 0 locked (`R-10.9`, `R-5.1`).
 */

import {
  CATEGORY_TAKES_ACTIVE_SLOT,
  type Rarity,
  type UpgradeCategory,
} from "@/core/content-enums";
import type { UiProjection } from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { arrowAttributeById } from "@/content/arrow-attributes";
import type { BuildPick } from "../../store";
import { pickLocalized, type Locale } from "../../root/kit";
import {
  CATEGORY_KEYS,
  fill,
  overlayStrings,
  RARITY_GLYPHS,
  RARITY_KEYS,
  type OverlayStrings,
} from "../overlay-strings";
import type { UpgradeCopy, UpgradeCopyResolver } from "./upgrade-copy";
import { contentAbilityCopy, localizeUpgradeCopy } from "./upgrade-copy";

/** The offer as published in the projection (`02` §9.2, `R-9.9`). */
export type LevelUpChoice = NonNullable<UiProjection["choice"]>;

export type LevelKind = "level" | "new" | "evolve";

/** The F3 compare row: what the card changes, as `now → next` or one line. */
export interface CompareRow {
  readonly now: string | null;
  readonly next: string;
}

/** One candidate card. */
export interface LevelUpCardView {
  readonly upgradeDefId: UpgradeDefId;
  readonly name: string;
  readonly description: string;
  readonly rarity: Rarity;
  /** The card's icon (UI v3 §4.2), or `null` for the monogram fallback. */
  readonly iconId: string | null;
  readonly rarityGlyph: string;
  /** The rarity word in the active locale (`08` §7.2). */
  readonly rarityLabel: string;
  readonly category: UpgradeCategory | null;
  readonly categoryLabel: string | null;
  readonly drawnIndex: number;
  /** The digit key that selects this card (`08` §7.4), or `null` past the ninth card. */
  readonly hotkey: string | null;
  /** _Lv c → n_, _New_ or _Evolve_ (`08` §7.1), or `null` with no record. */
  readonly levelLine: string | null;
  /** Which of the three the line is, so the card can colour a first pick apart from a level. */
  readonly levelKind: LevelKind | null;
  /** The card's pick takes its skill or stackable to the last level: the card wears the MAX look. */
  readonly reachesMax: boolean;
  /** The "MAX" badge's word when `reachesMax`, else `null`. */
  readonly maxBadge: string | null;
  /** The new level's track text for an ability upgrade (`04` §6), else `null`. */
  readonly effectText: string | null;
  readonly compare: CompareRow | null;
  /** `R-20.13` — "Range 14 m": the projection's resolved range of the card's ability, else `null`. */
  readonly rangeLine: string | null;
  /** `R-10.9` — a new ability offered while every active slot is full: picking it replaces a skill. */
  readonly needsReplace: boolean;
}

/** One active slot in the replace step (`R-10.9`). */
export interface ReplaceSlotView {
  readonly slotIndex: number;
  readonly abilityId: string;
  readonly name: string;
  readonly iconId: string | null;
  readonly level: number;
  /** The level badge every slot shows, "Lv n / max" ("Lv n" with no known track), slot 0 too. */
  readonly levelLabel: string;
  /** Slot 0, the basic attack, is shown but never a target (`R-5.1`). */
  readonly locked: boolean;
  /** "Lost if replaced", or the locked slot's reason. */
  readonly line: string;
  /** The digit that picks it (`1`..`3`, by slot position), or `null` for the locked slot. */
  readonly hotkey: string | null;
}

/** The replace step's copy and slots (`R-10.9`); `slots` is empty unless a card needs a target. */
export interface ReplaceStepView {
  readonly heading: string;
  readonly note: string;
  readonly backLabel: string;
  readonly slots: readonly ReplaceSlotView[];
}

/** The whole overlay. */
export interface LevelUpView {
  /** `"round"` for a round-end choice (`R-19.9`), `"level"` for an XP level-up (`R-19.10`). */
  readonly source: "level" | "round";
  /** The cleared round for `source: "round"`, else `null`. */
  readonly roundIndex: number | null;
  readonly level: number;
  readonly cards: readonly LevelUpCardView[];
  readonly rerolls: number;
  readonly banishes: number;
  /** "Level up N" or "Round N cleared — choose a reward" (`08` §7.8). */
  readonly heading: string;
  /** The italic prompt, or `null` for a round-end choice (`08` §7.8). */
  readonly prompt: string | null;
  /** The footer labels: a count while the budget lasts, the "No …" label at 0 (`08` §7.3). */
  readonly rerollLabel: string;
  readonly banishLabel: string;
  readonly skipLabel: string;
  readonly replace: ReplaceStepView;
  readonly locale: Locale;
}

/** What the build looks like when the offer is read: the owned actives and the picks so far. */
export interface LevelUpBuild {
  readonly activeAbilities: UiProjection["activeAbilities"];
  readonly picks: readonly BuildPick[];
  /** `R-21.14` — the active arrow attribute id; absent when none. */
  readonly arrowAttribute?: string;
}

const NO_BUILD: LevelUpBuild = { activeAbilities: [], picks: [] };

interface CardFacts {
  readonly levelLine: string;
  readonly levelKind: LevelKind;
  readonly reachesMax?: boolean;
  /** Levels this pick lands past the ability's MAX (0 at or below it): the badge reads MAX+N. */
  readonly overMax?: number;
  readonly effectText: string | null;
  readonly compare: CompareRow | null;
}

type FactsFor = (
  copy: UpgradeCopy,
  id: UpgradeDefId,
  build: LevelUpBuild,
  t: OverlayStrings,
  locale: Locale,
) => CardFacts;

function ownedLevel(build: LevelUpBuild, abilityId: string | undefined): number {
  return build.activeAbilities.find((a) => a.abilityId === abilityId)?.level ?? 0;
}

function pickedLevel(build: LevelUpBuild, id: UpgradeDefId): number {
  let level = 0;
  for (const pick of build.picks) if (pick.upgradeDefId === id) level = pick.newLevel;
  return level;
}

/** An attribute or passive: its level from the picks; no compare row. */
const stackable: FactsFor = (copy, id, build, t) => {
  const current = pickedLevel(build, id);
  const max = copy.levelMax ?? null;
  return {
    levelLine:
      current === 0
        ? t.levelNew
        : max === null
          ? fill(t.levels, { current, next: current + 1 })
          : fill(t.levelsOfMax, { current, next: current + 1, max }),
    levelKind: current === 0 ? "new" : "level",
    reachesMax: max !== null && current + 1 >= max,
    overMax: max !== null && current + 1 > max ? current + 1 - max : 0,
    effectText: null,
    compare: null,
  };
};

const FACTS: Readonly<Record<UpgradeCategory, FactsFor>> = {
  AbilityUpgrade(copy, _id, build, t) {
    const track = copy.ability;
    const current = ownedLevel(build, track?.abilityId);
    const next = current + 1;
    const nextText = track?.effectByLevel[next] ?? null;
    const max = track?.levelMax ?? null;
    return {
      levelLine:
        max === null
          ? fill(t.levels, { current, next })
          : fill(t.levelsOfMax, { current, next, max }),
      levelKind: "level",
      reachesMax: max !== null && next >= max,
      overMax: max !== null && next > max ? next - max : 0,
      effectText: nextText,
      compare: {
        now: track?.effectByLevel[current] ?? fill(t.levelOnly, { level: current }),
        next: nextText ?? fill(t.levelOnly, { level: next }),
      },
    };
  },
  NewAbility(_copy, _id, build, t) {
    const free = Math.max(0, SLOTS_ACTIVE_MAX - build.activeAbilities.length);
    return {
      levelLine: t.levelNew,
      levelKind: "new",
      effectText: null,
      // R-10.9: with every slot full the card replaces a skill instead of filling a slot.
      compare: {
        now: null,
        next: free === 0 ? t.replacesSkill : fill(t.freeSlots, { free, max: SLOTS_ACTIVE_MAX }),
      },
    };
  },
  Special(copy, _id, build, t, locale) {
    if (copy.attributeId !== undefined) return attributeFacts(build, t, locale);
    return {
      levelLine: t.levelEvolve,
      levelKind: "evolve",
      effectText: null,
      compare:
        copy.replaces.length === 0
          ? null
          : { now: null, next: fill(t.replaces, { names: copy.replaces.join(", ") }) },
    };
  },
  Attribute: stackable,
  Passive: stackable,
};

/**
 * `R-21.14` — an arrow attribute card: no level, and while another attribute is active the
 * compare row names the one it replaces.
 */
function attributeFacts(build: LevelUpBuild, t: OverlayStrings, locale: Locale): CardFacts {
  const active =
    build.arrowAttribute === undefined ? undefined : arrowAttributeById(build.arrowAttribute);
  return {
    levelLine: t.levelAttribute,
    levelKind: "new",
    effectText: null,
    compare:
      active === undefined
        ? null
        : {
            now: null,
            next: fill(t.replaces, {
              names: pickLocalized(locale, active.name, active.nameZhHant),
            }),
          },
  };
}

/** `R-10.9`, `R-5.1` — the replace step's slots, in slot order; slot 0 is locked. */
function replaceSlots(build: LevelUpBuild, t: OverlayStrings, locale: Locale): ReplaceSlotView[] {
  return build.activeAbilities.map((row): ReplaceSlotView => {
    const copy = contentAbilityCopy(row.abilityId, locale);
    const locked = row.slotIndex === 0;
    const max = copy?.levelMax ?? null;
    return {
      slotIndex: row.slotIndex,
      abilityId: row.abilityId,
      name: copy?.name ?? row.abilityId,
      iconId: copy?.iconId ?? null,
      level: row.level,
      levelLabel:
        max === null
          ? fill(t.levelOnly, { level: row.level })
          : fill(t.levelOfMax, { level: row.level, max }),
      locked,
      line: locked ? t.basicLocked : t.slotLost,
      hotkey: locked ? null : String(row.slotIndex),
    };
  });
}

/** `R-20.13` — the card's range line, or `null` when the projection gives no range. */
function rangeLine(rangeM: number | undefined, t: OverlayStrings): string | null {
  if (rangeM === undefined || !Number.isFinite(rangeM)) return null;
  return fill(t.range, { m: Math.round(rangeM * 10) / 10 });
}

/**
 * Build the overlay view. A candidate with no authored record renders its id as the name
 * and no description, so a content gap is visible rather than hidden.
 */
export function buildLevelUpView(
  choice: LevelUpChoice,
  resolveCopy: UpgradeCopyResolver,
  build: LevelUpBuild = NO_BUILD,
  locale: Locale = "en-US",
): LevelUpView {
  const t = overlayStrings(locale);
  const slotsFull = build.activeAbilities.length >= SLOTS_ACTIVE_MAX;
  const cards = choice.candidates.map((candidate, index): LevelUpCardView => {
    const record = resolveCopy(candidate.upgradeDefId);
    const copy = record === undefined ? undefined : localizeUpgradeCopy(record, locale);
    const facts =
      copy === undefined
        ? null
        : FACTS[copy.category](copy, candidate.upgradeDefId, build, t, locale);
    return {
      upgradeDefId: candidate.upgradeDefId,
      name: copy?.name ?? candidate.upgradeDefId,
      description: copy?.description ?? "",
      rarity: candidate.rarity,
      iconId: copy?.iconId ?? null,
      rarityGlyph: RARITY_GLYPHS[candidate.rarity],
      rarityLabel: t[RARITY_KEYS[candidate.rarity]],
      category: copy?.category ?? null,
      categoryLabel: copy === undefined ? null : t[CATEGORY_KEYS[copy.category]],
      drawnIndex: candidate.drawnIndex,
      hotkey: index < 9 ? String(index + 1) : null,
      levelLine: facts?.levelLine ?? null,
      levelKind: facts?.levelKind ?? null,
      reachesMax: facts?.reachesMax === true,
      maxBadge:
        facts?.reachesMax !== true
          ? null
          : facts.overMax !== undefined && facts.overMax > 0
            ? `${t.maxBadge}+${facts.overMax}`
            : t.maxBadge,
      effectText: facts?.effectText ?? null,
      compare: facts?.compare ?? null,
      rangeLine: rangeLine(choice.rangesM?.[index], t),
      needsReplace: slotsFull && copy !== undefined && CATEGORY_TAKES_ACTIVE_SLOT[copy.category],
    };
  });
  const round = choice.source === "round";
  return {
    source: choice.source,
    roundIndex: round ? (choice.roundIndex ?? null) : null,
    level: choice.level,
    cards,
    rerolls: choice.rerolls,
    banishes: choice.banishes,
    heading: round
      ? fill(t.roundHeading, { round: choice.roundIndex ?? 0 })
      : fill(t.levelUpHeading, { level: choice.level }),
    prompt: round ? null : t.levelUpPrompt,
    rerollLabel: choice.rerolls > 0 ? fill(t.reroll, { count: choice.rerolls }) : t.noRerolls,
    banishLabel: choice.banishes > 0 ? fill(t.banish, { count: choice.banishes }) : t.noBanishes,
    skipLabel: t.skip,
    replace: {
      heading: t.replaceHeading,
      note: t.replaceNote,
      backLabel: t.back,
      slots: cards.some((c) => c.needsReplace) ? replaceSlots(build, t, locale) : [],
    },
    locale,
  };
}

/**
 * Identifies one offer. It changes when the level, the candidates or either budget change,
 * so per-offer state (the resolved latch, the card focus) resets exactly when the player is
 * looking at something new, including a queued next level (`08` §7.6).
 */
export function offerKey(view: LevelUpView): string {
  const ids = view.cards.map((c) => `${c.upgradeDefId}:${c.drawnIndex}`).join(",");
  return `${view.source}|${view.roundIndex ?? ""}|${view.level}|${view.rerolls}|${view.banishes}|${ids}`;
}
