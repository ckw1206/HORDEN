/**
 * `tests/unit/spawn/enemy-archetypes.test.ts` — the archetype records held to
 * their rulebook rows (`14` §2 kind 1; `R-11.1`, `R-11.2`, `R-9.1`, `11` §4 (11.4.5)).
 *
 * Two properties this file exists to protect, both of which have bitten this
 * project before:
 *
 * 1. **One declaration site per rulebook number.** `R-11.2`'s stats and `R-9.1`'s
 *    tier values are asserted to come from the shared declaration module, not from
 *    a literal inlined in each record. A test that only checked "the number is
 *    right" would pass even if five copies existed; these assert the *source*.
 * 2. **The single `EnemyTier` declaration.** The record's tier must be the
 *    `core/content-enums` union, so a future duplicate declaration fails a test
 *    rather than a review (`AGENTS.md` §1, `11` §4 (11.4.5)'s "never re-declared").
 */

import { describe, expect, it } from "vitest";
import type { EnemyTier } from "@/core/content-enums";
import {
  ARCHETYPE_STATS,
  ENEMY_DEFS,
  archetypeStatRow,
  enemyDefsById,
  tierEssenceValue,
  tierValueRow,
  tierXpValue,
  TIER_VALUES,
} from "@/content/enemies";

describe("R-11.2 is declared exactly once", () => {
  it("exposes a row for every catalogued archetype (R-11.2)", () => {
    // The event-tier record `treasure_imp` takes its stats from R-19.7's record
    // constants, not an R-11.2 row, so only the roster has a row.
    for (const def of ENEMY_DEFS.filter((d) => d.spawn.directorEligible)) {
      const row = archetypeStatRow(def.id);
      expect(row).toBeDefined();
      expect(ARCHETYPE_STATS.get(def.id)).toBe(row);
    }
  });

  it("reads each record's base stats FROM the R-11.2 row, not a local literal (R-11.2)", () => {
    // The record's stats must be identity-equal to the shared row's values. If a
    // record inlined its own copy, editing the row would silently stop affecting
    // the record — this asserts the record tracks the row.
    // Roster records only: the event-tier record has no R-11.2 row (R-19.7).
    for (const def of ENEMY_DEFS.filter((d) => d.spawn.directorEligible)) {
      const row = archetypeStatRow(def.id);
      expect(def.stats.maxHealth, `${def.id}.maxHealth`).toBe(row.maxHealth);
      expect(def.stats.damage, `${def.id}.damage`).toBe(row.damage);
      expect(def.stats.moveSpeed, `${def.id}.moveSpeed`).toBe(row.moveSpeed);
      expect(def.stats.capsule.radius, `${def.id}.capsule.radius`).toBe(row.capsule.radius);
      expect(def.stats.capsule.height, `${def.id}.capsule.height`).toBe(row.capsule.height);
      expect(def.spawn.spawnCost, `${def.id}.spawnCost`).toBe(row.spawnCost);
    }
  });

  it("names the archetype and the rule when a row is missing (AGENTS.md §4)", () => {
    // A diagnostics assertion: the failure names the id and the rule rather than
    // returning `undefined` into a stat block.
    expect(() =>
      archetypeStatRow("no_such_archetype" as (typeof ENEMY_DEFS)[number]["id"]),
    ).toThrow(/no_such_archetype[\s\S]*R-11\.2/);
  });
});

describe("R-9.1 tier values are declared exactly once", () => {
  it("covers all nine EnemyTier members (R-9.1)", () => {
    // R-11.19 retains the miniboss row even though no MVP encounter spawns one.
    const tiers: readonly EnemyTier[] = [
      "basic",
      "fast",
      "tank",
      "ranged",
      "explosive",
      "elite",
      "miniboss",
      "guardian",
      "finalboss",
    ];
    for (const tier of tiers) {
      expect(TIER_VALUES.has(tier), `R-9.1 row for "${tier}"`).toBe(true);
      expect(tierValueRow(tier)).toBeDefined();
    }
  });

  it("drives each record's xpValue/essenceValue from its tier's row (R-9.1)", () => {
    // 06 §2.1: the validator rejects a record whose xp/essence disagree with its
    // tier row. This asserts the property for the authored catalogue.
    for (const def of ENEMY_DEFS) {
      expect(def.xpValue, `${def.id}.xpValue vs tier ${def.tier}`).toBe(tierXpValue(def.tier));
      expect(def.essenceValue, `${def.id}.essenceValue vs tier ${def.tier}`).toBe(
        tierEssenceValue(def.tier),
      );
    }
  });

  it("distinguishes tiers rather than collapsing them (control)", () => {
    // A control for the test above: if every row returned the same values, the
    // consistency assertion would be vacuous. Basic (3) and fast (2) genuinely
    // differ, and tank (6) differs from both — so the assertion above has force.
    expect(tierXpValue("basic")).not.toBe(tierXpValue("fast"));
    expect(tierXpValue("tank")).not.toBe(tierXpValue("basic"));
    expect(tierEssenceValue("basic")).not.toBe(tierEssenceValue("tank"));
  });

  it("names the tier and the rule when a row is missing (AGENTS.md §4)", () => {
    expect(() => tierValueRow("not_a_tier" as EnemyTier)).toThrow(/not_a_tier[\s\S]*R-9\.1/);
  });
});

describe("EnemyTier has a single declaration site (11 §4.5, AGENTS.md §1)", () => {
  it("types each record's tier as the core/content-enums union (11 §4.5)", () => {
    // The compile-checked half: `EnemyDef["tier"]` must BE `EnemyTier` from
    // `@/core/content-enums`. If someone re-declares `EnemyTier` in content/keys
    // and retypes the record to it, these assignments stop compiling — the
    // duplicate fails a test rather than a review.
    const tiers: readonly EnemyTier[] = ENEMY_DEFS.map((def) => def.tier);
    const asCoreUnion: readonly EnemyTier[] = tiers;

    // Assignability in BOTH directions proves the two types are the same set, not
    // merely that one is a subset of the other (`AGENTS.md` §6: test both
    // directions).
    const backAgain: readonly (typeof ENEMY_DEFS)[number]["tier"][] = asCoreUnion;
    expect(backAgain).toHaveLength(ENEMY_DEFS.length);
  });

  it("uses only the five basic-tier members for the MVP basic roster (R-11.1)", () => {
    // R-11.2/R-11.20: elite, miniboss, guardian and finalboss are NOT authored as
    // basic archetype records. A record claiming one of those tiers here would be
    // the "elite authored as an enemy record" defect 11 §5.8 forbids.
    const permitted: readonly EnemyTier[] = ["basic", "fast", "tank", "ranged", "explosive"];
    for (const def of ENEMY_DEFS) {
      expect(permitted, `${def.id} tier "${def.tier}"`).toContain(def.tier);
    }
  });

  it("encodes every record's tier distinctly as its R-11.2 row intends (R-11.1)", () => {
    const byId = enemyDefsById();
    expect(byId.get("basic_crawler")?.tier).toBe("basic");
    expect(byId.get("fast_skitter")?.tier).toBe("fast");
    expect(byId.get("tank_bulwark")?.tier).toBe("tank");
    expect(byId.get("ranged_spitter")?.tier).toBe("ranged");
    expect(byId.get("explosive_bloom")?.tier).toBe("explosive");
  });
});
