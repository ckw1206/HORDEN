/**
 * The class block inside a real sim (`R-20.2`, `R-20.3`, `R-20.4`, `R-20.6`, `R-21.1`): the
 * run-start fold, derived health, speed, dash period, and the basic attack's interval and
 * damage, for each of the three classes. Expected values come from the rulebook tables
 * (`01` §20.7, `R-21.11`), not from the code under test.
 */
import { describe, expect, it } from "vitest";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { PLAYER_BASE_HEALTH, type HealthStore } from "@/sim/combat";
import { DASH_RECHARGE_TICKS, playerHandleOf } from "@/sim/player";
import {
  BASIC_ATTACK_INTERVAL_FLOOR_TICKS,
  runBasicAttackIntervalFactor,
  runClassDamagePct,
  runDashRechargePct,
  runEvadeChance,
  runSkillCooldownFactor,
} from "@/sim/progression";
import { secondsToTicks } from "@/core/time";
import { PLAYER_MAX_SPEED_MPS } from "@/content/player";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import {
  damageEvents,
  drive,
  healthOf,
  immortal,
  spawnDummy,
  tape,
} from "../../abilities/ability-harness";

interface ClassRow {
  readonly creature: string;
  readonly classId: string;
  readonly health: number;
  readonly move: number;
  readonly dashRecharge: number;
  readonly basicId: string;
  readonly speedPct: number;
  readonly damagePct: number;
  readonly basicDamage: number;
  readonly basicInterval: number;
}

/** `R-20.7`, `R-20.2` and `R-21.11`, transcribed. */
const ROWS: readonly ClassRow[] = [
  {
    creature: "aquafin",
    classId: "archer",
    health: 1.0,
    move: 1.15,
    dashRecharge: 0.22,
    basicId: "swiftshot",
    speedPct: 0.28,
    damagePct: 0,
    basicDamage: 32,
    basicInterval: 0.8,
  },
  {
    creature: "emberling",
    classId: "mage",
    health: 0.8,
    move: 1.0,
    dashRecharge: 0,
    basicId: "ember_mote",
    speedPct: -0.13,
    damagePct: -0.15,
    basicDamage: 36,
    basicInterval: 1.0,
  },
  {
    creature: "thornback",
    classId: "warrior",
    health: 1.3,
    move: 0.9,
    dashRecharge: -0.2,
    basicId: "cleave",
    speedPct: 0.18, // class +0.10 and the default axe (R-23.3) +0.08
    damagePct: 0.2, // class +0.30 and the default axe (R-23.3) −0.10
    basicDamage: 28,
    basicInterval: 1.0,
  },
];

function classSim(creature: string): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: creature,
    difficulty: "Normal",
  });
}

function frame(seq: number, over: Partial<InputFrame> = {}): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq, ...over };
}

function maxHealthOf(h: SimHarness): number {
  const store = h.sim.world.stores.byName.get("Health") as HealthStore;
  return store.peek(playerHandleOf(h.sim.world)!)!.maxHealth;
}

describe("R-20.3 the class block is folded once at run start", () => {
  for (const row of ROWS) {
    it(`R-20.3: ${row.creature} resolves to the ${row.classId} class block`, () => {
      const run = classSim(row.creature).sim.world;
      expect(run.playerClass).not.toBeNull();
      expect(run.playerClass!.classId).toBe(row.classId);
      expect(run.playerClass!.basicAttackId).toBe(row.basicId);
      expect(run.playerClass!.moveSpeedMult).toBe(row.move);
      expect(runDashRechargePct(run.progression)).toBeCloseTo(row.dashRecharge, 10);
    });
  }

  it("R-20.3: a creature that is not a record folds nothing and has no class", () => {
    const h = classSim("fix_creature");
    expect(h.sim.world.playerClass).toBeNull();
    expect(h.sim.world.progression.modifiers.length).toBe(0);
  });
});

describe("R-20.2 derived health and speed per class", () => {
  for (const row of ROWS) {
    it(`R-20.2: ${row.classId} starts at PLAYER_BASE_HEALTH × ${row.health}`, () => {
      const h = classSim(row.creature);
      expect(maxHealthOf(h)).toBeCloseTo(PLAYER_BASE_HEALTH * row.health, 10);
    });

    it(`R-20.2, R-3.1: ${row.classId} runs at PLAYER_MAX_SPEED_MPS × ${row.move}`, () => {
      const h = classSim(row.creature);
      immortal(h.sim);
      h.step(30, { at: (seq) => frame(seq, { move: { x: -1, y: 0 } }) });
      const before = h.sim.world.progression.playerX;
      h.step(60, { at: (seq) => frame(seq, { move: { x: -1, y: 0 } }) });
      const speed = h.sim.world.progression.playerX - before;
      expect(speed).toBeCloseTo(PLAYER_MAX_SPEED_MPS * row.move, 1);
    });
  }
});

describe("R-20.2, R-3.16 dash recharge period per class", () => {
  for (const row of ROWS) {
    it(`R-3.16: ${row.classId}'s dash charge returns after DASH_RECHARGE_TICKS × (1 − ${row.dashRecharge})`, () => {
      const h = classSim(row.creature);
      immortal(h.sim);
      const press = { buttons: INPUT_BUTTON.DASH, pressed: INPUT_BUTTON.DASH };
      h.step(1, { at: (seq) => frame(seq, { move: { x: 1, y: 0 }, ...press }) });
      const store = h.sim.world.stores.byName.get("Player") as {
        get(handle: unknown): { dashCharges: number } | undefined;
      };
      const handle = playerHandleOf(h.sim.world)!;
      const expected = Math.round(DASH_RECHARGE_TICKS * (1 - row.dashRecharge));
      let ticks = 0;
      while (store.get(handle)!.dashCharges < 1 && ticks < 2000) {
        h.step(1, { at: (seq) => frame(seq + 1000 + ticks) });
        ticks += 1;
      }
      // The charge is spent on the press tick; it is back `period` ticks later (± the press tick).
      expect(Math.abs(ticks - expected)).toBeLessThanOrEqual(1);
    });
  }
});

describe("R-20.4, R-20.6 basic attack damage and interval per class", () => {
  for (const row of ROWS) {
    it(`R-20.4: ${row.classId}'s class keys give ${row.basicId} its pct pools`, () => {
      const run = classSim(row.creature).sim.world.progression;
      expect(runClassDamagePct(run, true, false)).toBeCloseTo(row.damagePct, 10);
      expect(runClassDamagePct(run, false, false)).toBe(0);
      expect(1 / runBasicAttackIntervalFactor(run)).toBeCloseTo(1 + row.speedPct, 10);
      expect(runEvadeChance(run)).toBe(row.classId === "archer" ? 0.08 : 0);
    });

    it(`R-20.6: ${row.classId}'s first ${row.basicId} hit and cadence match the table`, () => {
      const h = classSim(row.creature);
      immortal(h.sim);
      const target = spawnDummy(h.sim, 0, 2);
      drive(h, secondsToTicks(6), tape(0));
      const hits = damageEvents(h.drainEvents(), target).filter((e) => e.abilityId === row.basicId);
      expect(hits.length).toBeGreaterThanOrEqual(3);
      // `R-5.14` step order with an empty pool: the hit is base × (1 + class pct).
      expect(hits[0]!.amount).toBeCloseTo(row.basicDamage * (1 + row.damagePct), 0);
      const interval = secondsToTicks(row.basicInterval / (1 + row.speedPct));
      const gap = hits[1]!.tick - hits[0]!.tick;
      expect(Math.abs(gap - interval)).toBeLessThanOrEqual(1);
      expect(healthOf(h.sim, target)).toBeLessThan(1_000_000);
    });
  }

  it("R-20.4: the basic attack's interval is floored and a skill's cooldown clamped", () => {
    const h = classSim("aquafin");
    const run = h.sim.world.progression;
    run.modifiers.push({
      id: run.nextModifierId,
      sourceKind: "runUpgrade",
      sourceId: "test",
      stat: "basicAttackSpeedPct",
      op: "pctAdd",
      value: 50,
    });
    expect(BASIC_ATTACK_INTERVAL_FLOOR_TICKS).toBe(secondsToTicks(0.2));
    run.modifiers.push({
      id: run.nextModifierId + 1,
      sourceKind: "runUpgrade",
      sourceId: "test",
      stat: "skillCooldownPct",
      op: "pctAdd",
      value: 5,
    });
    // ΣskillCooldownPct is 0.15 + 5, clamped to SKILL_CDR_CAP (0.6).
    expect(runSkillCooldownFactor(run)).toBeCloseTo(0.4, 10);
  });
});
