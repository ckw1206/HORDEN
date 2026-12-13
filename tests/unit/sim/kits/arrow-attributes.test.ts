/**
 * The Archer's arrow attributes. Rules: R-21.14 (an Archer-only slot holding one attribute,
 * offered on level-up cards, replaced by picking another; the basic attack carries its statuses
 * and bounces), R-21.15 (the status chance scale), R-21.1 amendment (the elemental arrows left
 * the skill pool), R-22.23 (attribute tunings), R-21.16 (the bounce hop damage factor), R-21.17
 * (the poison attribute's tick factor).
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById, swiftshot } from "@/content/abilities";
import {
  ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT,
  ARROW_ATTRIBUTE_DEFS,
  ARROW_ATTRIBUTE_POISON_TICK_MULT,
  arrowAttributeById,
  arrowAttributeChance,
} from "@/content/arrow-attributes";
import { classPools } from "@/content/classes";
import type { BuildTuning } from "@/content/skill-trees";
import { ARROW_ATTRIBUTE_UPGRADES, UPGRADE_DEFS, type UpgradeDef } from "@/content/upgrades";
import { isDamageDealt, isStatusApplied, type GameEvent } from "@/core/events";
import { BOUNCE_DAMAGE_FALLOFF } from "@/content/classes";
import {
  activeArrowAttribute,
  arrowAttributeActingOn,
  arrowAttributeBounces,
  arrowAttributeStatuses,
  createAbilityInstance,
} from "@/sim/abilities";
import {
  applyUpgrade,
  createUpgradeApplicationState,
  eligiblePool,
  isEligible,
  type AppliedUpgradeCount,
} from "@/sim/upgrades";
import { projectileStoreFor } from "@/sim/systems/projectile-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { createUiProjection, publishRenderSnapshot, publishUiProjection } from "@/sim/snapshot";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim } from "../../../harness/make-sim";
import { inputFor } from "../../build/offer-fixtures";
import { immortal, spawnDummy, tape } from "../../abilities/ability-harness";

const ARCHER = { classId: "archer", basicAttackId: "swiftshot" } as const;
const card = (attributeId: string): UpgradeDef =>
  ARROW_ATTRIBUTE_UPGRADES.find((u) =>
    u.effects.some((e) => "attributeId" in e && e.attributeId === attributeId),
  )!;
const counts = (...ids: string[]): AppliedUpgradeCount[] => ids.map((id) => ({ id, count: 1 }));

describe("R-21.1 amendment: the elemental arrows left the skill pool", () => {
  const GONE = ["ember_arrow", "rime_arrow", "storm_arrow", "venom_arrow"];

  it("R-21.1: no ability record and no upgrade grants an elemental arrow", () => {
    for (const id of GONE) {
      expect(
        ABILITY_DEFS.some((a) => a.id === id),
        id,
      ).toBe(false);
      expect(
        UPGRADE_DEFS.some((u) => u.effects.some((e) => "abilityId" in e && e.abilityId === id)),
        id,
      ).toBe(false);
    }
  });

  it("R-21.1: the Archer's skill pool is tide_lance, umbral_darts and skyfall_volley", () => {
    const pool = classPools(UPGRADE_DEFS, abilityDefsById(ABILITY_DEFS)).get("archer")!;
    expect(pool.map((a) => a.id).sort()).toEqual(["skyfall_volley", "tide_lance", "umbral_darts"]);
  });
});

describe("R-21.14 attribute cards are offered to the Archer only", () => {
  it("R-21.14: one Special card per attribute, single-level, once per run, Archer-gated", () => {
    expect(ARROW_ATTRIBUTE_UPGRADES.map((u) => u.id)).toEqual([
      "up_arrow_fire",
      "up_arrow_ice",
      "up_arrow_lightning",
      "up_arrow_poison",
    ]);
    for (const u of ARROW_ATTRIBUTE_UPGRADES) {
      expect(u.category).toBe("Special");
      expect(u.rarity).toBe("Rare");
      expect(u.maxLevel).toBe(1);
      expect(u.uniquePerRun).toBe(true);
      expect(u.classIds).toEqual(["archer"]);
      expect(UPGRADE_DEFS).toContain(u);
    }
  });

  it("R-21.14: eligible for the Archer, never for the Mage or the Warrior", () => {
    for (const u of ARROW_ATTRIBUTE_UPGRADES) {
      expect(isEligible(u, inputFor({ classId: "archer" })), u.id).toBe(true);
      expect(isEligible(u, inputFor({ classId: "mage" })), u.id).toBe(false);
      expect(isEligible(u, inputFor({ classId: "warrior" })), u.id).toBe(false);
    }
    const ids = (classId: string) =>
      eligiblePool(inputFor({ classId }), []).map((u) => u.id as string);
    expect(ids("archer")).toEqual(
      expect.arrayContaining(ARROW_ATTRIBUTE_UPGRADES.map((u) => u.id)),
    );
    for (const classId of ["mage", "warrior"])
      expect(ids(classId).filter((id) => id.startsWith("up_arrow_"))).toEqual([]);
  });
});

describe("R-21.14 one attribute at a time, replaced by another pick", () => {
  function pick(state: ReturnType<typeof createUpgradeApplicationState>, id: string, sel: number) {
    applyUpgrade(state, card(id), { upgradeDefId: card(id).id, selectionId: sel });
  }
  const state = () =>
    createUpgradeApplicationState({
      slots: {
        active: [createAbilityInstance(swiftshot, 0, 1), null, null, null],
        passive: [],
        ultimate: null,
      },
      emit: () => {},
      abilityDef: (id) => ABILITY_DEFS.find((a) => a.id === id),
    });

  it("R-21.14: no attribute is active before a pick", () => {
    expect(activeArrowAttribute(state().appliedCounts)).toBeNull();
  });

  it("R-21.14: picking fire makes fire active; picking poison then replaces it", () => {
    const s = state();
    pick(s, "fire", 1);
    expect(activeArrowAttribute(s.appliedCounts)?.id).toBe("fire");
    pick(s, "poison", 2);
    expect(activeArrowAttribute(s.appliedCounts)?.id).toBe("poison");
    // One attribute at a time: the replaced one no longer acts on the basic attack.
    expect(arrowAttributeActingOn(s.appliedCounts, ARCHER, "swiftshot")?.id).toBe("poison");
    // The skill slots are untouched: an attribute holds no skill slot.
    expect(s.slots.active.map((i) => i?.defId ?? null)).toEqual(["swiftshot", null, null, null]);
  });

  it("R-21.14: a replaced attribute's card is not offered again in the run", () => {
    const applied = counts("up_arrow_fire", "up_arrow_poison");
    expect(isEligible(card("fire"), inputFor({ classId: "archer", appliedCounts: applied }))).toBe(
      false,
    );
    expect(isEligible(card("ice"), inputFor({ classId: "archer", appliedCounts: applied }))).toBe(
      true,
    );
  });

  it("R-21.14: acts on the class basic attack only, and only for the attribute's class", () => {
    const applied = counts("up_arrow_fire");
    expect(arrowAttributeActingOn(applied, ARCHER, "swiftshot")?.id).toBe("fire");
    expect(arrowAttributeActingOn(applied, ARCHER, "tide_lance")).toBeNull();
    expect(arrowAttributeActingOn(applied, ARCHER, null)).toBeNull();
    expect(
      arrowAttributeActingOn(
        applied,
        { classId: "mage", basicAttackId: "ember_mote" },
        "ember_mote",
      ),
    ).toBeNull();
    expect(arrowAttributeActingOn(applied, null, "swiftshot")).toBeNull();
  });
});

describe("R-21.15 the status chance scale", () => {
  it("R-21.15: each chance is the skill's level-1 chance x swiftshot's interval / the skill's interval", () => {
    expect(swiftshot.attackIntervalS).toBe(0.8);
    const chances = (id: string) =>
      arrowAttributeStatuses(arrowAttributeById(id)!).map((a) => [a.kind, a.chance] as const);
    const pinned: Record<string, readonly (readonly [string, number])[]> = {
      fire: [["Burn", (0.45 * 0.8) / 1.4]],
      ice: [
        ["Freeze", (0.2 * 0.8) / 1.4],
        ["Slow", (0.5 * 0.8) / 1.4],
      ],
      lightning: [["Shock", 0.175]],
      poison: [["Poison", 0.32]],
    };
    for (const def of ARROW_ATTRIBUTE_DEFS) {
      const got = chances(def.id);
      expect(
        got.map(([k]) => k),
        def.id,
      ).toEqual(pinned[def.id]!.map(([k]) => k));
      got.forEach(([, c], i) =>
        expect(c, `${def.id}[${i}]`).toBeCloseTo(pinned[def.id]![i]![1], 12),
      );
      def.statusApplications.forEach((_, i) =>
        expect(arrowAttributeChance(def, i, 0.8)).toBeCloseTo(got[i]![1], 12),
      );
    }
    expect(chances("fire")[0]![1]).toBeCloseTo(0.257142857, 8);
    expect(chances("ice")[0]![1]).toBeCloseTo(0.114285714, 8);
    expect(chances("ice")[1]![1]).toBeCloseTo(0.285714286, 8);
  });

  it("R-21.14: lightning keeps bounceCount 3 on the basic arrow; the others add none", () => {
    const bounces = (id: string, tunings: readonly BuildTuning[] = []) =>
      arrowAttributeBounces(tunings, arrowAttributeById(id)!);
    expect(bounces("lightning")).toBe(3);
    for (const id of ["fire", "ice", "poison"]) expect(bounces(id)).toBe(0);
  });
});

describe("R-21.14 each attribute acts on the basic arrow in a live run", () => {
  /** An Archer run with two dummies, one in front and one beside it within bounce range. */
  function run(applied: readonly string[], tunings: readonly BuildTuning[] = []) {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xa77,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
    });
    immortal(h.sim);
    h.sim.world.progression.tunings = tunings;
    for (const id of applied) h.sim.world.progression.appliedCounts.push({ id, count: 1 });
    const front = spawnDummy(h.sim, 0, 5);
    const side = spawnDummy(h.sim, 3, 9);
    h.drainEvents();
    let maxBounce = 0;
    const events: GameEvent[] = [];
    // Sampled every tick: a Poison on the front dummy may have run out by the end of the run.
    const poisonSourcesOnFront: number[] = [];
    for (let t = 0; t < 900; t += 1) {
      h.step(1, tape());
      events.push(...h.drainEvents());
      for (const st of statusStoreFor(h.sim.world).containerFor(front).instances)
        if (st.kind === "Poison") poisonSourcesOnFront.push(st.sourceDamage);
      projectileStoreFor(h.sim.world).forEachLive((p) => {
        if (p.abilityId === "swiftshot" && p.bounceRemaining > maxBounce)
          maxBounce = p.bounceRemaining;
      });
    }
    const statuses = (kind: string) =>
      events.filter((e) => isStatusApplied(e) && e.statusKind === kind).length;
    const hitsOn = (target: number) =>
      events.filter(
        (e) =>
          e.kind === "DamageDealt" &&
          (e as { abilityId: string | null }).abilityId === "swiftshot" &&
          (e as { targetHandle: number }).targetHandle === target,
      ).length;
    /** Physical `swiftshot` damage amounts landed on `target`, in event order. */
    const arrowDamageOn = (target: number) =>
      events
        .filter(isDamageDealt)
        .filter(
          (e) =>
            e.abilityId === "swiftshot" && e.element === "Physical" && e.targetHandle === target,
        )
        .map((e) => e.amount);
    return { statuses, hitsOn, front, side, maxBounce, arrowDamageOn, poisonSourcesOnFront };
  }

  it("R-21.14: with no attribute the basic arrow applies no status and does not bounce", () => {
    const r = run([]);
    // The Archer's Tide Attunement (D-668) slows one hit in ten, so Slow is left out.
    for (const kind of ["Burn", "Freeze", "Shock", "Poison"])
      expect(r.statuses(kind), kind).toBe(0);
    expect(r.hitsOn(r.front)).toBeGreaterThan(0);
    expect(r.hitsOn(r.side)).toBe(0);
    expect(r.maxBounce).toBe(0);
  });

  it("R-21.14: fire burns", () => {
    const r = run(["up_arrow_fire"]);
    expect(r.statuses("Burn")).toBeGreaterThan(0);
    expect(r.statuses("Poison") + r.statuses("Shock")).toBe(0);
  });

  it("R-21.14: ice freezes and slows", () => {
    const r = run(["up_arrow_ice"]);
    expect(r.statuses("Freeze")).toBeGreaterThan(0);
    expect(r.statuses("Slow")).toBeGreaterThan(0);
    expect(r.statuses("Burn")).toBe(0);
  });

  it("R-21.14: lightning shocks and bounces to the next foe", () => {
    const r = run(["up_arrow_lightning"]);
    expect(r.statuses("Shock")).toBeGreaterThan(0);
    expect(r.hitsOn(r.side)).toBeGreaterThan(0);
    expect(r.maxBounce).toBe(3);
  });

  it("R-21.16: a lightning bounce hop deals the factor x R-21.6's falloff x the arrow's hit", () => {
    const r = run(["up_arrow_lightning"]);
    // The first arrow hits the front dummy directly and its first hop lands on the side dummy,
    // which only hops reach; neither target is shocked yet.
    const direct = r.arrowDamageOn(r.front)[0]!;
    const firstHop = r.arrowDamageOn(r.side)[0]!;
    expect(firstHop).toBeCloseTo(
      direct * BOUNCE_DAMAGE_FALLOFF * ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT,
      9,
    );
    expect(firstHop).toBeLessThan(direct);
  });

  it("R-21.17: the poison attribute's Poison captures the factor x the hit as R-8.5's S", () => {
    const r = run(["up_arrow_poison"]);
    const hit = Math.min(...r.arrowDamageOn(r.front));
    expect(r.poisonSourcesOnFront.length).toBeGreaterThan(0);
    for (const s of r.poisonSourcesOnFront) {
      expect(s).toBeCloseTo(hit * ARROW_ATTRIBUTE_POISON_TICK_MULT, 9);
    }
  });

  it("R-21.14: poison poisons", () => {
    const r = run(["up_arrow_poison"]);
    expect(r.statuses("Poison")).toBeGreaterThan(0);
    expect(r.statuses("Burn")).toBe(0);
  });

  it("R-21.14: after a replacement only the new attribute acts", () => {
    const r = run(["up_arrow_fire", "up_arrow_poison"]);
    expect(r.statuses("Poison")).toBeGreaterThan(0);
    expect(r.statuses("Burn")).toBe(0);
  });

  it("R-22.23: Chain Fletching adds a bounce while lightning is active, none while fire is", () => {
    const chain: BuildTuning[] = [
      { abilityId: "", attributeId: "lightning", field: "bounceCountAdd", value: 2 },
    ];
    expect(run(["up_arrow_lightning"], chain).maxBounce).toBe(5);
    expect(run(["up_arrow_fire"], chain).maxBounce).toBe(0);
  });

  it("R-22.23: Tempest Quiver raises the active attribute's first status chance", () => {
    const quiver: BuildTuning[] = [
      { abilityId: "", attributeId: "active", field: "statusChanceAdd", value: 0.7 },
    ];
    expect(run(["up_arrow_fire"], quiver).statuses("Burn")).toBeGreaterThan(
      run(["up_arrow_fire"]).statuses("Burn"),
    );
  });
});

describe("R-21.14 the active attribute reaches the HUD projection and the render snapshot", () => {
  it("R-21.14: both carry the active attribute id, the replacement's after a second pick, none before", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 3,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
    });
    const ui = createUiProjection();
    const read = () => {
      publishUiProjection(h.sim, ui);
      return [ui.arrowAttribute, publishRenderSnapshot(h.sim, 0).arrowAttribute];
    };
    expect(read()).toEqual([undefined, undefined]);
    // The field is assigned, not deleted, so both objects keep the key and their shape.
    expect(Object.keys(ui)).toContain("arrowAttribute");
    expect(Object.keys(publishRenderSnapshot(h.sim, 0))).toContain("arrowAttribute");
    h.sim.world.progression.appliedCounts.push({ id: "up_arrow_fire", count: 1 });
    expect(read()).toEqual(["fire", "fire"]);
    h.sim.world.progression.appliedCounts.push({ id: "up_arrow_poison", count: 1 });
    expect(read()).toEqual(["poison", "poison"]);
  });
});
