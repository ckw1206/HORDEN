/**
 * `ui/hub/hub-view` — the view-models of `CharacterSelect` and `ModeRegionSelect`
 * (`08` §5.1, §5.3). Every figure is a formatting of an authored record or a profile value;
 * none is a game rule. Locked means "not in `ownedCreatureIds`" (`R-15.7`).
 */

import { ABILITY_DEFS, type AbilityDef } from "@/content/abilities";
import type { CharacterDef } from "@/content/creatures";
import { VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import { UNLOCK_DEFS, type UnlockDef } from "@/content/meta";
import { HUB_STRINGS } from "./hub-strings";

/** An ability row: name, element and copy, or the bare id when no record exists. */
export interface AbilityRowView {
  readonly name: string;
  readonly element: string;
  readonly description: string;
}

/** One creature, as the roster and the detail panel draw it. */
export interface CreatureCardView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** `CharacterDef.modelId`; keys the chip palette. */
  readonly modelId: string;
  readonly locked: boolean;
  /** The unlock requirement text; shown on a locked creature's banner and Select label. */
  readonly requirement: string;
  readonly maxHealth: string;
  readonly moveSpeed: string;
  /** One line per `statModifiers` entry. */
  readonly modifiers: readonly string[];
  readonly startingAbility: AbilityRowView;
  /** `HUB_STRINGS.passiveNotInPhase` when the record's passive is `null`. */
  readonly passive: string;
  readonly ultimate: AbilityRowView & { readonly cooldown: string };
}

/**
 * The authored text of an unlock requirement: the `requirementText` of the `UnlockDef` with
 * that id (`R-15.7`, `05` §10.1). An id with no record throws, so a content gap is loud.
 */
export function unlockRequirementText(
  unlockRequirementId: string,
  unlocks: readonly UnlockDef[] = UNLOCK_DEFS,
): string {
  const def = unlocks.find((candidate) => candidate.id === unlockRequirementId);
  if (def === undefined) {
    throw new Error(`hub: no UnlockDef "${unlockRequirementId}" (R-15.7, 05 §10.1)`);
  }
  return def.requirementText;
}

function abilityRow(
  abilities: readonly AbilityDef[],
  id: string,
): AbilityRowView & {
  readonly cooldown: string;
} {
  const def = abilities.find((candidate) => candidate.id === id);
  if (def === undefined) return { name: id, element: "", description: "", cooldown: "" };
  const seconds = def.ultimateCooldownS ?? def.cooldownS;
  return {
    name: def.name,
    element: def.element,
    description: def.description,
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
): readonly CreatureCardView[] {
  return defs.map((def) => {
    const ultimate = abilityRow(abilities, def.ultimateId);
    return {
      id: def.id,
      name: def.displayName,
      description: def.description,
      modelId: def.modelId,
      locked: !ownedCreatureIds.includes(def.id),
      requirement: unlockRequirementText(def.unlockRequirementId),
      maxHealth: String(def.baseMaxHealth),
      moveSpeed: `×${def.baseMoveSpeedMult.toFixed(2)}`,
      modifiers: def.statModifiers.map(modifierLine),
      startingAbility: abilityRow(abilities, def.startingAbilityId),
      passive: def.passiveTraitId === null ? HUB_STRINGS.passiveNotInPhase : def.passiveTraitId,
      ultimate,
    };
  });
}

/** The display names of the single map's regions, in route order (`R-13.1`, `08` §5.3). */
export function regionNames(): readonly string[] {
  return VERDANT_REGIONS.map((region) => region.displayName);
}
