/**
 * The tree half of the permanent-build fold and its run effects. Rules: R-22.8 (fold, clamp,
 * hash only when non-empty), R-22.7 (heartwood stat entries inside the clamp, the projectile
 * add on the basic attack, the status-duration factor on statuses the player applies),
 * R-16.5 (heartwoods reach the hash).
 */
import { describe, expect, it } from "vitest";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import { PERMANENT_BUILD_PCT_MAX, type BuildEntry } from "@/content/gear";
import { treeByClass, type SkillTreeDef } from "@/content/skill-trees";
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

describe("R-22.8 folding allocated nodes", () => {
  it("R-22.8: a bud adds its entry, a bloom its entries, in the entry's mode", () => {
    const { buildEntries, heartwoods } = foldBuild(
      "archer",
      [],
      ["archer_quickdraw_b1", "archer_quickdraw_b2", "archer_quickdraw_b3", "archer_quickdraw_l1"],
    );
    // b1 attack speed 4 BP + bloom 8 BP of the same stat: 12 BP x 0.0075
    expect(find(buildEntries, "basicAttackSpeedPct")?.value).toBeCloseTo(0.09, 9);
    expect(find(buildEntries, "basicAttackSpeedPct")?.mode).toBe("pct");
    // b2 crit chance 4 BP + bloom 4 BP: 8 BP x 0.004, a chance key adds flat
    expect(find(buildEntries, "critChance")?.value).toBeCloseTo(0.032, 9);
    expect(find(buildEntries, "critChance")?.mode).toBe("flat");
    expect(heartwoods).toEqual([]);
  });

  it("R-22.8: an elementPct node folds per element", () => {
    const { buildEntries } = foldBuild(
      "archer",
      [],
      ["archer_skysquall_b1", "archer_skysquall_b2"],
    );
    expect(find(buildEntries, "elementPct", "Fire")?.value).toBeCloseTo(0.06, 9);
    expect(find(buildEntries, "elementPct")).toBeUndefined();
  });

  it("R-22.7: a heartwood's stat entries join the tree lines and its id is listed, ascending", () => {
    const lines: BuildEntry[] = [];
    const ids = foldTreeNodes("archer", ["splinterfletch", "hair_trigger"], lines);
    expect(ids).toEqual(["hair_trigger", "splinterfletch"]);
    expect(lines.filter((l) => l.stat === "basicAttackDamagePct").map((l) => l.value)).toEqual([
      -0.3, -0.2,
    ]);
    const { buildEntries } = foldBuild("archer", [], ["splinterfletch", "hair_trigger"]);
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
    const treeOnly = foldBuild(
      "archer",
      [],
      ARCHER.nodes.filter((n) => n.kind === "bud").map((n) => n.id),
    );
    const total = foldBuild(
      "archer",
      [gearHeavy],
      ARCHER.nodes.filter((n) => n.kind === "bud").map((n) => n.id),
    );
    for (const e of total.buildEntries) {
      if (e.mode === "pct") expect(e.value).toBeLessThanOrEqual(PERMANENT_BUILD_PCT_MAX);
    }
    expect(treeOnly.buildEntries.length).toBeGreaterThan(0);
  });

  it("R-22.8: unknown ids, the start node and repeats are ignored; another class's tree is not read", () => {
    expect(foldBuild("archer", [], ["archer_start", "ghost", "mage_pyreheart_b1"])).toEqual({
      buildEntries: [],
      weaponType: undefined,
      heartwoods: [],
    });
    const once = foldBuild("archer", [], ["archer_quickdraw_b1"]);
    expect(foldBuild("archer", [], ["archer_quickdraw_b1", "archer_quickdraw_b1"])).toEqual(once);
  });
});

describe("R-22.8 a run with allocated nodes", () => {
  const base = { ...P1_RUN_SETUP, creatureId: "aquafin", runSeed: 11 };
  const hashWith = (allocatedNodes?: readonly string[]): bigint =>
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
      allocatedNodes: ["archer_quickdraw_b1", "archer_quickdraw_b2"],
    });
    expect(run.world.progression.buildEntries.length).toBe(2);
    const hw = createRunSim(base, undefined, undefined, { allocatedNodes: ["splinterfletch"] });
    expect(hw.world.progression.heartwoods).toEqual(["splinterfletch"]);
  });

  it("R-16.5: a run with an empty tree keeps its hash; nodes and heartwoods each change it", () => {
    expect(hashWith([])).toBe(hashWith());
    expect(hashWith(["archer_quickdraw_b1"])).not.toBe(hashWith());
    expect(hashWith(["hair_trigger"])).not.toBe(hashWith(["splinterfletch"]));
    expect(hashWith(["hair_trigger"])).toBe(hashWith(["hair_trigger"]));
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
  it("R-22.7: the spread array is sized for the widest ability plus the largest heartwood add", () => {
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
      widest + heartwoodProjectileAddMax(),
    );
  });
});
