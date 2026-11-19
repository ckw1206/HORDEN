/**
 * `content/registry/resolver` — the content load seam (`11` §6.3, `11` §2):
 * validate the authored catalogue, then expose it through the read-only
 * `ContentRegistry` the sim receives (`02` §2.3).
 *
 * **Validate, then trust** (`AGENTS.md` §4). {@link loadContent} runs the
 * schema/reference validation of `11` §5.4/§5.5 over the full catalogue and
 * **throws** with a diagnostic naming the file, the field and the rule ID if any
 * record is invalid. Only on a clean report does it build the registry, so no
 * invalid record ever reaches a run.
 *
 * The resolver answers the cross-record references the validator's
 * `Must resolve` clauses name; it is `Map`-keyed so a lookup never depends on
 * iteration order (`AGENTS.md` §4).
 */

import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { BOSS_DEFS } from "@/content/bosses";
import { CLASS_DEFS, classPools, validateClasses, validateKits } from "@/content/classes";
import { HEARTWOOD_IDS, SKILL_TREE_DEFS, validateSkillTrees } from "@/content/skill-trees";
import { CHARACTER_DEFS, type CharacterDef } from "@/content/creatures";
import {
  META_UPGRADE_DEFS,
  META_UPGRADE_SOURCES,
  UNLOCK_DEFS,
  UNLOCK_SOURCES,
} from "@/content/meta";
import type { EvolutionDef } from "@/content/evolutions";
import { EVOLUTION_DEFS, evolutionsById } from "@/content/evolutions";
import type { UpgradeDef } from "@/content/upgrades";
import { UPGRADE_DEFS, UPGRADE_SOURCES, upgradesById } from "@/content/upgrades";
import { buildContentRegistry, type ContentRegistry } from "./registry";
import { createAbilityStore } from "./abilities";
import { CREATURE_STORE_KIND, createCreatureStore } from "./creatures";
import { validateCreatureCatalog } from "./validate-creature";
import {
  createMetaUpgradeStore,
  createUnlockStore,
  META_UPGRADE_STORE_KIND,
  UNLOCK_STORE_KIND,
} from "./meta";
import { validateMetaUpgradeCatalog, validateUnlockCatalog } from "./validate-meta";
import { createEvolutionStore, EVOLUTION_STORE_KIND } from "./evolutions";
import { createUpgradeStore, UPGRADE_STORE_KIND } from "./upgrades";
import {
  assertValid,
  type ContentResolver,
  validateEvolutionCatalog,
  validateUpgradeCatalog,
} from "./validate";

/** A resolver over an explicit catalogue set; production uses the authored one. */
export function createContentResolver(
  abilities: readonly AbilityDef[] = ABILITY_DEFS,
  upgrades: readonly UpgradeDef[] = UPGRADE_DEFS,
  evolutions: readonly EvolutionDef[] = EVOLUTION_DEFS,
): ContentResolver {
  const abilitiesById = abilityDefsById(abilities);
  const upgradesById_ = upgradesById(upgrades);
  const evolutionsById_ = evolutionsById(evolutions);
  return {
    hasAbility: (id) => abilitiesById.has(id),
    ability: (id) => abilitiesById.get(id),
    hasUpgrade: (id) => upgradesById_.has(id),
    upgrade: (id) => upgradesById_.get(id),
    hasEvolution: (id) => evolutionsById_.has(id),
  };
}

/** The `RunMode` values (`core/content-enums`), for the unlock validator. */
const RUN_MODES: readonly string[] = ["classic", "survival"];

/** The creature catalogue paired with its authored files, for diagnostics. */
const CREATURE_SOURCES: readonly { readonly file: string; readonly def: CharacterDef }[] =
  CHARACTER_DEFS.map((def) => ({ file: `content/creatures/${def.id}.ts`, def }));

/** The evolutions catalogue paired with its authored files, for diagnostics. */
const EVOLUTION_SOURCES: readonly { readonly file: string; readonly def: EvolutionDef }[] =
  EVOLUTION_DEFS.map((def) => ({ file: `content/evolutions/${def.id}.ts`, def }));

/**
 * Validate the authored upgrades and evolutions against the schema and resolve
 * their references; throw a file/field/rule diagnostic on any failure. Returns
 * `void` — validation is a gate, not a transform.
 */
export function validateAuthoredContent(): void {
  const resolver = createContentResolver();
  assertValid(validateUpgradeCatalog(UPGRADE_SOURCES, resolver));
  assertValid(validateEvolutionCatalog(EVOLUTION_SOURCES, resolver));
  // R-20.5, R-20.10: the class orderings and the starting damage floor.
  const classIssues = validateClasses(CLASS_DEFS, abilityDefsById(ABILITY_DEFS));
  assertValid({ issues: classIssues, ok: classIssues.length === 0 });
  // R-21.1, R-20.9: each class pool is large enough and the area benchmark orders the classes.
  const abilities = abilityDefsById(ABILITY_DEFS);
  const kitIssues = validateKits(CLASS_DEFS, abilities, classPools(UPGRADE_DEFS, abilities));
  assertValid({ issues: kitIssues, ok: kitIssues.length === 0 });
  // R-22.12, R-22.14, R-22.15, R-22.5, R-22.7: the class trees.
  const treeIssues = validateSkillTrees(SKILL_TREE_DEFS, HEARTWOOD_IDS);
  assertValid({ issues: treeIssues, ok: treeIssues.length === 0 });
  assertValid(validateCreatureCatalog(CREATURE_SOURCES, resolver));
  assertValid(validateMetaUpgradeCatalog(META_UPGRADE_SOURCES));
  assertValid(
    validateUnlockCatalog(UNLOCK_SOURCES, {
      creatures: CHARACTER_DEFS,
      bossIds: new Set(BOSS_DEFS.map((boss) => boss.id)),
      runModes: RUN_MODES,
    }),
  );
}

/** The content fingerprint for the authored catalogue (`R-16.8`). */
export const CONTENT_VERSION = "m3-1";

/**
 * Load the authored content: validate it, then build the read-only registry.
 * Throws on invalid content; never returns a partly-valid registry.
 */
export function loadContent(): ContentRegistry {
  validateAuthoredContent();
  return buildContentRegistry({
    contentVersion: CONTENT_VERSION,
    stores: {
      ability: createAbilityStore(ABILITY_DEFS),
      [CREATURE_STORE_KIND]: createCreatureStore(),
      [UPGRADE_STORE_KIND]: createUpgradeStore(UPGRADE_DEFS),
      [EVOLUTION_STORE_KIND]: createEvolutionStore(EVOLUTION_DEFS),
      [META_UPGRADE_STORE_KIND]: createMetaUpgradeStore(META_UPGRADE_DEFS),
      [UNLOCK_STORE_KIND]: createUnlockStore(UNLOCK_DEFS),
    },
  });
}
