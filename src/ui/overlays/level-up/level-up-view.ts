/**
 * `ui/overlays/level-up/level-up-view` — the pure view-model for the level-up overlay
 * (`08` §7.1). Cards keep the order the projection gives them (ascending `drawnIndex`,
 * `R-9.9`); the UI never re-sorts (`08` §7.1).
 */

import type { Rarity, UpgradeCategory } from "@/core/content-enums";
import type { UiProjection } from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";
import { CATEGORY_LABELS, RARITY_GLYPHS } from "../overlay-strings";
import type { UpgradeCopyResolver } from "./upgrade-copy";

/** The offer as published in the projection (`02` §9.2, `R-9.9`). */
export type LevelUpChoice = NonNullable<UiProjection["choice"]>;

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

/**
 * Build the overlay view. A candidate with no authored record renders its id as the name
 * and no description, so a content gap is visible rather than hidden.
 */
export function buildLevelUpView(
  choice: LevelUpChoice,
  resolveCopy: UpgradeCopyResolver,
): LevelUpView {
  const cards = choice.candidates.map((candidate, index): LevelUpCardView => {
    const copy = resolveCopy(candidate.upgradeDefId);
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
