/**
 * `sim/upgrades/eligibility` — the `R-10.6` eligibility predicates. An upgrade
 * is offered iff **every** predicate holds; each predicate is a named function
 * so a test can reject *and* accept with it (the both-directions discipline of
 * `AGENTS.md` §6).
 *
 * **What this module is not.** It draws nothing and consumes no RNG — the draw
 * is `R-10.5` and lives in `./offer-generator`. Eligibility is a pure predicate
 * over the immutable `OfferInput` (`04` §8.2), so a level-up screen's candidate
 * set is reproducible without touching the stream.
 *
 * **Where the predicates come from.** `R-10.6` lists them and names
 * `requiredAbility`/`requiredAbilityLevel`; the upgrade content model expresses
 * those two as `R-10.10` prerequisites (`abilityOwned`/`abilityLevel`), which is
 * where this module evaluates them. `04` §8.2 step 1 adds the exclusion and
 * per-run-uniqueness predicates, and `04` §7.5 owns their semantics.
 *
 * Layer: L2 (`sim`), importing `core`/`content` downward only (`AGENTS.md` §3).
 */

import type { Prerequisite, UpgradeDef } from "@/content/upgrades";
import { EVOLUTION_DEFS, evolutionsById, type EvolutionDef } from "@/content/evolutions";
import type { UpgradeCategory } from "@/core/content-enums";
import { isEvolutionEligible } from "./evolution";
import type { AppliedUpgradeCount } from "../progression/run-progression";

/**
 * One upgrade's per-run applied count (`R-10.11`'s `appliedCount` map entry).
 * Declared with the run state (`sim/progression/run-progression`) and
 * re-exported here so `@/sim/upgrades` remains the consumer-facing name.
 */
export type { AppliedUpgradeCount } from "../progression/run-progression";

/** An ability the build owns, with its current level (`R-10.10` reads this). */
export interface OwnedAbility {
  readonly id: string;
  readonly level: number;
}

/** `04` §8.5 — the trigger an offer screen is generated for (`R-9.9`, `R-19.9`). */
export type OfferSource = "level" | "round";

/**
 * The immutable input an offer screen is generated from (`04` §8.2's
 * `OfferInput`). It carries only what `R-10.6`'s predicates read: the build,
 * the run's level, the slot occupancy, the per-run applied counts and the
 * banished set (`R-9.10`).
 *
 * Arrays, not `Map`/`Set`: `AGENTS.md` §4 bans iteration-order dependence, and a
 * linear scan of an explicitly ordered array has no order the caller can
 * accidentally rely on.
 */
export interface OfferInput {
  /**
   * `04` §8.5 — which trigger the screen is for. Absent means `"level"`, so every
   * caller that predates the round-end choice keeps its output unchanged.
   */
  readonly source?: OfferSource;
  /** The current creature's character tags (`R-10.6`'s `compatibleTags` check). */
  readonly creatureTags: readonly string[];
  /**
   * `R-21.12` — the run's class. Absent or `null` (a run with no creature record) gates
   * nothing: every upgrade is offered as before classes.
   */
  readonly classId?: string | null;
  /** Abilities the build owns, with their levels. */
  readonly ownedAbilities: readonly OwnedAbility[];
  /**
   * True when every active ability slot is occupied (`R-10.9`). It gates no offer since D-568:
   * a `NewAbility` stays eligible and replaces a skill.
   */
  readonly activeSlotsFull: boolean;
  /** True when every passive slot is occupied (`R-10.9`). */
  readonly passiveSlotsFull: boolean;
  /** Per-run applied counts keyed by `upgradeDefId` (`R-10.11`). */
  readonly appliedCounts: readonly AppliedUpgradeCount[];
  /** Upgrade ids banished this run (`R-9.10`); never eligible again. */
  readonly banished: readonly string[];
  /** The run's player level `L` (`R-9.6`), consumed by `R-10.3` and `R-10.10`. */
  readonly playerLevel: number;
  /**
   * The `fortune` stat (`R-10.4`), default 0. Optional because `OfferInput`'s
   * other fields are all `R-10.6` inputs and a caller that generates a screen
   * without fortune (a test, or a default) may omit it; `05` §5.4
   * owns the stat's computation.
   */
  readonly fortune?: number;
}

/** The owned ability with `id`, or `undefined` (`R-10.10`'s `abilityOwned`). */
function findOwned(input: OfferInput, id: string): OwnedAbility | undefined {
  return input.ownedAbilities.find((a) => a.id === id);
}

/**
 * `R-10.11` — how many times `id` has been applied this run. Absent means zero;
 * the scan is over an array, so no key order is involved.
 */
export function appliedCount(input: OfferInput, id: string): number {
  const entry = input.appliedCounts.find((c) => c.id === id);
  return entry === undefined ? 0 : entry.count;
}

/**
 * `R-10.10` — one evaluator per prerequisite kind, keyed by the union's own
 * member. A `Record` over the union is the registry-lookup form `10` §9
 * sanctions: the union is exhausted (a missing member is a compile error), and
 * there is no branch on `.kind` outside a registry (`AGENTS.md` §3).
 */
const PREREQUISITE_HANDLERS: Record<
  Prerequisite["kind"],
  (prereq: Prerequisite, input: OfferInput) => boolean
> = {
  abilityOwned: (prereq, input) => findOwned(input, prereq.ref) !== undefined,
  abilityLevel: (prereq, input) => {
    const owned = findOwned(input, prereq.ref);
    return owned !== undefined && owned.level >= prereq.value;
  },
  upgradeCount: (prereq, input) => appliedCount(input, prereq.ref) >= prereq.value,
  playerLevel: (prereq, input) => input.playerLevel >= prereq.value,
};

/**
 * `R-10.10` — evaluate one prerequisite. All four kinds are conjunctive; this
 * returns whether the single one holds. The dispatch is the `Record` above, not
 * a `switch`/equality chain on `.kind`.
 */
export function prerequisiteHolds(prereq: Prerequisite, input: OfferInput): boolean {
  return PREREQUISITE_HANDLERS[prereq.kind](prereq, input);
}

/** `R-10.10` — all prerequisites hold (the empty list holds vacuously). */
export function prerequisitesHold(def: UpgradeDef, input: OfferInput): boolean {
  return def.prerequisites.every((p) => prerequisiteHolds(p, input));
}

/**
 * `R-10.6` — the character-compatibility predicate: `compatibleTags` contains
 * `"any"`, or intersects the creature's tags.
 */
export function characterCompatible(def: UpgradeDef, input: OfferInput): boolean {
  // R-21.12: a class-gated upgrade is offered only to the classes it names.
  const classId = input.classId;
  if (def.classIds !== undefined && classId !== undefined && classId !== null) {
    if (!(def.classIds as readonly string[]).includes(classId)) return false;
  }
  if (def.compatibleTags.includes("any")) return true;
  return def.compatibleTags.some((tag) => input.creatureTags.includes(tag));
}

/**
 * The `abilityUpgrade` effect kind, as a lookup set. A `Set.has` is the
 * registry-keyed form NS-1 sanctions in `sim` — no `switch`/`===` on a content
 * `kind` outside a registry (`10` §9, `AGENTS.md` §3).
 */
const ABILITY_UPGRADE_EFFECT_KINDS: ReadonlySet<string> = new Set(["abilityUpgrade"]);

/** The ability id an `AbilityUpgrade` effect raises, or `undefined`. */
function raisedAbilityId(def: UpgradeDef): string | undefined {
  const effect = def.effects.find((e) => ABILITY_UPGRADE_EFFECT_KINDS.has(e.kind));
  return effect === undefined ? undefined : (effect as { abilityId: string }).abilityId;
}

/** The `evolution` effect kind, as a lookup set (see {@link ABILITY_UPGRADE_EFFECT_KINDS}). */
const EVOLUTION_EFFECT_KINDS: ReadonlySet<string> = new Set(["evolution"]);

const EVOLUTION_BY_ID: ReadonlyMap<string, EvolutionDef> = evolutionsById(EVOLUTION_DEFS);

/**
 * `R-10.12` — a `Special` that carries an evolution is eligible only while its
 * recipe is armed: every ingredient owned at its `minLevel` and every required
 * passive owned. A passive counts as owned when it was applied this run
 * (`R-10.11`'s applied count) or sits in an ability slot. A `Special` with no
 * evolution effect has nothing to arm and always passes.
 */
function evolutionArmed(def: UpgradeDef, input: OfferInput): boolean {
  const effect = def.effects.find((e) => EVOLUTION_EFFECT_KINDS.has(e.kind));
  if (effect === undefined) return true;
  const evolution = EVOLUTION_BY_ID.get((effect as { evolutionId: string }).evolutionId);
  if (evolution === undefined) return false;
  const ownedPassives: string[] = [];
  for (let i = 0; i < input.appliedCounts.length; i += 1) {
    const entry = input.appliedCounts[i]!;
    if (entry.count > 0) ownedPassives.push(entry.id);
  }
  for (let i = 0; i < input.ownedAbilities.length; i += 1) {
    ownedPassives.push(input.ownedAbilities[i]!.id);
  }
  return isEvolutionEligible(evolution, { ownedAbilities: input.ownedAbilities, ownedPassives });
}

/**
 * `R-10.6`/`R-10.9` — one slot predicate per category, keyed by the category
 * union. A `Record` over the union is the registry lookup `10` §9 sanctions; it
 * is total (a missing member is a compile error), and there is no `switch` on
 * `category` in `sim` outside `behaviors/registry.ts`.
 */
const SLOT_PREDICATES: Record<UpgradeCategory, (def: UpgradeDef, input: OfferInput) => boolean> = {
  // R-10.9 (D-568): a NewAbility stays eligible with every active slot full; applying it
  // then replaces a skill, so it never waits on a free slot.
  NewAbility: () => true,
  Passive: (_def, input) => !input.passiveSlotsFull,
  // "an upgrade to an already-owned ability" (R-10.6): the ability the effect
  // raises must be owned. Read from the effect, not the optional prerequisite,
  // so the predicate holds even for a record with no prerequisite.
  AbilityUpgrade: (def, input) => {
    const abilityId = raisedAbilityId(def);
    return abilityId === undefined
      ? prerequisitesHold(def, input)
      : findOwned(input, abilityId) !== undefined;
  },
  // An attribute consumes no slot and always passes.
  Attribute: () => true,
  // A Special consumes no slot; it is eligible only while its recipe is armed (R-10.12).
  Special: evolutionArmed,
};

/**
 * `R-10.6`/`R-10.9` — the slot predicate: the upgrade's category has a free
 * slot, **or** it is an upgrade to an already-owned ability (which consumes no
 * slot, `R-10.9`).
 */
export function slotAvailable(def: UpgradeDef, input: OfferInput): boolean {
  return SLOT_PREDICATES[def.category](def, input);
}

/**
 * `R-10.8`/`R-10.6` — the level-cap predicate: not at its authored `maxLevel`.
 * `maxLevel` is the record's own cap; the per-category ceilings (`R-10.8`) are
 * enforced at load by the validator, not re-derived here.
 */
export function belowLevelCap(def: UpgradeDef, input: OfferInput): boolean {
  return appliedCount(input, def.id) < def.maxLevel;
}

/** `R-9.10` — the banished-out predicate: false when the id is banished. */
export function notBanished(def: UpgradeDef, input: OfferInput): boolean {
  return !input.banished.includes(def.id);
}

/**
 * `04` §7.5 — the exclusion predicate: ineligible when any id in `excludes` is
 * already owned (an ability) or applied this run (an upgrade).
 */
export function notExcluded(def: UpgradeDef, input: OfferInput): boolean {
  return !def.excludes.some(
    (id) => findOwned(input, id) !== undefined || appliedCount(input, id) > 0,
  );
}

/**
 * `04` §7.5 — the per-run uniqueness predicate: a `uniquePerRun` upgrade is
 * ineligible once it has been applied this run, for every later screen.
 */
export function notAlreadyAppliedUnique(def: UpgradeDef, input: OfferInput): boolean {
  return !def.uniquePerRun || appliedCount(input, def.id) === 0;
}

/**
 * `R-10.6` — the conjunction. An upgrade is eligible iff **all** predicates
 * hold: prerequisites (`R-10.10`), compatibility, a free slot or
 * upgrade-to-owned (`R-10.9`), below its cap (`R-10.8`), not banished
 * (`R-9.10`), not excluded and not a spent `uniquePerRun` (`04` §7.5).
 */
export function isEligible(def: UpgradeDef, input: OfferInput): boolean {
  return (
    prerequisitesHold(def, input) &&
    characterCompatible(def, input) &&
    slotAvailable(def, input) &&
    belowLevelCap(def, input) &&
    notBanished(def, input) &&
    notExcluded(def, input) &&
    notAlreadyAppliedUnique(def, input)
  );
}
