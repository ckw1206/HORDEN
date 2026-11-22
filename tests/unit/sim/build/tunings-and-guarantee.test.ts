/**
 * The run effects of the redesigned tree. Rules: R-22.16 (a tuning changes the ability's
 * numbers, its cooldown and its status chance), R-22.17 (the first XP level-up screen places
 * the guaranteed signature upgrades first, consuming no draw), R-22.19 (both fields are hashed
 * run constants, folded only when non-empty).
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { createRngStreams, STREAM_CHOICE } from "@/core/rng";
import { generateOffers } from "@/sim/upgrades";
import { createAbilityStats, fillAbilityStats } from "@/sim/abilities/stats";
import { applyTunings, tuningCooldownMult, tuningSum } from "@/sim/abilities/tunings";
import { abilityStatusChanceBonus } from "@/sim/systems/ability-damage";
import { RUN_PROGRESSION_PLACEMENT } from "@/sim/hash/hashed-fields";
import { guaranteedProjection, tuningProjection } from "@/sim/hash/loot-fold";
import { createRunProgression } from "@/sim/progression";
import { stateHash } from "@/sim/hash";
import { projectileStoreFor } from "@/sim/systems/projectile-system";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim } from "../../../harness/make-sim";
import { inputFor, makeDef } from "../../build/offer-fixtures";
import type { BuildTuning } from "@/content/skill-trees";
import { flameNova, quickeningGale } from "@/content/abilities";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { BASIC_ATTACK_INTERVAL_FLOOR_TICKS } from "@/sim/progression";
import { abilitySlotsFor } from "@/sim/abilities/slots";
import type { AbilityInstance } from "@/sim/abilities";
import { equip, spawnDummy } from "../../abilities/ability-harness";
import { answerOpenLevelUp } from "../../../harness/level-up-responder";

const BY_ID = abilityDefsById(ABILITY_DEFS);
const tune = (abilityId: string, field: BuildTuning["field"], value: number): BuildTuning => ({
  abilityId,
  field,
  value,
});

describe("R-22.16 a tuning changes the ability's numbers", () => {
  it("R-22.16: adds each *Add field to the level-scaled numbers of the named ability only", () => {
    const def = BY_ID.get("swiftshot")!;
    const plain = fillAbilityStats(def, 1, createAbilityStats());
    const tuned = applyTunings(
      [
        tune("swiftshot", "projectileCountAdd", 1),
        tune("swiftshot", "piercingAdd", 1),
        tune("swiftshot", "critChanceAdd", 0.05),
        tune("cleave", "angleDegAdd", 20),
      ],
      "swiftshot",
      fillAbilityStats(def, 1, createAbilityStats()),
    );
    expect(tuned.projectileCount).toBe(plain.projectileCount + 1);
    expect(tuned.piercing).toBe(plain.piercing + 1);
    expect(tuned.critChanceBonus).toBeCloseTo(plain.critChanceBonus + 0.05, 9);
    expect(tuned.angleDeg).toBe(plain.angleDeg);
    expect(tuned.range).toBe(plain.range);
  });

  it("R-22.16: sums statusChanceAdd and multiplies cooldownMult, per ability", () => {
    const list = [
      tune("glacial_bloom", "statusChanceAdd", 0.2),
      tune("quickening_gale", "cooldownMult", 0.81),
    ];
    expect(tuningSum(list, "glacial_bloom", "statusChanceAdd")).toBeCloseTo(0.2, 9);
    expect(tuningSum(list, "frost_shard", "statusChanceAdd")).toBe(0);
    expect(tuningCooldownMult(list, "quickening_gale")).toBeCloseTo(0.81, 9);
    expect(tuningCooldownMult(list, "swiftshot")).toBe(1);
    expect(tuningCooldownMult([], "swiftshot")).toBe(1);
  });

  function peakProjectiles(tunings: readonly BuildTuning[]): number {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xa11c,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
      answerLevelUps: true,
    });
    h.sim.world.progression.tunings = tunings;
    let peak = 0;
    for (let t = 0; t < 400; t += 1) {
      h.step(1);
      const live = projectileStoreFor(h.sim.world).liveCount;
      if (live > peak) peak = live;
    }
    return peak;
  }

  it("R-22.16: a projectileCountAdd tuning of the basic attack fires one more projectile in a real run", () => {
    expect(peakProjectiles([tune("swiftshot", "projectileCountAdd", 1)])).toBeGreaterThan(
      peakProjectiles([]),
    );
  });

  it("R-22.16: a tuning of an ability the run does not own changes nothing", () => {
    expect(peakProjectiles([tune("cleave", "projectileCountAdd", 5)])).toBe(peakProjectiles([]));
  });

  it("R-22.16: a statusChanceAdd tuning raises the ability's first status chance", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 5,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
    });
    const before = abilityStatusChanceBonus(h.sim, "glacial_bloom", 0);
    const beforeSecond = abilityStatusChanceBonus(h.sim, "glacial_bloom", 1);
    h.sim.world.progression.tunings = [tune("glacial_bloom", "statusChanceAdd", 0.2)];
    expect(abilityStatusChanceBonus(h.sim, "glacial_bloom", 0)).toBeCloseTo(before + 0.2, 9);
    expect(abilityStatusChanceBonus(h.sim, "glacial_bloom", 1)).toBe(beforeSecond);
  });
});

describe("R-22.16 cooldownMult reaches the real cooldown", () => {
  /** A tape that holds the ultimate button down with a fresh edge every tick. */
  const ultimateTape = {
    at: (seq: number): InputFrame => ({
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: INPUT_BUTTON.ULTIMATE,
      pressed: INPUT_BUTTON.ULTIMATE,
      seq,
    }),
  };

  /**
   * Run an Archer (basic attack `swiftshot`) with a dummy in reach until `pick` fires once,
   * and return the cooldown it was left with. `setup` installs a loadout or modifiers.
   */
  function firstCooldown(
    tunings: readonly BuildTuning[],
    pick: (h: ReturnType<typeof makeSim>) => AbilityInstance,
    setup: (h: ReturnType<typeof makeSim>) => void = () => {},
  ): number {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc001,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
    });
    spawnDummy(h.sim, 3, 0);
    setup(h);
    h.sim.world.progression.tunings = tunings;
    const instance = pick(h);
    for (let t = 0; t < 600; t += 1) {
      h.step(1, ultimateTape);
      if (instance.cooldownRemainingTicks > 0) return instance.cooldownRemainingTicks;
    }
    throw new Error(`${instance.defId} never fired`);
  }

  const basic = (h: ReturnType<typeof makeSim>): AbilityInstance =>
    abilitySlotsFor(h.sim.world)!.active[0]!;

  it("R-22.16: a cooldownMult of 0.5 halves the basic attack's cooldown", () => {
    const plain = firstCooldown([], basic);
    const tuned = firstCooldown([tune("swiftshot", "cooldownMult", 0.5)], basic);
    expect(plain).toBeGreaterThan(4);
    expect(Math.abs(tuned - plain / 2)).toBeLessThanOrEqual(1);
  });

  it("R-22.16: a basic attack already at its R-20.4 floor is still shortened by the tuning", () => {
    const fast = (h: ReturnType<typeof makeSim>): void => {
      h.sim.world.progression.modifiers.push({
        id: 1_000_000,
        sourceKind: "creature",
        sourceId: "test.fast",
        stat: "basicAttackSpeedPct",
        op: "pctAdd",
        value: 50,
      } as never);
    };
    const plain = firstCooldown([], basic, fast);
    const tuned = firstCooldown([tune("swiftshot", "cooldownMult", 0.5)], basic, fast);
    expect(plain).toBe(BASIC_ATTACK_INTERVAL_FLOOR_TICKS);
    expect(tuned).toBeLessThan(plain);
    expect(Math.abs(tuned - plain / 2)).toBeLessThanOrEqual(1);
  });

  it("R-22.16: a cooldownMult of 0.5 halves a cooldown skill's cooldown", () => {
    const skill = (h: ReturnType<typeof makeSim>): AbilityInstance =>
      equip(h.sim, [flameNova]).active[0]!;
    const plain = firstCooldown([], skill);
    const tuned = firstCooldown([tune("flame_nova", "cooldownMult", 0.5)], skill);
    expect(plain).toBeGreaterThan(60);
    expect(Math.abs(tuned - plain / 2)).toBeLessThanOrEqual(1);
  });

  it("R-22.16: a cooldownMult of 0.5 halves the ultimate's cooldown", () => {
    const ult = (h: ReturnType<typeof makeSim>): AbilityInstance =>
      abilitySlotsFor(h.sim.world)!.ultimate!;
    expect(
      ult(
        makeSim({
          content: createFixtureSpec().build(),
          runSeed: 1,
          mode: "classic",
          creatureId: "aquafin",
          difficulty: "Normal",
        }),
      ).defId,
    ).toBe(quickeningGale.id);
    const plain = firstCooldown([], ult);
    const tuned = firstCooldown([tune(quickeningGale.id, "cooldownMult", 0.5)], ult);
    expect(plain).toBeGreaterThan(60);
    expect(Math.abs(tuned - plain / 2)).toBeLessThanOrEqual(1);
  });
});

describe("R-22.17 the guaranteed offers", () => {
  const pool = [
    makeDef({ id: "up_a", rarity: "Common" }),
    makeDef({ id: "up_b", rarity: "Common" }),
    makeDef({ id: "up_c", rarity: "Rare" }),
    makeDef({ id: "up_d", rarity: "Common" }),
    makeDef({ id: "up_e", rarity: "Epic" }),
  ];
  const offer = (guaranteed: readonly string[], seed = 9) => {
    const streams = createRngStreams(seed);
    const result = generateOffers(
      inputFor(),
      streams.STREAM_CHOICE,
      { ownedTags: new Set() },
      pool,
      [],
      guaranteed,
    );
    return { result, state: streams.peekState(STREAM_CHOICE) };
  };

  it("R-22.17: places the guaranteed upgrades at the first drawn indices, whatever their rarity", () => {
    const { result } = offer(["up_e", "up_c"]);
    expect(result.drawn.slice(0, 2)).toEqual(["up_e", "up_c"]);
    expect(result.drawn).toHaveLength(3);
    expect(new Set(result.drawn).size).toBe(3);
  });

  it("R-22.17: consumes no random draw for a guaranteed slot", () => {
    const none = offer([]);
    const two = offer(["up_e", "up_c"]);
    const one = offer(["up_e"]);
    // The stream advances only for the slots that were drawn: fewer draws, a different state.
    expect(two.state).not.toBe(none.state);
    expect(one.state).not.toBe(two.state);
    const again = offer(["up_e", "up_c"]);
    expect(again.result.drawn).toEqual(two.result.drawn);
    expect(again.state).toBe(two.state);
  });

  it("R-22.17: an ineligible guaranteed upgrade frees its slot to the normal draw", () => {
    const { result } = offer(["not_in_the_pool", "up_b"]);
    expect(result.drawn[0]).toBe("up_b");
    expect(result.drawn).toHaveLength(3);
  });

  it("R-22.17: without a guarantee the screen is the screen it was before the rule", () => {
    const withEmpty = offer([]);
    const streams = createRngStreams(9);
    const plain = generateOffers(inputFor(), streams.STREAM_CHOICE, { ownedTags: new Set() }, pool);
    expect(withEmpty.result.drawn).toEqual(plain.drawn);
  });

  it("R-22.17: the run's first XP level-up screen places the guaranteed signature, and only that screen", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xbeef,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
    });
    const run = h.sim.world.progression;
    run.guaranteedOffers = ["up_new_skyfall_volley"];
    run.pendingLevelCount = 1;
    expect(run.guaranteeSpent).toBe(false);
    for (let i = 0; i < 40 && run.openOffer.length === 0; i += 1) h.step(1);
    expect(run.openOffer.map((c) => c.upgradeDefId)).toContain("up_new_skyfall_volley");
    expect(run.openOffer[0]?.upgradeDefId).toBe("up_new_skyfall_volley");
    expect(run.guaranteeSpent).toBe(true);
  });
});

describe("R-22.17 a round-end choice before the first XP level-up", () => {
  it("R-22.17: does not spend the guarantee, and the following XP level-up still carries it", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xbeef,
      mode: "classic",
      creatureId: "aquafin",
      difficulty: "Normal",
    });
    const run = h.sim.world.progression;
    run.guaranteedOffers = ["up_new_skyfall_volley"];
    run.pendingLevelCount = 0;
    h.sim.world.round.pendingRoundChoice = true;
    for (let i = 0; i < 40 && run.openOffer.length === 0; i += 1) h.step(1);
    expect(run.openOfferSource).toBe("round");
    expect(run.openOffer.length).toBeGreaterThan(0);
    expect(run.openOffer.map((c) => c.upgradeDefId)).not.toContain("up_new_skyfall_volley");
    expect(run.guaranteeSpent).toBe(false);
    expect(answerOpenLevelUp(h.sim)).toBe(true);
    for (let i = 0; i < 40 && run.levelUpState !== "LU_IDLE"; i += 1) h.step(1);
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(run.guaranteeSpent).toBe(false);
    run.pendingLevelCount = 1;
    for (let i = 0; i < 80 && run.openOffer.length === 0; i += 1) h.step(1);
    expect(run.openOfferSource).toBe("level");
    expect(run.openOffer[0]?.upgradeDefId).toBe("up_new_skyfall_volley");
    expect(run.guaranteeSpent).toBe(true);
  });
});

describe("R-22.19 the hash fold", () => {
  it("R-22.19: tunings and guaranteed offers are folded only when non-empty, the spent flag only with a guarantee", () => {
    const run = createRunProgression();
    expect(RUN_PROGRESSION_PLACEMENT.tunings.foldWhen(run)).toBe(false);
    expect(RUN_PROGRESSION_PLACEMENT.guaranteedOffers.foldWhen(run)).toBe(false);
    expect(RUN_PROGRESSION_PLACEMENT.guaranteeSpent.foldWhen(run)).toBe(false);
    run.tunings = [tune("swiftshot", "projectileCountAdd", 1)];
    run.guaranteedOffers = ["up_new_umbral_darts"];
    expect(RUN_PROGRESSION_PLACEMENT.tunings.foldWhen(run)).toBe(true);
    expect(RUN_PROGRESSION_PLACEMENT.guaranteedOffers.foldWhen(run)).toBe(true);
    expect(RUN_PROGRESSION_PLACEMENT.guaranteeSpent.foldWhen(run)).toBe(true);
  });

  it("R-22.19: projects a tuning as ability row, field index and value, and a guarantee as its upgrade index", () => {
    expect(tuningProjection([])).toEqual([]);
    const [row, field, value] = tuningProjection([tune("swiftshot", "projectileCountAdd", 1)]);
    expect(row).toBeGreaterThanOrEqual(0);
    expect(field).toBe(2);
    expect(value).toBe(1);
    expect(guaranteedProjection(["up_new_umbral_darts"])[0]).toBeGreaterThanOrEqual(0);
    expect(guaranteedProjection(["ghost"])).toEqual([-1]);
  });

  it("R-22.19: a tuning, a guarantee and the spent flag each change the state hash", () => {
    const make = (): ReturnType<typeof makeSim> =>
      makeSim({
        content: createFixtureSpec().build(),
        runSeed: 77,
        mode: "classic",
        creatureId: "aquafin",
        difficulty: "Normal",
      });
    const base = stateHash(make().sim.world);
    const a = make();
    a.sim.world.progression.tunings = [tune("swiftshot", "projectileCountAdd", 1)];
    const b = make();
    b.sim.world.progression.guaranteedOffers = ["up_new_umbral_darts"];
    const c = make();
    c.sim.world.progression.guaranteedOffers = ["up_new_umbral_darts"];
    c.sim.world.progression.guaranteeSpent = true;
    const hashes = [base, stateHash(a.sim.world), stateHash(b.sim.world), stateHash(c.sim.world)];
    expect(new Set(hashes).size).toBe(4);
  });
});
