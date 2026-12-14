/**
 * The Challenge catalogue: its load-time validation, its fold, and its rule values.
 *
 * Rules held: R-1.17 (the Challenge layer, data plus registry, neutral when absent), R-1.18
 * (the modifier multipliers), R-1.19 (Shy Gems: catchable, and a band outside the pickup radius).
 */

import { describe, expect, it } from "vitest";
import {
  CHALLENGE_DEFS,
  CHALLENGE_MODIFIER_SOURCES,
  CHALLENGE_SOURCES,
  BRUTAL_ENEMY_DAMAGE_MULT,
  PROVING_GROUNDS_REWARD_MULT,
  SWARM_SPAWN_MULT,
  GLASS_JAW_MAX_HEALTH_MULT,
  NO_CHALLENGE,
  NO_HEALING_MULT,
  PUFFED_UP_RENDER_SCALE,
  SHY_GEMS_FLEE_RADIUS_MULT,
  SHY_GEMS_FLEE_SPEED_MPS,
  resolveChallenge,
  validateChallengeCatalog,
  type ChallengeModifierDef,
} from "@/content/challenges";
import { PLAYER_MAX_SPEED_MPS } from "@/content/player";

const modifier = (effects: ChallengeModifierDef["effects"], id = "m"): ChallengeModifierDef => ({
  id,
  displayName: "M",
  description: "d",
  nameZhHant: "M",
  descriptionZhHant: "d",
  effects,
});
const challenge = (modifiers: readonly string[], id = "c") => ({
  file: `content/challenges/${id}.ts`,
  def: {
    id,
    displayName: "C",
    description: "d",
    nameZhHant: "C",
    descriptionZhHant: "d",
    modifiers,
  },
});

describe("R-1.18 / R-1.19: the Challenge rule values", () => {
  it("R-1.18/R-1.19: pins every modifier value to its rulebook literal", () => {
    expect(NO_HEALING_MULT).toBe(0);
    expect(GLASS_JAW_MAX_HEALTH_MULT).toBe(0.5);
    expect(PUFFED_UP_RENDER_SCALE).toBe(1.6);
    expect(SHY_GEMS_FLEE_SPEED_MPS).toBe(4.0);
    expect(SHY_GEMS_FLEE_RADIUS_MULT).toBe(2.0);
  });
});

describe("R-1.17: the shipped catalogue", () => {
  it("R-1.17: validates clean and ships both the hardship set and the funny set", () => {
    expect(validateChallengeCatalog(CHALLENGE_MODIFIER_SOURCES, CHALLENGE_SOURCES)).toEqual([]);
    expect(CHALLENGE_DEFS.map((def) => def.id)).toEqual([
      "iron_diet",
      "carnival",
      "brutal",
      "swarm",
      "gauntlet",
      "proving_grounds",
    ]);
  });

  it("R-1.17: no challenge resolves to the neutral record, which folds nothing into the hash", () => {
    const none = resolveChallenge(undefined);
    expect(none).toBe(NO_CHALLENGE);
    expect(none.isNone).toBe(true);
    expect([none.healingMult, none.playerMaxHealthMult, none.enemyRenderScale]).toEqual([1, 1, 1]);
    expect([none.orbFleeSpeedMps, none.orbFleeRadiusMult]).toEqual([0, 0]);
    expect([none.enemyDamageMult, none.spawnRateMult]).toEqual([1, 1]);
  });

  it("R-1.18: iron_diet folds No Healing and Glass Jaw, and nothing else", () => {
    const r = resolveChallenge("iron_diet");
    expect(r.isNone).toBe(false);
    expect(r.healingMult).toBe(NO_HEALING_MULT);
    expect(r.playerMaxHealthMult).toBe(GLASS_JAW_MAX_HEALTH_MULT);
    expect(r.enemyRenderScale).toBe(1);
    expect(r.orbFleeSpeedMps).toBe(0);
    expect(r.vector).toEqual([NO_HEALING_MULT, GLASS_JAW_MAX_HEALTH_MULT, 0, 0, 1, 1, 1, 0]);
  });

  it("R-1.18/R-1.19: carnival folds Puffed Up and Shy Gems, and nothing else", () => {
    const r = resolveChallenge("carnival");
    expect(r.enemyRenderScale).toBe(PUFFED_UP_RENDER_SCALE);
    expect(r.orbFleeSpeedMps).toBe(SHY_GEMS_FLEE_SPEED_MPS);
    expect(r.orbFleeRadiusMult).toBe(SHY_GEMS_FLEE_RADIUS_MULT);
    expect(r.healingMult).toBe(1);
    expect(r.playerMaxHealthMult).toBe(1);
  });

  it("R-1.21, R-23.37, R-23.38: the seal and difficulty fields stay out of the hashed vector", () => {
    // Gauntlet's vector is the one it had before it carried a Hardened Seal, so its runs keep their hash.
    expect(resolveChallenge("gauntlet").vector).toEqual([
      1,
      1,
      0,
      0,
      BRUTAL_ENEMY_DAMAGE_MULT,
      SWARM_SPAWN_MULT,
      2,
      1,
    ]);
    expect(resolveChallenge("proving_grounds").vector).toEqual([
      1,
      1,
      SHY_GEMS_FLEE_SPEED_MPS,
      SHY_GEMS_FLEE_RADIUS_MULT,
      BRUTAL_ENEMY_DAMAGE_MULT,
      1,
      PROVING_GROUNDS_REWARD_MULT,
      0,
    ]);
  });

  it("R-1.17: an unknown challenge id refuses to resolve", () => {
    expect(() => resolveChallenge("no_such_challenge")).toThrow(/no_such_challenge.*R-1\.17/);
  });
});

describe("R-1.17 / R-1.19: load-time validation names the file, the field and the rule", () => {
  const good = { file: "content/challenges/m.ts", def: modifier({ healingMult: 0 }) };

  it("R-1.17: rejects an unregistered modifier, a duplicate listing and an empty list", () => {
    const issues = validateChallengeCatalog(
      [good],
      [challenge(["ghost"], "a"), challenge(["m", "m"], "b"), challenge([], "c")],
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        file: "content/challenges/a.ts",
        field: "modifiers[0]",
        ruleId: "R-1.17",
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        file: "content/challenges/b.ts",
        field: "modifiers[1]",
        ruleId: "R-1.17",
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        file: "content/challenges/c.ts",
        field: "modifiers",
        ruleId: "R-1.17",
      }),
    );
  });

  it("R-1.17/R-1.18: rejects duplicate ids, a modifier with no effect and a negative multiplier", () => {
    const issues = validateChallengeCatalog(
      [
        good,
        good,
        { file: "x.ts", def: modifier({}, "empty") },
        { file: "y.ts", def: modifier({ healingMult: -1 }, "neg") },
      ],
      [],
    );
    expect(issues.map((i) => `${i.file}:${i.field}:${i.ruleId}`)).toEqual([
      "content/challenges/m.ts:id:R-1.17",
      "x.ts:effects:R-1.17",
      "y.ts:effects.healingMult:R-1.18",
    ]);
  });

  it("R-23.37, R-23.38: rejects a fractional seal count and an unknown forced difficulty", () => {
    const base = challenge(["m"], "s");
    const issues = validateChallengeCatalog(
      [good],
      [
        { ...base, def: { ...base.def, hardenedSeals: 1.5 } },
        {
          file: "content/challenges/d.ts",
          def: { ...base.def, id: "d", forcedDifficulty: "Nightmare" as "Hard" },
        },
      ],
    );
    expect(issues.map((i) => `${i.file}:${i.field}:${i.ruleId}`)).toEqual([
      "content/challenges/s.ts:hardenedSeals:R-23.37",
      "content/challenges/d.ts:forcedDifficulty:R-23.38",
    ]);
  });

  it("R-1.19: rejects a flee speed the player cannot outrun, and a flee band inside the pickup radius", () => {
    const fast = modifier({ orbFleeSpeedMps: PLAYER_MAX_SPEED_MPS, orbFleeRadiusMult: 2 }, "fast");
    const flat = modifier({ orbFleeSpeedMps: 1, orbFleeRadiusMult: 1 }, "flat");
    const issues = validateChallengeCatalog(
      [
        { file: "fast.ts", def: fast },
        { file: "flat.ts", def: flat },
      ],
      [],
    );
    expect(issues.map((i) => `${i.file}:${i.field}:${i.ruleId}`)).toEqual([
      "fast.ts:effects.orbFleeSpeedMps:R-1.19",
      "flat.ts:effects.orbFleeRadiusMult:R-1.19",
    ]);
    const ok = modifier(
      { orbFleeSpeedMps: PLAYER_MAX_SPEED_MPS - 0.5, orbFleeRadiusMult: 1.5 },
      "ok",
    );
    expect(validateChallengeCatalog([{ file: "ok.ts", def: ok }], [])).toEqual([]);
  });
});
