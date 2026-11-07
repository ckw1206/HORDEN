/**
 * `sim/upgrades/evolution` — `R-10.12`'s evolution resolution: the arming
 * predicate and the atomic apply. Pure over an explicit {@link EvolutionBuild}
 * and an {@link AbilitySlots} layout, so a unit test exercises eligibility and
 * application without a whole sim.
 *
 * **Where the rules live.** `01` R-10.12 owns the recipe semantics; `04` §9.2
 * owns arming and §9.3 the apply steps. This module implements both halves and
 * names each rule at its site.
 *
 * **The `R-5.17` trap.** Cooldowns reset *only* at run start and on evolution.
 * The evolution apply is therefore one of exactly two callers of
 * `AbilityInstance.resetCooldown`; the output instance is constructed fresh and
 * then explicitly reset rather than handed an existing instance, so no other
 * reset point is introduced. The construction seam makes that reset an
 * observable effect rather than a no-op (see {@link applyEvolution}).
 *
 * **Determinism (`AGENTS.md` §4).** Array scans only, an explicit comparator
 * (integer then string), no `Array.sort` default, no key-order iteration, no
 * unseeded randomness.
 */

import type { AbilityDef } from "@/content/abilities";
import type { EvolutionDef, EvolutionIngredient, EvolutionRecipe } from "@/content/evolutions";
import { ABILITY_LEVEL_MAX_EVOLVED } from "@/content/abilities";
import type { AbilityInstance, AbilitySlots } from "@/sim/abilities";
import { assignActiveSlot, createAbilityInstance, lowestFreeActiveSlot } from "@/sim/abilities";

/**
 * The build against which a recipe arms (`04` §9.2): the abilities the run owns
 * with their levels, and the passives it owns. Declared structurally so this
 * module needs no `Sim`/`World` import; the loadout path supplies it.
 *
 * Arrays, not `Map`/`Set`: `AGENTS.md` §4 bans iteration-order dependence, and a
 * scan over an explicitly ordered array has no order a caller can rely on.
 */
export interface EvolutionBuild {
  /** Every owned ability id with its current level (`R-10.12` step 1). */
  readonly ownedAbilities: readonly { readonly id: string; readonly level: number }[];
  /** Every owned passive id (`R-10.12`: passives need only be owned at ≥ 1). */
  readonly ownedPassives: readonly string[];
}

/** The owned ability with `id` at its current level, or `undefined`. */
function ownedLevel(build: EvolutionBuild, id: string): number | undefined {
  const owned = build.ownedAbilities.find((a) => a.id === id);
  return owned === undefined ? undefined : owned.level;
}

/** `R-10.12` — whether every ingredient is owned at `≥ minLevel`. */
function ingredientsOwned(recipe: EvolutionRecipe, build: EvolutionBuild): boolean {
  for (let i = 0; i < recipe.ingredients.length; i += 1) {
    const ingredient: EvolutionIngredient = recipe.ingredients[i]!;
    const level = ownedLevel(build, ingredient.abilityDefId);
    if (level === undefined || level < ingredient.minLevel) return false;
  }
  return true;
}

/** `R-10.12` — whether every required passive is owned at `≥ 1`. */
function passivesOwned(recipe: EvolutionRecipe, build: EvolutionBuild): boolean {
  for (let i = 0; i < recipe.requiredPassives.length; i += 1) {
    if (!build.ownedPassives.includes(recipe.requiredPassives[i]!)) return false;
  }
  return true;
}

/**
 * `R-10.12` — the arming predicate. A recipe is armed iff **every** ingredient
 * is owned at `≥` its `minLevel` **and** every `requiredPassives` entry is owned
 * at `≥ 1`. A predicate that always returned `true` would pass every positive
 * test, so the rejection cases are tested as well (`AGENTS.md` §6).
 */
export function isEvolutionEligible(def: EvolutionDef, build: EvolutionBuild): boolean {
  return ingredientsOwned(def.recipe, build) && passivesOwned(def.recipe, build);
}

/**
 * `04` §9.4 — the deterministic resolution order: **descending `priority`, then
 * ascending `id`**. The comparator uses only integer and string comparison
 * (`R-16.4`), and the scan is over the caller's ordered array — the sort is
 * stable and consumes no RNG (`04` §9.4 step 5).
 */
function compareEvolution(a: EvolutionDef, b: EvolutionDef): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * `04` §9.2/§9.4 — every armed evolution for `build`, in resolution order. The
 * caller maps this to eligible `Special` offers; no ordering is left partial.
 */
export function armedEvolutions(
  defs: readonly EvolutionDef[],
  build: EvolutionBuild,
): EvolutionDef[] {
  const armed = defs.filter((def) => isEvolutionEligible(def, build));
  return armed.sort(compareEvolution);
}

/**
 * `R-10.12`, `04` §9.3 — apply `def` to the run's `slots`, resolving the output
 * ability through `abilityDef`. Atomically:
 *
 * 1. consume every ingredient instance (freeing its slot index, step 1);
 * 2. place the output in the lowest freed slot at `outputStartLevel` (step 2);
 * 3. mark it `evolved`, unlocking `ABILITY_LEVEL_MAX_EVOLVED` (step 3);
 * 4. reset its cooldown to ready (`R-5.17`, step 4).
 *
 * The output instance is built through `createOutput`, which defaults to
 * {@link createAbilityInstance} (a fresh instance is ready, `R-5.2`). The seam
 * exists so the `R-5.17` reset is **observable**: a test passes a factory whose
 * instance starts with a non-zero cooldown (as an ingredient consumed mid-cycle
 * would), and the reset is then a measurable effect rather than a no-op on an
 * already-ready instance. Production never passes it, so no behaviour differs.
 *
 * Net slot usage decreases by `(ingredients − 1)` (`R-10.12`). Returns the
 * placed output instance, or `null` when the output def cannot be resolved or no
 * active slot is free (both content defects the loader/offer path prevents,
 * `AGENTS.md` §4).
 */
export function applyEvolution(
  slots: AbilitySlots,
  def: EvolutionDef,
  abilityDef: (id: string) => AbilityDef | undefined,
  createOutput: (
    def: AbilityDef,
    slotIndex: number,
    level: number,
  ) => AbilityInstance = createAbilityInstance,
): AbilityInstance | null {
  const outputDef = abilityDef(def.recipe.outputAbilityDefId);
  if (outputDef === undefined) return null;

  const active = slots.active as (AbilityInstance | null)[];

  // Step 1 (R-10.12): consume the ingredients; their slot indices become free.
  // A plain scan, never a Set/Map — the ingredient list is tiny and the order is
  // the recipe's own (AGENTS.md §4).
  const isIngredient = (id: string): boolean =>
    def.recipe.ingredients.some((ingredient) => ingredient.abilityDefId === id);
  for (let i = 0; i < active.length; i += 1) {
    const instance = active[i];
    // The pinned starting slot (index 0) is never consumed (R-5.1); an
    // ingredient that is the starting ability still evolves, by placing the
    // output in the lowest slot freed *elsewhere* (grant path below).
    if (instance !== null && instance !== undefined && i !== 0 && isIngredient(instance.defId)) {
      active[i] = null;
    }
  }

  // Step 2 (R-10.12): place the output at its starting level in the lowest free
  // active slot. `assignActiveSlot` scans ascending from slot 1 (R-10.9).
  const at = lowestFreeActiveSlot(slots);
  if (at < 0) return null;
  const output = createOutput(outputDef, at, def.outputStartLevel);
  const placed = assignActiveSlot(slots, output);
  if (placed === -1) return null;

  // Step 3 (R-10.12 step 3): evolved = true unlocks the evolved cap; the level
  // is retained at the output's starting level.
  output.markEvolved(ABILITY_LEVEL_MAX_EVOLVED);

  // Step 4 (R-5.17): the evolution reset point — the output is ready at once.
  output.resetCooldown();

  return output;
}
