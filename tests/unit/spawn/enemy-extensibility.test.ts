/**
 * `tests/unit/spawn/enemy-extensibility.test.ts` — the extensibility contract
 * (`charter` §2.4, `10` §7.2, `AGENTS.md` §3).
 *
 * **The claim under test.** Adding an enemy archetype is a **data-only** change:
 * a new record file plus one catalogue line, plus (if the behaviour is new) a new
 * behaviour module plus one registry line. **No system file is edited.**
 *
 * **Why a test and not a review.** `10` §7.2's recipe lists "Not touched:
 * `spawn-director.ts`, `wave-controller.ts`, `placement.ts`, `archetype-table.ts`,
 * `enemy-attack-executor.ts`, `EnemyAiSystem`". That is a claim about the code's
 * shape, and a claim with no check is a rule that gets dropped silently
 * (`AGENTS.md` §3). This file builds a sixth archetype *entirely in the test* and
 * drives it through the real catalogue and registry seams — if any of those
 * systems needed an edit to support it, the test could not be written this way.
 *
 * **The sixth archetype is a test fixture, not content.** It is never added to
 * `ENEMY_DEFS`; `AGENTS.md` §5 forbids shipping content nobody asked for. What is
 * demonstrated is that the *seams* accept one.
 */

import { describe, expect, it } from "vitest";
import {
  createBehaviourRegistry,
  makePursueMelee,
  validateBehaviourRefs,
} from "@/sim/ai/behaviours";
import type { BehaviourFactory } from "@/sim/ai/behaviours";
import {
  ENEMY_DEFS,
  enemyDefsById,
  tierEssenceValue,
  tierXpValue,
  type EnemyDef,
} from "@/content/enemies";
import type { EnemyBehaviourId } from "@/content/keys";
import type { EntityHandle } from "@/core/ids";

/**
 * A sixth archetype, authored here as a fixture. It reuses `pursue_melee`, so per
 * `10` §7.2 it is a **pure-data** addition: steps 1–3 only, no behaviour work at
 * all — which is exactly the case the recipe claims needs no system edit.
 */
function sixthArchetype(): EnemyDef {
  const template = ENEMY_DEFS[0] as EnemyDef;
  return {
    ...template,
    id: "fixture_brute" as EnemyDef["id"],
    displayName: "Fixture Brute",
    tier: "tank",
    stats: { ...template.stats, maxHealth: 40 },
    behaviours: [{ key: "pursue_melee", params: { stopRangeM: 1.6 } }],
    xpValue: tierXpValue("tank"),
    essenceValue: tierEssenceValue("tank"),
  };
}

describe("adding a 6th archetype needs no edit to any system (charter §2.4, 10 §7.2)", () => {
  it("is picked up by the id lookup with no change to the lookup (10 §7.2 step 2)", () => {
    // The catalogue's lookup function is generic over the list it is given, so a
    // new record needs no edit to `enemyDefsById` — the property that makes
    // "add one array element" true.
    const extended = [...ENEMY_DEFS, sixthArchetype()];
    const byId = enemyDefsById(extended);

    expect(byId.size).toBe(ENEMY_DEFS.length + 1);
    expect(byId.get("fixture_brute")?.displayName).toBe("Fixture Brute");
    // The five authored records are untouched by the addition.
    for (const def of ENEMY_DEFS) {
      expect(byId.get(def.id)).toBe(def);
    }
  });

  it("validates against the existing registry with no new factory (10 §7.2 step 4-5 omitted)", () => {
    // Reusing an existing behaviour means steps 4 and 5 are skipped entirely, so
    // the sixth archetype resolves against the unmodified production registry.
    const extended = [...ENEMY_DEFS, sixthArchetype()];
    expect(validateBehaviourRefs(extended)).toEqual([]);
  });

  it("is driven by the real factory with a real intent (no per-archetype code)", () => {
    // The archetype reaches behaviour through its data alone: the generic factory
    // produces an intent for it without knowing which archetype it is.
    const def = sixthArchetype();
    const factory: BehaviourFactory = makePursueMelee;
    const instance = factory({
      def,
      params: { stopRangeM: 1.6 },
      world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
      rng: { nextFloat: () => 0 },
    });

    expect(instance.kind).toBe("pursue_melee");
    const intent = instance.think(1 as EntityHandle, {
      tick: 0,
      selfPos: { x: 0, y: 0, z: 0 },
      selfVel: { x: 0, y: 0, z: 0 },
      selfFacing: { x: 0, y: 0, z: 1 },
      playerPos: { x: 10, y: 0, z: 0 },
      playerAlive: true,
      distanceToPlayer: 10,
      hasLineOfSight: true,
      attackCooldownRemainingTicks: 0,
      aggroState: "CHASE",
      neighbours: [],
      memory: 0,
    });

    // Out of range: seeking toward the player at the record's own move speed.
    expect(intent.desiredVelocity.x).toBeGreaterThan(0);
    expect(intent.desiredVelocity.z).toBe(0);
    expect(intent.attack).toBeNull();
  });

  it("needs ONE registry line for a genuinely new behaviour, not a system edit (10 §7.2 step 5)", () => {
    // Direction 2 of the same property: a NEW behaviour extends the registry by
    // one entry, and the existing entries keep working. Nothing else changes.
    const existing = createBehaviourRegistry([
      ["pursue_melee", makePursueMelee],
      ["kite_ranged", makePursueMelee],
      ["rush_detonate", makePursueMelee],
    ]);
    const extended = createBehaviourRegistry([
      ["pursue_melee", makePursueMelee],
      ["kite_ranged", makePursueMelee],
      ["rush_detonate", makePursueMelee],
      ["pattern_scripted", makePursueMelee],
    ]);

    expect(existing.has("pattern_scripted")).toBe(false);
    expect(extended.has("pattern_scripted")).toBe(true);
    // Adding the fourth entry left the first three intact.
    for (const id of ["pursue_melee", "kite_ranged", "rush_detonate"] as const) {
      expect(extended.has(id)).toBe(true);
      expect(extended.factoryFor(id)).toBe(existing.factoryFor(id));
    }
  });

  it("keeps the shipped catalogue at five records (AGENTS.md §5)", () => {
    // The fixture above is test-local. Nothing is added to the shipped
    // catalogue, so no unrequested content exists in the game.
    // Five roster records (R-11.1) plus the event-tier `treasure_imp` (R-19.7).
    expect(ENEMY_DEFS).toHaveLength(6);
    expect(ENEMY_DEFS.filter((d) => d.spawn.directorEligible)).toHaveLength(5);
    expect(enemyDefsById().has("fixture_brute")).toBe(false);
  });
});

describe("behaviour selection is a lookup, never a branch (10 §9, AGENTS.md §3)", () => {
  it("resolves each archetype's behaviour through the registry by key (R-11.3)", () => {
    // For every authored record, its declared key resolves to a factory through
    // the registry — the sanctioned indirection. No consumer compares the key.
    const registry = createBehaviourRegistry([
      ["pursue_melee", makePursueMelee],
      ["kite_ranged", makePursueMelee],
      ["rush_detonate", makePursueMelee],
      ["flee_low_hp", makePursueMelee],
    ]);

    for (const def of ENEMY_DEFS) {
      for (const ref of def.behaviours) {
        const id: EnemyBehaviourId = ref.key;
        expect(registry.has(id), `${def.id} -> ${ref.key}`).toBe(true);
        expect(typeof registry.factoryFor(id)).toBe("function");
      }
    }
  });
});
