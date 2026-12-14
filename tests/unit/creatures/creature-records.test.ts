import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { classById } from "@/content/classes";
import { CHARACTER_DEFS, CREATURE_STAT_MULT_MAX, charactersById } from "@/content/creatures";
import type { CharacterDef } from "@/content/creatures";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import {
  CREATURE_STORE_KIND,
  assertValid,
  createContentResolver,
  createCreatureStore,
  loadContent,
  validateCreature,
  validateCreatureCatalog,
} from "@/content/registry";
import { abilitySlotsFor } from "@/sim/abilities";
import {
  CREATURE_LOADOUT,
  START_CREATURE_IDS,
  checkCreatureChoice,
  loadoutAbilitiesAreLoaded,
  publishStartingLoadout,
} from "@/sim/progression/start-loadout-caller";
import { generateOffers, CHOICE_COUNT } from "@/sim/upgrades";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { createRngStreams } from "@/core/rng";
import { makeSim } from "../../harness/make-sim";

const FILE = "content/creatures/test.ts";
const resolver = createContentResolver();
const ember = CHARACTER_DEFS[0]!;

/** `R-15.8` — a copy of Maren's record (`emberling`) with `overrides` applied. */
function variant(overrides: Partial<CharacterDef>): CharacterDef {
  return { ...ember, ...overrides };
}

describe("creature records (R-15.7, R-15.8, D-91)", () => {
  it("R-15.7: the catalogue holds emberling, aquafin and thornback, looked up by id", () => {
    expect(CHARACTER_DEFS.map((d) => d.id)).toEqual(["emberling", "aquafin", "thornback"]);
    expect(START_CREATURE_IDS).toEqual(["emberling", "aquafin", "thornback"]);
    const store = createCreatureStore();
    expect(store.kind).toBe(CREATURE_STORE_KIND);
    expect(store.get("aquafin")?.classId).toBe("archer");
    expect(charactersById().get("thornback")?.id).toBe("thornback");
  });

  it("D-462: each record takes its class's stat block (R-20.2), replacing D-91's equality", () => {
    for (const def of CHARACTER_DEFS) {
      const cls = classById(def.classId)!;
      expect(def.baseMaxHealth).toBe(PLAYER_BASE_HEALTH * cls.healthMult);
      expect(def.baseMoveSpeedMult).toBe(cls.moveSpeedMult);
      expect(def.statModifiers).toEqual(cls.statModifiers);
      expect(def.startingAbilityId).toBe(cls.basicAttackId);
      // Each creature names its always-on passive (D-668).
      expect(def.passiveTraitId).toMatch(/_attunement$/);
    }
    expect(CHARACTER_DEFS.map((d) => d.classId)).toEqual(["mage", "archer", "warrior"]);
    const starts = new Set(CHARACTER_DEFS.map((d) => d.startingAbilityId));
    const ults = new Set(CHARACTER_DEFS.map((d) => d.ultimateId));
    expect(starts.size).toBe(3);
    expect(ults.size).toBe(3);
  });

  it("R-15.8: the authored records validate and the loader accepts them", () => {
    const report = validateCreatureCatalog(
      CHARACTER_DEFS.map((def) => ({ file: FILE, def })),
      resolver,
    );
    expect(report.issues).toEqual([]);
    expect(() => loadContent()).not.toThrow();
    expect(loadContent().lookup(CREATURE_STORE_KIND, "emberling")).toBeDefined();
  });

  it("R-15.8: a move speed of 1.31 is rejected naming file, field and rule", () => {
    const issues = validateCreature(variant({ baseMoveSpeedMult: 1.31 }), FILE, resolver);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      file: FILE,
      field: "emberling.baseMoveSpeedMult",
      ruleId: "R-15.8",
    });
    expect(() => assertValid({ issues, ok: false })).toThrow(/test\.ts.*R-15\.8/);
  });

  it("R-15.8: a 1.31 percent modifier and a 1.31x health are rejected; 1.30 passes", () => {
    const pct = validateCreature(
      variant({ statModifiers: [{ stat: "moveSpeedPct", mode: "pct", value: 0.31 }] }),
      FILE,
      resolver,
    );
    expect(pct.map((i) => i.field)).toEqual(["emberling.statModifiers[0]"]);
    const health = validateCreature(
      variant({ baseMaxHealth: PLAYER_BASE_HEALTH * 1.31 }),
      FILE,
      resolver,
    );
    expect(health.map((i) => i.field)).toEqual(["emberling.baseMaxHealth"]);
    expect(CREATURE_STAT_MULT_MAX).toBe(1.3);
    expect(validateCreature(variant({ baseMoveSpeedMult: 1.3 }), FILE, resolver)).toEqual([]);
  });

  it("R-5.1: an ultimateId that is not an ultimate, and a missing ability, are rejected", () => {
    const standard = ABILITY_DEFS.find((a) => !a.isUltimate)!;
    const notUlt = validateCreature(variant({ ultimateId: standard.id }), FILE, resolver);
    expect(notUlt.map((i) => i.field)).toEqual(["emberling.ultimateId"]);
    const missing = validateCreature(
      variant({ startingAbilityId: "nope" as CharacterDef["startingAbilityId"] }),
      FILE,
      resolver,
    );
    // A missing ability is also not the class's basic attack (R-20.6).
    expect(missing.map((i) => i.ruleId).sort()).toEqual(["R-20.6", "R-5.2"]);
    expect(missing.every((i) => i.field === "emberling.startingAbilityId")).toBe(true);
  });
});

describe("run setup reads the creature record (R-5.1, R-5.2, R-15.7)", () => {
  it("R-5.2: CREATURE_LOADOUT is the records' ability ids resolved, one row per record", () => {
    const abilities = abilityDefsById(ABILITY_DEFS);
    expect(loadoutAbilitiesAreLoaded()).toBe(true);
    expect(CREATURE_LOADOUT).toHaveLength(CHARACTER_DEFS.length);
    for (const def of CHARACTER_DEFS) {
      const row = CREATURE_LOADOUT.find((r) => r.creatureId === def.id)!;
      expect(row.starting).toBe(abilities.get(def.startingAbilityId));
      expect(row.ultimate).toBe(abilities.get(def.ultimateId));
    }
  });

  for (const def of CHARACTER_DEFS) {
    it(`R-5.1: ${def.id} starts with its ability in slot 0 and its ultimate in the ultimate slot`, () => {
      const harness = makeSim({
        content: loadContent(),
        runSeed: 77,
        mode: "classic",
        creatureId: def.id,
        difficulty: "Normal",
      });
      const slots = abilitySlotsFor(harness.sim.world);
      expect(slots).not.toBeNull();
      expect(slots!.active[0]?.defId).toBe(def.startingAbilityId);
      expect(slots!.ultimate?.defId).toBe(def.ultimateId);
      expect(slots!.passive.every((p) => p === null)).toBe(true);
    });
  }

  it("R-15.7: a locked creature id is refused, an unknown id is refused, an owned one passes", () => {
    const world = { slots: null } as Parameters<typeof publishStartingLoadout>[0];
    expect(checkCreatureChoice("aquafin", ["emberling"])).toBe("locked");
    expect(publishStartingLoadout(world, "aquafin", ["emberling"])).toBeNull();
    expect(world.slots).toBeNull();
    expect(checkCreatureChoice("nobody", ["nobody"])).toBe("unknown");
    expect(checkCreatureChoice("aquafin", ["emberling", "aquafin"])).toBe("ok");
    expect(publishStartingLoadout(world, "aquafin", ["emberling", "aquafin"])).not.toBeNull();
    expect(world.slots).not.toBeNull();
  });
});

describe("offers never run empty for any creature (R-10.15, D-92)", () => {
  for (const def of CHARACTER_DEFS) {
    it(`R-10.15: ${def.id} is never offered an empty screen over a long run`, () => {
      const rng = createRngStreams(2024).STREAM_CHOICE;
      const applied = new Map<string, number>();
      const owned: { id: string; level: number }[] = [
        { id: def.startingAbilityId, level: 1 },
        { id: def.ultimateId, level: 1 },
      ];
      for (let level = 2; level <= 150; level += 1) {
        const result = generateOffers(
          {
            creatureTags: def.tags,
            ownedAbilities: owned,
            activeSlotsFull: false,
            passiveSlotsFull: false,
            appliedCounts: [...applied].map(([id, count]) => ({ id, count })),
            banished: [],
            playerLevel: level,
            fortune: 0,
            // R-21.12: the class's own pool, so a class-gated record cannot empty it unseen.
            classId: def.classId,
          },
          rng,
          { ownedTags: new Set(def.tags) },
        );
        // The pool is finite and the tier-3 fallback is blocked (`04` §8.2), so a screen is
        // full while the pool lasts and never empty after: the heal fallback always remains.
        expect(result.offers.length, `${def.id} level ${level}`).toBeGreaterThan(0);
        if (level <= 40) expect(result.offers.length).toBe(CHOICE_COUNT);
        const pick = result.offers[0]!;
        applied.set(pick.id, (applied.get(pick.id) ?? 0) + 1);
        for (const effect of pick.effects) {
          if (effect.kind === "grantAbility") owned.push({ id: effect.abilityId, level: 1 });
        }
      }
      expect(UPGRADE_DEFS.length).toBeGreaterThan(0);
    });
  }
});
