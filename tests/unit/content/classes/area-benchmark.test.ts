/**
 * `R-20.9` — the area benchmark. Green on the shipped records at the rulebook's worked
 * figures, and red for a record mutated to break each score for each neighbouring pair of
 * classes (both directions, `AGENTS.md` §6). `R-21.1`'s pool floor is checked the same way.
 */
import { arrowAttributeCounts } from "@/content/arrow-attributes";
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById, type AbilityDef } from "@/content/abilities";
import {
  AOE_BENCH_MARGIN,
  CLASS_DEFS,
  CLASS_POOL_MIN_ABILITIES,
  areaScores,
  classPools,
  validateKits,
  type ClassDef,
} from "@/content/classes";
import type { ClassId } from "@/content/keys";
import { UPGRADE_DEFS } from "@/content/upgrades";

const BY_ID = abilityDefsById(ABILITY_DEFS);
const POOLS = classPools(UPGRADE_DEFS, BY_ID);
const cls = (id: ClassId): ClassDef => CLASS_DEFS.find((c) => c.id === id)!;
const scores = (id: ClassId, pools = POOLS, weapon = cls(id).weaponTypes[0]!) =>
  areaScores(cls(id), weapon, BY_ID.get(cls(id).basicAttackId)!, pools.get(id) ?? []);

/** `POOLS` with `id`'s pool replaced by `patch(pool)`. */
function poolsWith(id: ClassId, patch: (pool: readonly AbilityDef[]) => AbilityDef[]) {
  return new Map([...POOLS].map(([k, v]) => [k, k === id ? patch(v) : v] as const));
}
const copyOf = (def: AbilityDef, n: number): AbilityDef => ({
  ...def,
  id: `${def.id}_copy${n}` as AbilityDef["id"],
});
const inPool = (id: ClassId, ability: string): AbilityDef =>
  POOLS.get(id)!.find((a) => a.id === ability)!;

const issuesOf = (pools = POOLS) => validateKits(CLASS_DEFS, BY_ID, pools, arrowAttributeCounts());

describe("R-20.9 area benchmark", () => {
  it("R-20.9: is green on the shipped records", () => {
    expect(issuesOf()).toEqual([]);
  });

  it("R-20.9: reproduces the worked figures of the rulebook's table", () => {
    const crowd = (id: ClassId, weapon: string, tool: string): number =>
      scores(id, POOLS, weapon as never).tools.find((t) => t.id === tool)!.crowdDps;
    expect(crowd("mage", "staff", "glacial_bloom")).toBeCloseTo(200.8, 1);
    expect(crowd("mage", "staff", "flame_nova")).toBeCloseTo(139.2, 1);
    expect(crowd("mage", "staff", "voltaic_arc")).toBeCloseTo(28.9, 1);
    expect(crowd("mage", "staff", "thunderfall")).toBeCloseTo(17.4, 1);
    expect(crowd("warrior", "sword_shield", "cleave")).toBeCloseTo(95.2, 1);
    expect(crowd("warrior", "sword_shield", "landing_strike")).toBeCloseTo(43.2, 1);
    expect(crowd("warrior", "sword_shield", "stone_eruption")).toBeCloseTo(66.8, 1);
    expect(crowd("warrior", "sword_shield", "thornline_eruption")).toBeCloseTo(46.6, 1);
    expect(crowd("warrior", "sword_shield", "thornstorm_flurry")).toBeCloseTo(29.8, 1);
    expect(crowd("warrior", "sword_shield", "bramble_sweep")).toBeCloseTo(13.3, 1);
    expect(crowd("warrior", "greatsword", "cleave")).toBeCloseTo(122.9, 1);
    expect(crowd("archer", "bow", "skyfall_volley")).toBeCloseTo(66.7, 1);
    const [mage, axe, sword, archer] = [
      scores("mage"),
      scores("warrior", POOLS, "sword_shield"),
      scores("warrior", POOLS, "greatsword"),
      scores("archer"),
    ];
    expect([mage.peak, mage.kit]).toEqual([expect.closeTo(200.8, 1), expect.closeTo(386.3, 1)]);
    expect([axe.peak, axe.kit]).toEqual([expect.closeTo(95.2, 1), expect.closeTo(294.8, 0)]);
    expect([sword.peak, sword.kit]).toEqual([expect.closeTo(122.9, 1), expect.closeTo(322.6, 0)]);
    expect([archer.peak, archer.kit]).toEqual([expect.closeTo(66.7, 1), expect.closeTo(66.7, 1)]);
    // The ratios the rulebook states.
    expect(mage.peak / sword.peak).toBeCloseTo(1.63, 2);
    expect(mage.kit / sword.kit).toBeCloseTo(1.2, 2);
    expect(axe.peak / archer.peak).toBeCloseTo(1.43, 2);
    expect(axe.kit / archer.kit).toBeCloseTo(4.4, 1);
    expect(AOE_BENCH_MARGIN).toBe(1.1);
  });

  it("R-20.9: scores the Warrior once per weapon type, and the greatsword's wider arc counts", () => {
    expect(scores("warrior", POOLS, "greatsword").peak).toBeGreaterThan(
      scores("warrior", POOLS, "sword_shield").peak,
    );
  });

  describe("red for a record mutated to break each score of each neighbouring pair", () => {
    const cases: {
      name: string;
      lower: ClassId;
      score: "peak" | "kit";
      pools: ReturnType<typeof poolsWith>;
    }[] = [
      {
        name: "Warrior peak above the Mage's margin",
        lower: "warrior",
        score: "peak",
        pools: poolsWith("warrior", (p) => [
          ...p,
          { ...copyOf(inPool("warrior", "stone_eruption"), 1), baseDamage: 200 },
        ]),
      },
      {
        name: "Warrior kit above the Mage's margin",
        lower: "warrior",
        score: "kit",
        pools: poolsWith("warrior", (p) => [...p, copyOf(inPool("warrior", "stone_eruption"), 1)]),
      },
      {
        name: "Archer peak above the Warrior's margin",
        lower: "archer",
        score: "peak",
        // Scaled from the shipped scores, so the Warrior's peak (axe, the lower weapon) is
        // midway into the margin above the Archer's, whatever the Warrior's values are: above the
        // Archer, so a check without the margin (`>=` or `>`) passes it, and below the margin.
        pools: poolsWith("archer", (p) =>
          p.map((a) =>
            a.id === "skyfall_volley"
              ? {
                  ...a,
                  baseDamage:
                    (a.baseDamage * scores("warrior", POOLS, "sword_shield").peak) /
                    (scores("archer").peak * ((1 + AOE_BENCH_MARGIN) / 2)),
                }
              : a,
          ),
        ),
      },
      {
        name: "Archer kit above the Warrior's margin",
        lower: "archer",
        score: "kit",
        pools: poolsWith("archer", (p) => [
          ...p,
          ...[1, 2, 3, 4].map((n) => copyOf(inPool("archer", "skyfall_volley"), n)),
        ]),
      },
    ];
    for (const c of cases) {
      it(`R-20.9: ${c.name}`, () => {
        const issue = issuesOf(c.pools).find(
          (i) => i.ruleId === "R-20.9" && i.field === `${c.lower}.areaScore.${c.score}`,
        );
        expect(issue, c.name).toBeDefined();
        expect(issue!.file).toBe(`content/classes/${c.lower}.ts`);
        expect(issue!.message).toContain(c.score);
        // The un-mutated table is green, so the red is the mutation's.
        expect(issuesOf()).toEqual([]);
      });
    }

    it("R-20.9: red when the higher class loses its lead (Mage nerfed below the Warrior's margin)", () => {
      const pools = poolsWith("mage", (p) =>
        p.map((a) => ({ ...a, baseDamage: a.baseDamage * 0.2 })),
      );
      const fields = issuesOf(pools).map((i) => i.field);
      expect(fields).toContain("warrior.areaScore.peak");
      expect(fields).toContain("warrior.areaScore.kit");
    });
  });

  it("R-20.9: a mutated area multiplier breaks the ordering: the Archer's areaDamagePct raised", () => {
    const hot = CLASS_DEFS.map((c) =>
      c.id === "archer"
        ? {
            ...c,
            statModifiers: c.statModifiers.map((m) =>
              m.stat === "areaDamagePct" ? { ...m, value: 0.6 } : m,
            ),
          }
        : c,
    );
    expect(
      validateKits(hot, BY_ID, POOLS, arrowAttributeCounts()).some((i) => i.ruleId === "R-20.9"),
    ).toBe(true);
  });
});

describe("R-21.1 pool floor", () => {
  const ATTRIBUTES = arrowAttributeCounts();
  const floorIssues = (pools: typeof POOLS, counts: ReadonlyMap<ClassId, number> = ATTRIBUTES) =>
    validateKits(CLASS_DEFS, BY_ID, pools, counts).filter((i) => i.ruleId === "R-21.1");

  it("R-21.1: is red for a class whose skills plus attributes drop below CLASS_POOL_MIN_ABILITIES, naming the class", () => {
    for (const id of ["archer", "mage", "warrior"] as const) {
      const keep = CLASS_POOL_MIN_ABILITIES - 1 - (ATTRIBUTES.get(id) ?? 0);
      const short = poolsWith(id, (p) => p.slice(0, keep));
      const issue = floorIssues(short).find((i) => i.field === `${id}.pool`);
      expect(issue?.file).toBe(`content/classes/${id}.ts`);
    }
  });

  it("R-21.1: is green at exactly the floor", () => {
    const exact = poolsWith("mage", (p) => p.slice(0, CLASS_POOL_MIN_ABILITIES));
    expect(floorIssues(exact)).toEqual([]);
  });

  it("R-21.1 amendment: the shipped Archer passes on its 3 skills plus its 4 attributes", () => {
    expect(POOLS.get("archer")).toHaveLength(3);
    expect(ATTRIBUTES.get("archer")).toBe(4);
    expect(floorIssues(POOLS)).toEqual([]);
  });

  it("R-21.1 amendment: an Archer with too few skills plus attributes is rejected", () => {
    const fewer = new Map(ATTRIBUTES);
    fewer.set("archer", 2); // 3 skills + 2 attributes = 5
    expect(floorIssues(POOLS, fewer).map((i) => i.field)).toEqual(["archer.pool"]);
    // Without its attributes the Archer's 3 skills alone fall short: the attributes are counted.
    expect(floorIssues(POOLS, new Map()).map((i) => i.field)).toEqual(["archer.pool"]);
  });
});
