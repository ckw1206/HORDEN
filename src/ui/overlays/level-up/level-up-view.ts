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
 * upgrade category, not a branch on it (NS-1).
 */

import type { Rarity, UpgradeCategory } from "@/core/content-enums";
import type { UiProjection } from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import type { BuildPick } from "../../store";
import { CATEGORY_LABELS, LEVEL_UP_STRINGS, RARITY_GLYPHS } from "../overlay-strings";
import type { UpgradeCopy, UpgradeCopyResolver } from "./upgrade-copy";

/** The offer as published in the projection (`02` §9.2, `R-9.9`). */
export type LevelUpChoice = NonNullable<UiProjection["choice"]>;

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
  readonly rarityGlyph: string;
  readonly category: UpgradeCategory | null;
  readonly categoryLabel: string | null;
  readonly drawnIndex: number;
  /** The digit key that selects this card (`08` §7.4), or `null` past the ninth card. */
  readonly hotkey: string | null;
  /** _Lv c → n_, _New_ or _Evolve_ (`08` §7.1), or `null` with no record. */
  readonly levelLine: string | null;
  /** The new level's track text for an ability upgrade (`04` §6), else `null`. */
  readonly effectText: string | null;
  readonly compare: CompareRow | null;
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
}

/** What the build looks like when the offer is read: the owned actives and the picks so far. */
export interface LevelUpBuild {
  readonly activeAbilities: UiProjection["activeAbilities"];
  readonly picks: readonly BuildPick[];
}

const NO_BUILD: LevelUpBuild = { activeAbilities: [], picks: [] };

interface CardFacts {
  readonly levelLine: string;
  readonly effectText: string | null;
  readonly compare: CompareRow | null;
}

type FactsFor = (copy: UpgradeCopy, id: UpgradeDefId, build: LevelUpBuild) => CardFacts;

function ownedLevel(build: LevelUpBuild, abilityId: string | undefined): number {
  return build.activeAbilities.find((a) => a.abilityId === abilityId)?.level ?? 0;
}

function pickedLevel(build: LevelUpBuild, id: UpgradeDefId): number {
  let level = 0;
  for (const pick of build.picks) if (pick.upgradeDefId === id) level = pick.newLevel;
  return level;
}

/** An attribute or passive: its level from the picks; no compare row. */
const stackable: FactsFor = (_copy, id, build) => {
  const current = pickedLevel(build, id);
  return {
    levelLine:
      current === 0 ? LEVEL_UP_STRINGS.levelNew : LEVEL_UP_STRINGS.levels(current, current + 1),
    effectText: null,
    compare: null,
  };
};

const FACTS: Readonly<Record<UpgradeCategory, FactsFor>> = {
  AbilityUpgrade(copy, _id, build) {
    const track = copy.ability;
    const current = ownedLevel(build, track?.abilityId);
    const next = current + 1;
    const nextText = track?.effectByLevel[next] ?? null;
    return {
      levelLine: LEVEL_UP_STRINGS.levels(current, next),
      effectText: nextText,
      compare: {
        now: track?.effectByLevel[current] ?? LEVEL_UP_STRINGS.levelOnly(current),
        next: nextText ?? LEVEL_UP_STRINGS.levelOnly(next),
      },
    };
  },
  NewAbility(_copy, _id, build) {
    const free = Math.max(0, SLOTS_ACTIVE_MAX - build.activeAbilities.length);
    return {
      levelLine: LEVEL_UP_STRINGS.levelNew,
      effectText: null,
      compare: { now: null, next: LEVEL_UP_STRINGS.freeSlots(free, SLOTS_ACTIVE_MAX) },
    };
  },
  Special(copy) {
    return {
      levelLine: LEVEL_UP_STRINGS.levelEvolve,
      effectText: null,
      compare:
        copy.replaces.length === 0
          ? null
          : { now: null, next: LEVEL_UP_STRINGS.replaces(copy.replaces.join(", ")) },
    };
  },
  Attribute: stackable,
  Passive: stackable,
};

/**
 * Build the overlay view. A candidate with no authored record renders its id as the name
 * and no description, so a content gap is visible rather than hidden.
 */
export function buildLevelUpView(
  choice: LevelUpChoice,
  resolveCopy: UpgradeCopyResolver,
  build: LevelUpBuild = NO_BUILD,
): LevelUpView {
  const cards = choice.candidates.map((candidate, index): LevelUpCardView => {
    const copy = resolveCopy(candidate.upgradeDefId);
    const facts =
      copy === undefined ? null : FACTS[copy.category](copy, candidate.upgradeDefId, build);
    return {
      upgradeDefId: candidate.upgradeDefId,
      name: copy?.name ?? candidate.upgradeDefId,
      description: copy?.description ?? "",
      rarity: candidate.rarity,
      rarityGlyph: RARITY_GLYPHS[candidate.rarity],
      category: copy?.category ?? null,
      categoryLabel: copy === undefined ? null : CATEGORY_LABELS[copy.category],
      drawnIndex: candidate.drawnIndex,
      hotkey: index < 9 ? String(index + 1) : null,
      levelLine: facts?.levelLine ?? null,
      effectText: facts?.effectText ?? null,
      compare: facts?.compare ?? null,
    };
  });
  return {
    source: choice.source,
    roundIndex: choice.source === "round" ? (choice.roundIndex ?? null) : null,
    level: choice.level,
    cards,
    rerolls: choice.rerolls,
    banishes: choice.banishes,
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
