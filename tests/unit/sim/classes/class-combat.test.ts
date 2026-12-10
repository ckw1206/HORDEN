/**
 * Class combat rules inside a real sim: evasion (`R-21.5`), the self buff (`R-21.9`), the
 * leap's landing strike and i-frames (`R-21.4`), the `sundering_arc` cone (`R-21.11`) and
 * class-gated offers (`R-21.12`).
 */
import { describe, expect, it } from "vitest";
import {
  ABILITY_DEFS,
  abilityDefsById,
  cinderBolt,
  pyreCataclysm,
  quickeningGale,
  sunderingArc,
  swiftshot,
} from "@/content/abilities";
import {
  CLASS_DEFS,
  EVADE_CHANCE_CAP,
  LEAP_LANDING_DAMAGE,
  LEAP_LANDING_RADIUS_M,
} from "@/content/classes";
import { EVOLUTION_DEFS, evolutionsById } from "@/content/evolutions";
import {
  NEW_ABILITY_UPGRADES,
  windstep,
  UPGRADE_DEFS,
  type UpgradeEffect,
} from "@/content/upgrades";
import type { AbilityDefId } from "@/core/ids";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { secondsToTicks } from "@/core/time";
import { createDamageInstance, rollEvasion } from "@/sim/combat";
import { resolveMeleeAttack } from "@/sim/ai/enemy-attack-executor";
import { playerHandleOf } from "@/sim/player";
import { applyRunBuff, expireRunBuffs, runEvadeChance } from "@/sim/progression";
import { characterCompatible, isEligible, type OfferInput } from "@/sim/upgrades";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import {
  damageEvents,
  drive,
  equip,
  healthOf,
  immortal,
  newHarness,
  spawnDummy,
  tape,
} from "../../abilities/ability-harness";

function frame(seq: number, over: Partial<InputFrame> = {}): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq, ...over };
}

function classSim(creature: string): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: creature,
    difficulty: "Normal",
  });
}

function pressUltimateAt(first: number): { at(seq: number): InputFrame } {
  return {
    at: (tick) =>
      frame(tick, {
        buttons: tick === first ? INPUT_BUTTON.ULTIMATE : 0,
        pressed: tick === first ? INPUT_BUTTON.ULTIMATE : 0,
      }),
  };
}

/** A queued enemy hit on the player: an attacker, no `ignoresAttackerPools`. */
function enemyHit(h: SimHarness, damage: number): void {
  const instance = createDamageInstance();
  instance.sourceHandle = h.sim.world.handles.alloc();
  instance.targetHandle = playerHandleOf(h.sim.world)!;
  instance.abilityId = "enemy_melee" as AbilityDefId;
  instance.element = "Physical";
  instance.tick = h.sim.world.tick;
  instance.baseDamage = damage;
  instance.pctPool = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.critEligible = false;
  instance.shield = 0;
  h.sim.world.queues.damage.enqueue(instance);
}

function pushEvade(h: SimHarness, value: number): void {
  const run = h.sim.world.progression;
  run.modifiers.push({
    id: run.nextModifierId,
    sourceKind: "runUpgrade",
    sourceId: "test",
    stat: "evadeChance",
    op: "flat",
    value,
  });
  run.nextModifierId += 1;
}

function draws(h: SimHarness): bigint | number {
  // The combat stream's state after the run so far; equal state means no draw was made.
  return JSON.stringify(h.sim.world.rng.STREAM_COMBAT) as unknown as number;
}

describe("R-21.5 evasion", () => {
  function counting(value: number): { calls: number; nextFloat(): number } {
    return {
      calls: 0,
      nextFloat() {
        this.calls += 1;
        return value;
      },
    };
  }

  function enemyInstance() {
    const h = classSim("emberling");
    const instance = createDamageInstance();
    instance.sourceHandle = h.sim.world.handles.alloc();
    instance.targetHandle = playerHandleOf(h.sim.world)!;
    return instance;
  }

  it("R-21.5: at evadeChance 0 no draw is made and nothing is evaded", () => {
    const rng = counting(0);
    expect(rollEvasion(enemyInstance(), 0, rng)).toBe(false);
    expect(rng.calls).toBe(0);
  });

  it("R-21.5: at evadeChance 1.0 every enemy instance is discarded, from one draw each", () => {
    const rng = counting(0.999_999);
    const instance = enemyInstance();
    expect(rollEvasion(instance, 1.0, rng)).toBe(true);
    expect(rng.calls).toBe(1);
    expect(instance.finalDamage).toBe(0);
    expect(instance.applied).toBe(true);
  });

  it("R-21.5: a status or hazard tick (no attacker) is never evaded and spends no draw", () => {
    const rng = counting(0);
    const instance = enemyInstance();
    instance.sourceHandle = null;
    expect(rollEvasion(instance, 1.0, rng)).toBe(false);
    expect(rng.calls).toBe(0);
  });

  it("R-21.5: the roll compares against evadeChance (draw below succeeds, at or above fails)", () => {
    expect(rollEvasion(enemyInstance(), 0.3, counting(0.299))).toBe(true);
    expect(rollEvasion(enemyInstance(), 0.3, counting(0.3))).toBe(false);
  });

  it("R-21.5: the run's evade chance is clamped to EVADE_CHANCE_CAP", () => {
    const h = classSim("aquafin");
    expect(runEvadeChance(h.sim.world.progression)).toBeCloseTo(0.08, 10);
    pushEvade(h, 5);
    expect(runEvadeChance(h.sim.world.progression)).toBe(EVADE_CHANCE_CAP);
  });

  it("R-21.5: in a run, the capped chance evades a share of hits and a zero chance evades none", () => {
    const lose = (creature: string, extra: number): number => {
      const h = classSim(creature);
      immortal(h.sim);
      const hp = healthOf(h.sim, playerHandleOf(h.sim.world)!);
      if (extra > 0) pushEvade(h, extra);
      for (let i = 0; i < 400; i += 1) {
        enemyHit(h, 1);
        h.step(1, { at: (seq) => frame(seq) });
      }
      return hp - healthOf(h.sim, playerHandleOf(h.sim.world)!);
    };
    const none = lose("emberling", 0);
    const capped = lose("emberling", 5);
    expect(none).toBeGreaterThan(0);
    // 400 hits at a 0.5 chance: well below the undefended total, well above none evaded.
    expect(capped).toBeLessThan(none * 0.7);
    expect(capped).toBeGreaterThan(none * 0.3);
  });

  it("R-21.5: each evaded hit emits DamageEvaded in place of DamageDealt", () => {
    const h = classSim("emberling");
    immortal(h.sim);
    pushEvade(h, 5);
    const player = playerHandleOf(h.sim.world)!;
    const hits = 400;
    for (let i = 0; i < hits; i += 1) {
      enemyHit(h, 1);
      h.step(1, { at: (seq) => frame(seq) });
    }
    const events = h.drainEvents();
    const evaded = events.filter((e) => e.kind === "DamageEvaded");
    const dealt = damageEvents(events, player);
    expect(evaded.length).toBeGreaterThan(0);
    expect(evaded.length + dealt.length).toBe(hits);
    for (const e of evaded) {
      const payload = e as unknown as { targetHandle: number; abilityId: string };
      expect(payload.targetHandle).toBe(player);
      expect(payload.abilityId).toBe("enemy_melee");
    }
  });

  it("R-21.5: a run with no evasion keeps the combat stream where it was", () => {
    const a = classSim("emberling");
    immortal(a.sim);
    const before = draws(a);
    for (let i = 0; i < 20; i += 1) {
      enemyHit(a, 1);
      a.step(1, { at: (seq) => frame(seq) });
    }
    // Hits resolve with no evasion draw; only crit rolls could move the stream, and the
    // instances here are not crit-eligible.
    expect(draws(a)).toBe(before);
  });
});

describe("R-21.9 self buff", () => {
  const entries = quickeningGale.buffEntries!;

  it("R-21.9: firing quickening_gale adds its entries, and they leave when the window ends", () => {
    const h = newHarness();
    immortal(h.sim);
    equip(h.sim, [], quickeningGale);
    const run = h.sim.world.progression;
    const base = run.modifiers.length;
    drive(h, 5, pressUltimateAt(2));
    expect(run.modifiers.length).toBe(base + entries.length);
    expect(runEvadeChance(run)).toBeCloseTo(0.15, 10);
    drive(h, secondsToTicks(quickeningGale.buffDurationS!) + 5, pressUltimateAt(-1));
    expect(run.modifiers.length).toBe(base);
    expect(runEvadeChance(run)).toBe(0);
  });

  it("R-21.9: a second application restarts the duration and does not stack", () => {
    const h = classSim("aquafin");
    const run = h.sim.world.progression;
    const base = run.modifiers.length;
    applyRunBuff(run, entries, "quickening_gale", 100);
    applyRunBuff(run, entries, "quickening_gale", 400);
    expect(run.modifiers.length).toBe(base + entries.length);
    expireRunBuffs(run, 200);
    expect(run.modifiers.length).toBe(base + entries.length);
    expireRunBuffs(run, 400);
    expect(run.modifiers.length).toBe(base);
  });

  it("R-21.9: an expiry never removes a class entry or an upgrade", () => {
    const h = classSim("aquafin");
    const run = h.sim.world.progression;
    const before = run.modifiers.length;
    expireRunBuffs(run, 1_000_000);
    expect(run.modifiers.length).toBe(before);
  });
});

describe("R-21.4 the leap's landing strike and invulnerability", () => {
  function leap(h: SimHarness, ticks: number): void {
    const press = { buttons: INPUT_BUTTON.DASH, pressed: INPUT_BUTTON.DASH };
    h.step(1, { at: (seq) => frame(seq, { move: { x: 0, y: 1 }, ...press }) });
    h.step(ticks, { at: (seq) => frame(seq + 10) });
  }

  it("R-21.4: a foe inside the landing radius takes LEAP_LANDING_DAMAGE shaped by the pools, once", () => {
    const h = classSim("thornback");
    immortal(h.sim);
    // The leap runs +z (aim 0, move y) about 7 m; the foe waits at the landing point.
    const foe = spawnDummy(h.sim, 0, 7);
    const far = spawnDummy(h.sim, 0, 7 + LEAP_LANDING_RADIUS_M + 2);
    leap(h, secondsToTicks(0.6));
    const hits = damageEvents(h.drainEvents(), foe).filter((e) => e.abilityId === "leap");
    expect(hits).toHaveLength(1);
    // Physical, area-flagged: base × (1 + areaDamagePct class 0.10); a crit multiplies it.
    const area = 1 + 0.1;
    // A crit only raises it.
    expect(hits[0]!.amount).toBeGreaterThanOrEqual(LEAP_LANDING_DAMAGE * area - 1e-6);
    expect(healthOf(h.sim, far)).toBe(1_000_000);
  });

  it("R-21.4: the leap is invulnerable for its whole travel", () => {
    const h = classSim("thornback");
    const hp = healthOf(h.sim, playerHandleOf(h.sim.world)!);
    const press = { buttons: INPUT_BUTTON.DASH, pressed: INPUT_BUTTON.DASH };
    h.step(1, { at: (seq) => frame(seq, { move: { x: 1, y: 0 }, ...press }) });
    for (let t = 0; t < secondsToTicks(0.4) - 3; t += 1) {
      enemyHit(h, 10);
      h.step(1, { at: (seq) => frame(seq + 10 + t) });
    }
    expect(healthOf(h.sim, playerHandleOf(h.sim.world)!)).toBe(hp);
    h.step(secondsToTicks(0.2), { at: (seq) => frame(seq + 500) });
    enemyHit(h, 10);
    h.step(1, { at: (seq) => frame(seq + 900) });
    expect(healthOf(h.sim, playerHandleOf(h.sim.world)!)).toBeLessThan(hp);
  });

  it("R-21.3: the blink grants its short invulnerability and then none", () => {
    const h = classSim("emberling");
    const hp = healthOf(h.sim, playerHandleOf(h.sim.world)!);
    const press = { buttons: INPUT_BUTTON.DASH, pressed: INPUT_BUTTON.DASH };
    h.step(1, { at: (seq) => frame(seq, { move: { x: 1, y: 0 }, ...press }) });
    enemyHit(h, 10);
    h.step(1, { at: (seq) => frame(seq + 10) });
    expect(healthOf(h.sim, playerHandleOf(h.sim.world)!)).toBe(hp);
    h.step(secondsToTicks(0.3), { at: (seq) => frame(seq + 100) });
    enemyHit(h, 10);
    h.step(1, { at: (seq) => frame(seq + 900) });
    expect(healthOf(h.sim, playerHandleOf(h.sim.world)!)).toBeLessThan(hp);
  });
});

describe("R-21.11 sundering_arc is a cone, not a circle", () => {
  function cast(positions: readonly [number, number][]): number[] {
    const h = newHarness();
    immortal(h.sim);
    const foes = positions.map(([x, z]) => spawnDummy(h.sim, x, z));
    equip(h.sim, [], sunderingArc);
    // R-5.19: the crescents land after the impact delay.
    drive(h, 6 + secondsToTicks(sunderingArc.impactDelayS ?? 0), pressUltimateAt(2));
    const events = h.drainEvents();
    return foes.map(
      (f) => damageEvents(events, f).filter((e) => e.abilityId === "sundering_arc").length,
    );
  }

  it("R-21.11: hits foes inside the 140° cone and the 8 m reach; spares those behind, beside or beyond", () => {
    const r = sunderingArc.radiusM;
    const half = (sunderingArc.angleDeg / 2) * (Math.PI / 180);
    const at = (deg: number, d: number): [number, number] => [
      Math.sin((deg * Math.PI) / 180) * d,
      Math.cos((deg * Math.PI) / 180) * d,
    ];
    expect(half).toBeCloseTo((70 * Math.PI) / 180, 10);
    const hits = cast([
      at(0, 4), // dead ahead
      at(60, 5), // inside the half-angle
      at(-60, 5),
      at(85, 5), // outside the half-angle
      at(180, 4), // behind
      at(0, r + 3), // beyond reach
    ]);
    expect(hits).toEqual([1, 1, 1, 0, 0, 0]);
  });
});

const ABILITIES = abilityDefsById(ABILITY_DEFS);
const EVOLUTIONS = evolutionsById(EVOLUTION_DEFS);

/** An ability record that moves crit: a crit bonus, a multiplier override, or a crit track entry. */
function abilityHasCrit(id: string): boolean {
  const def = ABILITIES.get(id as AbilityDefId);
  if (def === undefined) return false;
  return (
    def.critChanceBonus !== 0 ||
    def.critMultOverride !== null ||
    def.upgradeTrack.some((t) => t.critChanceAdd !== undefined)
  );
}

/**
 * `R-20.12` — an upgrade effect affects crit if anything in it names crit (a stat, a trigger,
 * a passive id) or the ability it grants, upgrades or evolves into carries crit.
 */
function critAffecting(e: UpgradeEffect): boolean {
  if (/crit/i.test(JSON.stringify(e))) return true;
  if (e.kind === "grantAbility" || e.kind === "abilityUpgrade") return abilityHasCrit(e.abilityId);
  if (e.kind === "evolution") {
    const evo = EVOLUTIONS.get(e.evolutionId);
    return (
      evo === undefined ||
      /crit/i.test(JSON.stringify(evo.overrides)) ||
      abilityHasCrit(evo.recipe.outputAbilityDefId)
    );
  }
  return false;
}

describe("R-21.12 class-gated offers", () => {
  const base: OfferInput = {
    creatureTags: ["any"],
    ownedAbilities: [],
    activeSlotsFull: false,
    passiveSlotsFull: false,
    appliedCounts: [],
    banished: [],
    playerLevel: 5,
    fortune: 0,
  };

  const gated = NEW_ABILITY_UPGRADES.filter((d) => d.classIds !== undefined);

  it("R-21.12: every NewAbility record is class-gated (R-21.1)", () => {
    expect(gated.length).toBe(NEW_ABILITY_UPGRADES.length);
  });

  for (const def of gated) {
    it(`R-21.12: ${def.id} is offered to its classes only`, () => {
      for (const classId of ["archer", "mage", "warrior"]) {
        const eligible = isEligible(def, { ...base, classId });
        expect(eligible, `${def.id} for ${classId}`).toBe(
          (def.classIds as readonly string[]).includes(classId),
        );
      }
    });
  }

  it("R-21.12: a run with no class is not class-gated", () => {
    for (const def of gated) {
      expect(isEligible(def, base)).toBe(true);
      expect(isEligible(def, { ...base, classId: null })).toBe(true);
    }
  });

  it("R-20.12/R-21.12: the crit upgrades reach the Archer and the Warrior, never the Mage", () => {
    for (const id of ["keen_edge", "up_attr_crit"]) {
      const def = UPGRADE_DEFS.find((d) => d.id === id)!;
      expect(isEligible(def, { ...base, classId: "mage" }), `${id} mage`).toBe(false);
      expect(isEligible(def, { ...base, classId: "archer" }), `${id} archer`).toBe(true);
      expect(isEligible(def, { ...base, classId: "warrior" }), `${id} warrior`).toBe(true);
    }
    // Every record with a crit effect skips every class whose crit ceiling is 0.
    for (const def of UPGRADE_DEFS) {
      if (!def.effects.some(critAffecting)) continue;
      for (const cls of CLASS_DEFS) {
        if (cls.critChanceMax !== 0) continue;
        expect(isEligible(def, { ...base, classId: cls.id }), `${def.id} ${cls.id}`).toBe(false);
      }
    }
  });

  it("R-20.12/R-21.12: no upgrade a crit-ceiling-0 class can be offered carries any crit effect", () => {
    for (const cls of CLASS_DEFS) {
      if (cls.critChanceMax !== 0) continue;
      const input: OfferInput = { ...base, classId: cls.id };
      const compatible = UPGRADE_DEFS.filter((d) => characterCompatible(d, input));
      // The abilities the class can come to own: its basic attack and every ability it may be granted.
      const reachable = new Set<string>([cls.basicAttackId]);
      for (const def of compatible) {
        for (const e of def.effects) if (e.kind === "grantAbility") reachable.add(e.abilityId);
      }
      const owns = (e: UpgradeEffect): boolean => {
        if (e.kind === "abilityUpgrade") return reachable.has(e.abilityId);
        if (e.kind !== "evolution") return true;
        const evo = EVOLUTIONS.get(e.evolutionId);
        return (
          evo === undefined || evo.recipe.ingredients.every((i) => reachable.has(i.abilityDefId))
        );
      };
      const offerable = compatible.filter((d) => d.effects.every(owns));
      expect(offerable.length, cls.id).toBeGreaterThan(0);
      for (const def of offerable) {
        for (const e of def.effects) {
          expect(critAffecting(e), `${def.id} ${cls.id} ${JSON.stringify(e)}`).toBe(false);
        }
      }
    }
  });

  it("R-21.12: windstep is the Archer's, and ungated records reach every class", () => {
    expect(windstep.classIds).toEqual(["archer"]);
    expect(isEligible(windstep, { ...base, classId: "mage" })).toBe(false);
    expect(isEligible(windstep, { ...base, classId: "archer" })).toBe(true);
    const ungated = UPGRADE_DEFS.filter(
      (d) => d.classIds === undefined && d.category === "Attribute",
    );
    expect(ungated.length).toBeGreaterThan(0);
    for (const def of ungated) {
      for (const classId of ["archer", "mage", "warrior"]) {
        expect(isEligible(def, { ...base, classId })).toBe(true);
      }
    }
  });
});

function pushStat(
  h: SimHarness,
  stat: "basicAttackSpeedPct" | "skillCooldownPct" | "areaDamagePct",
  value: number,
): void {
  const run = h.sim.world.progression;
  run.modifiers.push({
    id: run.nextModifierId,
    sourceKind: "runUpgrade",
    sourceId: "test",
    stat,
    op: "pctAdd",
    value,
  });
  run.nextModifierId += 1;
}

describe("R-20.4 the class keys reach real fires", () => {
  it("R-20.4: the basic attack's interval never drops below BASIC_ATTACK_INTERVAL_FLOOR_S", () => {
    const h = classSim("aquafin");
    immortal(h.sim);
    pushStat(h, "basicAttackSpeedPct", 50);
    const target = spawnDummy(h.sim, 0, 2);
    drive(h, secondsToTicks(3), tape(0));
    const hits = damageEvents(h.drainEvents(), target).filter((e) => e.abilityId === swiftshot.id);
    expect(hits.length).toBeGreaterThan(5);
    for (let i = 1; i < hits.length; i += 1) {
      expect(hits[i]!.tick - hits[i - 1]!.tick).toBeGreaterThanOrEqual(secondsToTicks(0.2));
    }
    expect(hits[1]!.tick - hits[0]!.tick).toBe(secondsToTicks(0.2));
  });

  it("R-20.4: skillCooldownPct scales a fired cooldown ability and the ultimate", () => {
    const cooldownAfterFire = (pct: number): { skill: number; ult: number } => {
      const h = newHarness();
      immortal(h.sim);
      spawnDummy(h.sim, 0, 3);
      const kit = equip(h.sim, [cinderBolt], pyreCataclysm);
      if (pct !== 0) pushStat(h, "skillCooldownPct", pct);
      drive(h, 3, pressUltimateAt(1));
      return {
        skill: kit.active[0]!.cooldownRemainingTicks,
        ult: kit.ultimate!.cooldownRemainingTicks,
      };
    };
    const plain = cooldownAfterFire(0);
    const faster = cooldownAfterFire(0.5);
    expect(plain.ult).toBeGreaterThan(0);
    // The ultimate's 30 s cooldown (R-5.17) is halved by a 0.5 entry.
    expect(faster.ult / plain.ult).toBeCloseTo(0.5, 1);
  });

  it("R-20.4: areaDamagePct raises an area-flagged delivery's hit and not a projectile's", () => {
    const hit = (pct: number): number => {
      const h = newHarness();
      immortal(h.sim);
      const foe = spawnDummy(h.sim, 0, 3);
      equip(h.sim, [], pyreCataclysm);
      if (pct !== 0) pushStat(h, "areaDamagePct", pct);
      // R-5.19: the meteor lands after the impact delay.
      drive(h, 6 + secondsToTicks(pyreCataclysm.impactDelayS ?? 0), pressUltimateAt(1));
      const first = damageEvents(h.drainEvents(), foe).find(
        (e) => e.abilityId === "pyre_cataclysm",
      );
      return first!.amount;
    };
    expect(hit(1)).toBeCloseTo(hit(0) * 2, 5);
  });
});

describe("R-21.5 evasion of an enemy melee hit", () => {
  it("R-21.5: an evaded melee hit with no ability emits DamageEvaded with a null abilityId", () => {
    const h = classSim("emberling");
    immortal(h.sim);
    pushEvade(h, 5);
    const player = playerHandleOf(h.sim.world)!;
    const attacker = h.sim.world.handles.alloc();
    const hits = 400;
    for (let i = 0; i < hits; i += 1) {
      resolveMeleeAttack(h.sim.world, attacker, player, 1, "Physical");
      h.step(1, { at: (seq) => frame(seq) });
    }
    const events = h.drainEvents();
    const evaded = events.filter((e) => e.kind === "DamageEvaded");
    // At the 0.5 cap, 400 hits evade about half of them.
    expect(evaded.length).toBeGreaterThan(hits * 0.3);
    expect(evaded.length).toBeLessThan(hits * 0.7);
    for (const e of evaded) {
      expect((e as unknown as { abilityId: string | null }).abilityId).toBeNull();
    }
  });
});

describe("R-6.12 an enemy melee hit on the player", () => {
  it("R-6.12: a landed melee hit with no ability emits DamageDealt with a null abilityId and counts as damage taken", () => {
    const h = classSim("emberling");
    immortal(h.sim);
    const player = playerHandleOf(h.sim.world)!;
    const attacker = h.sim.world.handles.alloc();
    const taken0 = h.sim.world.progression.damageTaken;
    for (let i = 0; i < 20; i += 1) {
      resolveMeleeAttack(h.sim.world, attacker, player, 1, "Physical");
      h.step(1, { at: (seq) => frame(seq) });
    }
    const dealt = h
      .drainEvents()
      .filter((e) => e.kind === "DamageDealt")
      .map(
        (e) => e as unknown as { targetHandle: number; amount: number; abilityId: string | null },
      )
      .filter((e) => e.targetHandle === player);
    // The renderer's hurt shake, hurt number and hurt flash read this event (R-28.4, R-24.2).
    expect(dealt.length).toBeGreaterThan(0);
    for (const e of dealt) expect(e.abilityId).toBeNull();
    const sum = dealt.reduce((s, e) => s + e.amount, 0);
    expect(h.sim.world.progression.damageTaken - taken0).toBeCloseTo(sum, 9);
  });
});
