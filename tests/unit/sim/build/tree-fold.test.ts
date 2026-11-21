/**
 * The tree half of the permanent-build fold and its run effects. Rules: R-22.8 (fold, clamp,
 * hash only when non-empty), R-22.7 (heartwood stat entries inside the clamp, the projectile
 * add on the basic attack, the status-duration factor on statuses the player applies),
 * R-16.5 (heartwoods reach the hash).
 */
import { describe, expect, it } from "vitest";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import { PERMANENT_BUILD_PCT_MAX, type BuildEntry } from "@/content/gear";
import { treeByClass, TREE_PASSIVE_MAX_RANK, type SkillTreeDef } from "@/content/skill-trees";
import { foldBuild, foldTreeNodes } from "@/sim/build";
import { statusEffectDef } from "@/sim/combat/status-effects/registry";
import { applyStatusToEntity, statusStoreFor } from "@/sim/systems/status-effect-system";
import { stateHash } from "@/sim/hash";
import {
  heartwoodProjectileAdd,
  heartwoodProjectileAddMax,
  heartwoodStatusDurationMult,
} from "@/sim/heartwoods";
import { createFireScratch } from "@/sim/abilities";
import { TUNING_PROJECTILE_ADD_MAX } from "@/sim/abilities/tunings";
import { ABILITY_DEFS } from "@/content/abilities";
import { RUN_PROGRESSION_PLACEMENT } from "@/sim/hash/hashed-fields";
import { heartwoodProjection } from "@/sim/hash/loot-fold";
import { createRunProgression } from "@/sim/progression";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim } from "../../../harness/make-sim";
import { projectileStoreFor } from "@/sim/systems/projectile-system";
import type { Sim } from "@/sim";
import { spawnDummy } from "../../abilities/ability-harness";

const ARCHER = treeByClass("archer") as SkillTreeDef;
const find = (lines: readonly BuildEntry[], stat: string, element?: string) =>
  lines.find((e) => e.stat === stat && e.element === element);

describe("R-22.19 folding held ranks", () => {
  it("R-22.19: a passive adds its entry once per rank, in the entry's mode", () => {
    const { buildEntries, heartwoods } = foldBuild("archer", [], {
      archer_quickdraw_t1: 2,
      archer_quickdraw_t2: 1,
    });
    // t1 attack speed 4 BP x 2 ranks x 0.0075; t2 crit chance 4 BP x 0.004 (a chance key adds flat)
    expect(find(buildEntries, "basicAttackSpeedPct")?.value).toBeCloseTo(0.06, 9);
    expect(find(buildEntries, "basicAttackSpeedPct")?.mode).toBe("pct");
    expect(find(buildEntries, "critChance")?.value).toBeCloseTo(0.016, 9);
    expect(find(buildEntries, "critChance")?.mode).toBe("flat");
    expect(heartwoods).toEqual([]);
  });

  it("R-22.19: a crossing and a bundle skill add their bundle once, whatever the rank", () => {
    const { buildEntries } = foldBuild("archer", [], { archer_x_hail_of_needles: 1 });
    expect(find(buildEntries, "basicAttackSpeedPct")?.value).toBeCloseTo(0.045, 9);
    expect(find(buildEntries, "areaDamagePct")?.value).toBeCloseTo(0.072, 9);
    const wind = foldBuild("archer", [], { archer_driftwind_b2: 1 });
    expect(find(wind.buildEntries, "maxHealthPct")?.value).toBeCloseTo(0.09, 9);
    expect(find(wind.buildEntries, "healthRegenPerSecond")?.value).toBeCloseTo(0.6, 9);
  });

  it("R-22.19: an elementPct passive folds per element", () => {
    const { buildEntries } = foldBuild("archer", [], {
      archer_skysquall_t1: 1,
      archer_skysquall_t2: 1,
    });
    expect(find(buildEntries, "elementPct", "Fire")?.value).toBeCloseTo(0.06, 9);
    expect(find(buildEntries, "elementPct", "Water")?.value).toBeCloseTo(0.06, 9);
    expect(find(buildEntries, "elementPct")).toBeUndefined();
  });

  it("R-22.7: a keystone's stat entries join the tree lines and its id is listed, ascending", () => {
    const lines: BuildEntry[] = [];
    const out = foldTreeNodes("archer", { splinterfletch: 1, hair_trigger: 1 }, lines);
    expect(out.heartwoods).toEqual(["hair_trigger", "splinterfletch"]);
    expect(lines.filter((l) => l.stat === "basicAttackDamagePct").map((l) => l.value)).toEqual([
      -0.2, -0.3,
    ]);
    const { buildEntries } = foldBuild("archer", [], { splinterfletch: 1, hair_trigger: 1 });
    expect(find(buildEntries, "basicAttackDamagePct")?.value).toBeCloseTo(-0.5, 9);
    expect(find(buildEntries, "basicAttackSpeedPct")?.value).toBeCloseTo(0.4, 9);
    expect(find(buildEntries, "areaDamagePct")?.value).toBeCloseTo(0.25, 9);
  });

  it("R-22.8: tree and gear lines share one clamp per stat key", () => {
    const gearHeavy = {
      baseId: "wildgrip_gloves",
      rarity: "ultimate" as const,
      upgradeLevel: 10,
      affixes: [],
    };
    const allPassives = Object.fromEntries(
      ARCHER.nodes.filter((n) => n.kind === "passive").map((n) => [n.id, n.maxRank]),
    );
    const total = foldBuild("archer", [gearHeavy], allPassives);
    for (const e of total.buildEntries) {
      if (e.mode === "pct") expect(e.value).toBeLessThanOrEqual(PERMANENT_BUILD_PCT_MAX);
    }
    expect(foldBuild("archer", [], allPassives).buildEntries.length).toBeGreaterThan(0);
  });

  it("R-22.19: unknown ids, the start node, ranks below 1 and another class's nodes are ignored; a rank above the maximum is clamped", () => {
    expect(
      foldBuild("archer", [], {
        archer_start: 1,
        ghost: 1,
        mage_pyreheart_t1: 1,
        archer_quickdraw_t1: 0,
      }),
    ).toEqual({
      buildEntries: [],
      weaponType: undefined,
      heartwoods: [],
      tunings: [],
      guaranteedOffers: [],
    });
    expect(foldBuild("archer", [], { archer_quickdraw_t1: 9 })).toEqual(
      foldBuild("archer", [], { archer_quickdraw_t1: TREE_PASSIVE_MAX_RANK }),
    );
    expect(foldBuild("archer", [], { archer_quickdraw_t1: 9 })).not.toEqual(
      foldBuild("archer", [], { archer_quickdraw_t1: TREE_PASSIVE_MAX_RANK - 1 }),
    );
  });
});

describe("R-22.16, R-22.19 folding tunings", () => {
  it("R-22.16: an *Add tuning is summed over ranks and abilities, in ascending ability id then field", () => {
    const { tunings } = foldBuild("archer", [], {
      archer_skysquall_a2: 2,
      archer_quickdraw_b2: 1,
    });
    expect(tunings).toEqual([
      { abilityId: "ember_arrow", field: "statusChanceAdd", value: 0.2 },
      { abilityId: "rime_arrow", field: "statusChanceAdd", value: 0.2 },
      { abilityId: "storm_arrow", field: "statusChanceAdd", value: 0.2 },
      { abilityId: "swiftshot", field: "projectileCountAdd", value: 1 },
      { abilityId: "venom_arrow", field: "statusChanceAdd", value: 0.2 },
    ]);
  });

  it("R-22.16: cooldownMult multiplies per rank and across nodes", () => {
    const { tunings } = foldBuild("archer", [], { archer_driftwind_a2: 2 });
    expect(tunings).toHaveLength(1);
    expect(tunings[0]?.field).toBe("cooldownMult");
    expect(tunings[0]?.value).toBeCloseTo(0.81, 9);
  });
});

describe("R-22.17 the guaranteed offers", () => {
  const sig = (dir: string) => `archer_${dir}_sig`;
  it("R-22.17: an invested direction guarantees its signature upgrade, none without the signature skill", () => {
    expect(foldBuild("archer", [], { archer_quickdraw_t1: 2 }).guaranteedOffers).toEqual([]);
    expect(foldBuild("archer", [], { [sig("quickdraw")]: 1 }).guaranteedOffers).toEqual([
      "up_new_umbral_darts",
    ]);
  });

  it("R-22.17: at most TREE_GUARANTEE_MAX, by points in the direction then direction order", () => {
    const three = foldBuild("archer", [], {
      [sig("quickdraw")]: 1,
      [sig("skysquall")]: 1,
      [sig("driftwind")]: 1,
    }).guaranteedOffers;
    expect(three).toEqual(["up_new_umbral_darts", "up_new_skyfall_volley"]);
    const heavier = foldBuild("archer", [], {
      [sig("quickdraw")]: 1,
      [sig("skysquall")]: 1,
      [sig("driftwind")]: 1,
      archer_driftwind_t1: 2,
      archer_driftwind_t2: 2,
    }).guaranteedOffers;
    expect(heavier).toEqual(["up_new_tide_lance", "up_new_umbral_darts"]);
    expect(heavier).toHaveLength(2);
  });

  it("R-22.17: orders by the clamped ranks: a rank above the maximum counts as the maximum, a NaN rank as 0", () => {
    // Raw, driftwind would hold 99 points and lead; clamped it holds 1 + 2, behind skysquall's 1 + 2 + 2.
    const clampedHigh = foldBuild("archer", [], {
      [sig("quickdraw")]: 1,
      [sig("skysquall")]: 1,
      archer_skysquall_t1: 2,
      archer_skysquall_t2: 2,
      [sig("driftwind")]: 1,
      archer_driftwind_t1: 99,
    }).guaranteedOffers;
    expect(clampedHigh).toEqual(["up_new_skyfall_volley", "up_new_tide_lance"]);
    const nan = foldBuild("archer", [], {
      [sig("quickdraw")]: 1,
      [sig("skysquall")]: 1,
      [sig("driftwind")]: 1,
      archer_driftwind_t1: Number.NaN,
    });
    expect(nan.guaranteedOffers).toEqual(["up_new_umbral_darts", "up_new_skyfall_volley"]);
    expect(nan).toEqual(
      foldBuild("archer", [], {
        [sig("quickdraw")]: 1,
        [sig("skysquall")]: 1,
        [sig("driftwind")]: 1,
      }),
    );
  });
});

describe("R-22.19 a run with allocated ranks", () => {
  const base = { ...P1_RUN_SETUP, creatureId: "aquafin", runSeed: 11 };
  const hashWith = (allocatedNodes?: Readonly<Record<string, number>>): bigint =>
    stateHash(
      createRunSim(
        base,
        undefined,
        undefined,
        allocatedNodes === undefined ? {} : { allocatedNodes },
      ).world,
    );

  it("R-22.8: carries the frozen entries and heartwoods, and the entries raise the pools", () => {
    const run = createRunSim(base, undefined, undefined, {
      allocatedNodes: { archer_quickdraw_t1: 2, archer_quickdraw_t2: 1 },
    });
    expect(run.world.progression.buildEntries.length).toBe(2);
    const hw = createRunSim(base, undefined, undefined, {
      allocatedNodes: { splinterfletch: 1 },
    });
    expect(hw.world.progression.heartwoods).toEqual(["splinterfletch"]);
    const tuned = createRunSim(base, undefined, undefined, {
      allocatedNodes: { archer_quickdraw_b2: 1, archer_quickdraw_sig: 1 },
    });
    expect(tuned.world.progression.tunings.map((t) => t.abilityId)).toEqual([
      "swiftshot",
      "umbral_darts",
    ]);
    expect(tuned.world.progression.guaranteedOffers).toEqual(["up_new_umbral_darts"]);
  });

  it("R-16.5: a run with an empty tree keeps its hash; nodes and heartwoods each change it", () => {
    expect(hashWith({})).toBe(hashWith());
    expect(hashWith({ archer_quickdraw_t1: 1 })).not.toBe(hashWith());
    expect(hashWith({ archer_quickdraw_t1: 1 })).not.toBe(hashWith({ archer_quickdraw_t1: 2 }));
    expect(hashWith({ hair_trigger: 1 })).not.toBe(hashWith({ splinterfletch: 1 }));
    expect(hashWith({ hair_trigger: 1 })).toBe(hashWith({ hair_trigger: 1 }));
    // R-22.16, R-22.17: a tuning and a guarantee each reach the hash.
    expect(hashWith({ archer_quickdraw_b2: 1 })).not.toBe(hashWith());
    expect(hashWith({ archer_quickdraw_sig: 1 })).not.toBe(hashWith({ archer_quickdraw_b2: 1 }));
  });
});

const projectileLive = (sim: Sim): number => projectileStoreFor(sim.world).liveCount;

describe("R-22.7 heartwood effects", () => {
  it("R-22.7: the projectile add and duration factor come from the run's heartwood ids", () => {
    expect(heartwoodProjectileAdd([])).toBe(0);
    expect(heartwoodProjectileAdd(["splinterfletch"])).toBe(2);
    expect(heartwoodProjectileAdd(["hair_trigger", "splinterfletch"])).toBe(2);
    expect(heartwoodProjectileAddMax()).toBe(2);
    expect(heartwoodStatusDurationMult([])).toBe(1);
    expect(heartwoodStatusDurationMult(["lingering_hex"])).toBe(1.5);
  });

  function peakProjectiles(heartwoods: readonly string[]): number {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xa11c,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
      answerLevelUps: true,
    });
    h.sim.world.progression.heartwoods = heartwoods;
    let peak = 0;
    for (let t = 0; t < 400; t += 1) {
      h.step(1);
      const live = projectileLive(h.sim);
      if (live > peak) peak = live;
    }
    return peak;
  }

  it("R-22.7: splinterfletch fires two more projectiles from the basic attack", () => {
    expect(peakProjectiles(["splinterfletch"])).toBeGreaterThanOrEqual(peakProjectiles([]) + 2);
  });

  it("R-22.7: lingering_hex lengthens a status the player applies, and only that", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const player = playerHandleOf(h.sim.world) ?? null;
    const foe = spawnDummy(h.sim, 3, 0);
    const flags = { alive: true, invulnerable: false, cappedToZero: false };
    const source = (sourceHandle: typeof player | null) => ({
      sourceHandle,
      sourceDamage: 10,
      nowTick: h.sim.world.tick,
      element: "Fire" as const,
    });
    const remaining = (): number =>
      statusStoreFor(h.sim.world).containerFor(foe).instances[0]?.remainingTicks ?? -1;
    const base = statusEffectDef("Burn").baseDurationTicks;
    applyStatusToEntity(h.sim, foe, "Burn", source(player), flags);
    expect(remaining()).toBe(base);
    statusStoreFor(h.sim.world).containerFor(foe).instances.length = 0;
    h.sim.world.progression.heartwoods = ["lingering_hex"];
    applyStatusToEntity(h.sim, foe, "Burn", source(player), flags);
    expect(remaining()).toBe(Math.round(base * 1.5));
    statusStoreFor(h.sim.world).containerFor(foe).instances.length = 0;
    applyStatusToEntity(h.sim, foe, "Burn", source(null), flags);
    expect(remaining()).toBe(base);
  });
});

describe("R-22.8, R-16.5 the heartwood hash fold", () => {
  it("R-16.5: each heartwood id projects to its index in the content list", () => {
    expect(heartwoodProjection([])).toEqual([]);
    expect(heartwoodProjection(["hair_trigger"])).toEqual([0]);
    expect(heartwoodProjection(["splinterfletch"])).toEqual([1]);
    expect(heartwoodProjection(["bulwark_stance", "sapfury"])).toEqual([5, 4]);
    expect(heartwoodProjection(["thistledrift", "aegis_mind", "faultbreaker"])).toEqual([6, 7, 8]);
  });

  it("R-22.8: the heartwoods are folded only when non-empty", () => {
    const run = createRunProgression();
    const entry = RUN_PROGRESSION_PLACEMENT.heartwoods;
    expect(entry.foldWhen(run)).toBe(false);
    run.heartwoods = ["hair_trigger"];
    expect(entry.foldWhen(run)).toBe(true);
  });
});

describe("R-5.10, R-22.7 the fan scratch has room for a heartwood's projectiles", () => {
  it("R-22.7: the spread array is sized for the widest ability plus the largest heartwood add and the largest tuning add", () => {
    const widest = ABILITY_DEFS.reduce(
      (max, def) =>
        Math.max(
          max,
          def.projectileCount +
            def.upgradeTrack.reduce((n, entry) => n + (entry.projectileCountAdd ?? 0), 0),
        ),
      1,
    );
    expect(createFireScratch(ABILITY_DEFS).emission.spreadAngles.length).toBe(
      widest + heartwoodProjectileAddMax() + TUNING_PROJECTILE_ADD_MAX,
    );
  });
});
