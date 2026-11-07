/**
 * `R-12.7` / `R-12.8` / `R-12.11` / `R-12.12` / `R-12.3` — the boss runtime: what a
 * live boss does once its encounter is running.
 *
 * - `R-12.7`: a boss walks toward the player, and an enraged boss walks
 *   `ENRAGE_SPEED_MULT` times as fast. Each claim has a control that changes the
 *   thing it varies (the boss holds still before `ACTIVE`; the un-enraged boss is
 *   slower), so a mover that did nothing, or ignored enrage, fails here.
 * - `R-12.8`: a `slamZone` erupts after its wind-up for `SLAM_ZONE_DAMAGE` inside
 *   `SLAM_ZONE_RADIUS_M`, and not before, and not outside; a `bossRift` emits
 *   `RIFT_EMIT_COUNT` adds each `RIFT_SPAWN_INTERVAL_S`.
 * - `R-12.3`: the phase thresholds fire once each, in order.
 * - `R-12.11`: boss damage is `1 + BOSS_DAMAGE_SCALE_COEF × (D − 1)`.
 */

import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";
import { secondsToTicks } from "@/core/time";
import type { InputFrame } from "@/core/input";
import {
  BOSS_ADD_RING_M,
  BOSS_DAMAGE_SCALE_COEF,
  ENRAGE_SPEED_MULT,
  RIFT_EMIT_COUNT,
  RIFT_SPAWN_INTERVAL_S,
  SLAM_ZONE_DAMAGE,
  SLAM_ZONE_RADIUS_M,
  guardianRootbeast,
  finalbossRootheart,
} from "@/content/bosses";
import type { DamageInstance } from "@/sim/combat/damage-instance";
import { setInvulnerable } from "@/sim/combat";
import {
  appendAddRequests,
  bossDamageMult,
  bossEncountersFor,
  bossStepMetres,
  bossStoreFor,
  createBossFsmState,
  damageMultWith,
  raiseSlamZone,
  resolveEruption,
  stepBossEncounters,
  stepBossMovement,
  type BossEncounter,
  type BossFsmState,
  type BossTransformView,
} from "@/sim/boss";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

/** A live Classic sim with an invulnerable player, standing still. */
function liveSim(seed = 0xc1a5_51c0): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  const player = playerHandleOf(h.sim.world);
  if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
  return h;
}

/** Region 2's gate (Guardian) or region 3's (final boss), then one tick to start it. */
function atGate(h: SimHarness, region: 2 | 3): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = region;
  stage.regionId = (region === 2 ? "region_verdant_deep" : "region_rootheart_sanctum") as never;
  stage.state = "GATE_ENCOUNTER";
  h.step(1, TAPE);
}

function onlyEncounter(h: SimHarness): BossEncounter {
  const all = bossEncountersFor(h.sim.world);
  expect(all.length, "the gate must have started exactly one encounter").toBe(1);
  return all[0]!;
}

function bossHandleOf(h: SimHarness): EntityHandle {
  const store = bossStoreFor(h.sim.world);
  for (const index of store.slots()) return store.entryAt(index)!.handle;
  throw new Error("no boss bound");
}

function bossXz(h: SimHarness): { x: number; z: number } {
  const t = h.sim.world.stores.byName.get("Transform") as BossTransformView;
  const out = { x: 0, z: 0 };
  expect(t.xzOf(idx(bossHandleOf(h)), out)).toBe(true);
  return out;
}

function distanceToPlayer(h: SimHarness): number {
  const p = h.sim.world.progression;
  const b = bossXz(h);
  return Math.sqrt((p.playerX - b.x) ** 2 + (p.playerZ - b.z) ** 2);
}

/** Drive to `ACTIVE` (the intro is `BOSS_INTRO_S`, 180 ticks). */
function toActive(h: SimHarness): void {
  h.step(200, TAPE);
  expect(onlyEncounter(h).fsm.state).toBe("ACTIVE");
}

describe("R-12.7 — a boss walks toward the player", () => {
  it("closes the distance once ACTIVE, and holds still before it (control)", () => {
    const h = liveSim();
    atGate(h, 2);
    const start = bossXz(h);
    expect(onlyEncounter(h).fsm.state, "the intro has not ended").not.toBe("ACTIVE");

    // Control: during the intro the boss does not move, so a mover that ignored the
    // FSM state would fail here.
    h.step(60, TAPE);
    expect(bossXz(h), "the boss moved before ACTIVE").toEqual(start);

    toActive(h);
    const before = distanceToPlayer(h);
    h.step(300, TAPE);
    const after = distanceToPlayer(h);
    expect(after, "the boss did not close on the player").toBeLessThan(before - 1);
  });

  it("each walking tick covers exactly bossStepMetres, and enraged covers ENRAGE_SPEED_MULT times more", () => {
    const h = liveSim();
    atGate(h, 2);
    toActive(h);
    const enc = onlyEncounter(h);

    // Phase 3 raises enrage (R-12.7). Put the player far away and walk the boss.
    h.sim.world.progression.playerX = 400;
    h.sim.world.progression.playerZ = 400;
    const measure = (): number[] => {
      const steps: number[] = [];
      let last = bossXz(h);
      for (let i = 0; i < 200; i += 1) {
        h.step(1, TAPE);
        const now = bossXz(h);
        const d = Math.sqrt((now.x - last.x) ** 2 + (now.z - last.z) ** 2);
        if (d > 0) steps.push(d);
        last = now;
      }
      return steps;
    };

    expect(enc.fsm.enraged).toBe(false);
    const calm = measure();
    expect(calm.length, "the boss never walked").toBeGreaterThan(20);
    // A step is the full stride in the open and shorter where the boss slides along an
    // obstacle (R-12.14), so the stride is the longest step and none exceeds it.
    for (const d of calm) {
      expect(d).toBeLessThanOrEqual(bossStepMetres(guardianRootbeast, false, 1) + 1e-9);
    }
    expect(Math.max(...calm)).toBeCloseTo(bossStepMetres(guardianRootbeast, false, 1), 9);

    // Force phase 3: two transitions, one per crossing (R-12.3).
    enc.fsm.health = enc.fsm.maxHealth * 0.2;
    h.step(1, TAPE);
    // Wait out both phase transitions.
    for (let i = 0; i < 400 && !(enc.fsm.phaseIndex === 3 && enc.fsm.state === "ACTIVE"); i += 1) {
      h.step(1, TAPE);
    }
    expect(enc.fsm.phaseIndex).toBe(3);
    expect(enc.fsm.enraged).toBe(true);
    const enraged = measure();
    expect(enraged.length).toBeGreaterThan(20);
    for (const d of enraged) {
      expect(d).toBeLessThanOrEqual(bossStepMetres(guardianRootbeast, true, 1) + 1e-9);
    }
    expect(Math.max(...enraged)).toBeCloseTo(bossStepMetres(guardianRootbeast, true, 1), 9);
    expect(Math.max(...enraged) / Math.max(...calm)).toBeCloseTo(ENRAGE_SPEED_MULT, 9);
  });

  it("stepBossMovement: an enraged boss moves ENRAGE_SPEED_MULT times a calm one from the same spot", () => {
    const rows = new Map<number, { x: number; z: number }>();
    const view: BossTransformView = {
      xzOf: (i, out) => {
        const r = rows.get(i);
        if (r === undefined) return false;
        out.x = r.x;
        out.z = r.z;
        return true;
      },
      moveTo: (i, x, z) => void rows.set(i, { x, z }),
      setFacing: () => {},
    };
    const walk = (enraged: boolean): number => {
      rows.set(1, { x: 0, z: 0 });
      const fsm: BossFsmState = createBossFsmState(guardianRootbeast, 1000);
      fsm.state = "ACTIVE";
      fsm.enraged = enraged;
      return stepBossMovement(view, 1, guardianRootbeast, fsm, 100, 0, 1);
    };
    const calm = walk(false);
    const enraged = walk(true);
    expect(calm).toBeGreaterThan(0);
    expect(enraged).toBeGreaterThan(calm);
    expect(enraged / calm).toBeCloseTo(ENRAGE_SPEED_MULT, 12);
  });

  it("stepBossMovement: holds during windup and active, and inside melee reach", () => {
    const rows = new Map<number, { x: number; z: number }>([[1, { x: 0, z: 0 }]]);
    const view: BossTransformView = {
      xzOf: (i, out) => {
        const r = rows.get(i);
        if (r === undefined) return false;
        out.x = r.x;
        out.z = r.z;
        return true;
      },
      moveTo: (i, x, z) => void rows.set(i, { x, z }),
      setFacing: () => {},
    };
    const fsm = createBossFsmState(guardianRootbeast, 1000);
    fsm.state = "ACTIVE";
    for (const phase of ["windup", "active"] as const) {
      fsm.movePhase = phase;
      expect(stepBossMovement(view, 1, guardianRootbeast, fsm, 100, 0, 1)).toBe(0);
    }
    fsm.movePhase = "none";
    // Inside the smallest move reach: nothing to close.
    expect(stepBossMovement(view, 1, guardianRootbeast, fsm, 1, 0, 1)).toBe(0);
    // Outside it: it moves.
    expect(stepBossMovement(view, 1, guardianRootbeast, fsm, 100, 0, 1)).toBeGreaterThan(0);
  });
});

/** Drain every queued damage instance, returning copies of what was enqueued. */
function drainDamage(h: SimHarness): { target: number; base: number; element: string }[] {
  const out: { target: number; base: number; element: string }[] = [];
  h.sim.world.queues.damage.drain((i: DamageInstance) => {
    out.push({ target: i.targetHandle as number, base: i.baseDamage, element: i.element });
  });
  return out;
}

describe("R-12.8 — the Guardian's slam zone", () => {
  const mechanic = guardianRootbeast.arenaMechanics[0]!;
  const windup = secondsToTicks(mechanic.windupS ?? 0);

  it("erupts for SLAM_ZONE_DAMAGE x the R-12.11 factor inside the radius, only after the wind-up", () => {
    const h = liveSim();
    atGate(h, 2);
    toActive(h);
    const enc = onlyEncounter(h);
    const world = h.sim.world;
    // Keep the boss from doing anything else this window.
    enc.fsm.movePhase = "recovery";
    enc.fsm.moveTicksLeft = 100_000;
    enc.fsm.moveTicksTotal = 100_000;
    world.progression.playerX = 10;
    world.progression.playerZ = 10;
    drainDamage(h);

    // One zone centred 3 m from the player (inside), one 9 m away (outside).
    raiseSlamZone(enc.arena, 13, 10, mechanic);
    raiseSlamZone(enc.arena, 19, 10, mechanic);

    const hits: { tick: number; target: number; base: number; element: string }[] = [];
    for (let t = 0; t < windup + 5; t += 1) {
      world.tick += 1;
      stepBossEncounters(h.sim, 1);
      for (const d of drainDamage(h)) hits.push({ tick: t + 1, ...d });
    }

    expect(hits.length, "exactly the inside zone hits").toBe(1);
    expect(hits[0]!.tick, "no damage before the wind-up has drained").toBe(windup);
    expect(hits[0]!.base).toBeCloseTo(SLAM_ZONE_DAMAGE * bossDamageMult(enc.difficulty), 9);
    expect(hits[0]!.element).toBe("Fire");
    expect(hits[0]!.target).toBe(enc.playerHandle);
    expect(enc.arena.hazards.length, "an erupted zone is consumed").toBe(0);
  });

  it("deals the bare rule damage at D = 1 and scales with the coefficient above it", () => {
    const h = liveSim();
    atGate(h, 2);
    const enc = onlyEncounter(h);
    const bossHandle = bossHandleOf(h);
    const zone = raiseSlamZone(enc.arena, 0, 0, mechanic);
    for (const d of [1, 2, 3.5]) {
      const probe = { ...enc, difficulty: d } as BossEncounter;
      drainDamage(h);
      expect(resolveEruption(h.sim, bossHandle, probe, zone, 0, 0)).toBe(true);
      const [hit] = drainDamage(h);
      expect(hit!.base).toBeCloseTo(SLAM_ZONE_DAMAGE * (1 + BOSS_DAMAGE_SCALE_COEF * (d - 1)), 9);
      if (d === 1) expect(hit!.base).toBe(SLAM_ZONE_DAMAGE);
      if (d > 1) expect(hit!.base).not.toBeCloseTo(SLAM_ZONE_DAMAGE * d, 3);
    }
    // The radius is inclusive and exact.
    drainDamage(h);
    expect(resolveEruption(h.sim, bossHandle, enc, zone, SLAM_ZONE_RADIUS_M, 0)).toBe(true);
    expect(resolveEruption(h.sim, bossHandle, enc, zone, SLAM_ZONE_RADIUS_M + 0.01, 0)).toBe(false);
  });

  it("a phase 2 entry raises its slam at the PLAYER's position, not the origin", () => {
    const h = liveSim();
    atGate(h, 2);
    toActive(h);
    const enc = onlyEncounter(h);
    h.sim.world.progression.playerX = 17;
    h.sim.world.progression.playerZ = -9;
    enc.fsm.health = enc.fsm.maxHealth * 0.5;
    h.step(1, TAPE);
    expect(enc.fsm.phaseIndex).toBe(2);
    const zones = enc.arena.hazards.filter((z) => z.kind === "slamZone");
    expect(zones.length).toBeGreaterThan(0);
    expect(zones[0]!.x).toBe(17);
    expect(zones[0]!.z).toBe(-9);
  });
});

describe("R-12.8 / R-12.12 — the final boss's rift", () => {
  it("emits RIFT_EMIT_COUNT adds each RIFT_SPAWN_INTERVAL_S and never between", () => {
    const h = liveSim();
    atGate(h, 3);
    expect(onlyEncounter(h).def.id).toBe(finalbossRootheart.id);
    toActive(h);
    const enc = onlyEncounter(h);
    // Keep the boss's own moves out of the ledger so only rift emissions move it.
    enc.fsm.movePhase = "recovery";
    enc.fsm.moveTicksLeft = 100_000;
    enc.fsm.moveTicksTotal = 100_000;

    const interval = secondsToTicks(RIFT_SPAWN_INTERVAL_S);
    expect(enc.arena.riftMechanic, "the phase-1 hook armed the rift").not.toBeNull();
    const grantedAt: number[] = [];
    let last = enc.summons.totalGranted;
    const armedLeft = enc.arena.riftTicksLeft;
    for (let t = 1; t <= armedLeft + interval + 2; t += 1) {
      h.step(1, TAPE);
      if (enc.summons.totalGranted !== last) {
        grantedAt.push(t);
        expect(enc.summons.totalGranted - last).toBeLessThanOrEqual(RIFT_EMIT_COUNT);
        last = enc.summons.totalGranted;
      }
    }
    expect(grantedAt.length, "two emissions in two intervals").toBe(2);
    expect(grantedAt[1]! - grantedAt[0]!, "one interval apart").toBe(interval);
  });

  it("places the adds on the ring around the boss, as the drain's requests", () => {
    const h = liveSim();
    atGate(h, 3);
    toActive(h);
    const enc = onlyEncounter(h);
    enc.fsm.movePhase = "recovery";
    enc.fsm.moveTicksLeft = 100_000;
    enc.fsm.moveTicksTotal = 100_000;
    const requests = h.sim.spawnScratch.requests;

    let seen = false;
    const last = enc.summons.totalGranted;
    for (let t = 0; t < secondsToTicks(RIFT_SPAWN_INTERVAL_S) + 5 && !seen; t += 1) {
      h.step(1, TAPE);
      if (enc.summons.totalGranted === last) continue;
      seen = true;
      const boss = bossXz(h);
      const granted = enc.summons.totalGranted - last;
      expect(granted).toBe(RIFT_EMIT_COUNT);
      for (let k = requests.count - granted; k < requests.count; k += 1) {
        expect(requests.archetypeIds[k]).toBe(finalbossRootheart.addsEnemyDefId);
        const r = Math.sqrt((requests.xs[k]! - boss.x) ** 2 + (requests.zs[k]! - boss.z) ** 2);
        expect(r).toBeCloseTo(BOSS_ADD_RING_M, 9);
      }
    }
    expect(seen, "no rift emission observed").toBe(true);
  });

  it("appendAddRequests writes at most the buffer's capacity", () => {
    const cap = 4;
    const buffer = {
      count: 2,
      archetypeIds: new Array<string>(cap).fill(""),
      xs: new Array<number>(cap).fill(0),
      ys: new Array<number>(cap).fill(0),
      zs: new Array<number>(cap).fill(0),
      costs: new Array<number>(cap).fill(0),
      promotions: new Array<number>(cap).fill(0),
      usedAnchor: new Array<boolean>(cap).fill(false),
      ds: new Array<number>(cap).fill(1),
    };
    expect(appendAddRequests(buffer, "basic_crawler", 5, 0, 0, 4, 1.5, 0)).toBe(2);
    expect(buffer.count).toBe(cap);
    expect(buffer.ds[3]).toBe(1.5);
  });
});

describe("R-12.3 — the phase thresholds fire once each, in order", () => {
  it("a crash to 20% walks 1 -> 2 -> 3 exactly once each, enraging on phase 3 only", () => {
    const h = liveSim();
    atGate(h, 2);
    toActive(h);
    const enc = onlyEncounter(h);
    const seq: number[] = [enc.fsm.phaseIndex];
    const enrageAt: number[] = [];
    let wasEnraged = false;
    enc.fsm.health = enc.fsm.maxHealth * 0.2;
    for (let i = 0; i < 600; i += 1) {
      h.step(1, TAPE);
      if (enc.fsm.phaseIndex !== seq[seq.length - 1]) seq.push(enc.fsm.phaseIndex);
      if (enc.fsm.enraged && !wasEnraged) {
        wasEnraged = true;
        enrageAt.push(enc.fsm.phaseIndex);
      }
    }
    expect(seq).toEqual([1, 2, 3]);
    expect(enrageAt).toEqual([3]);
  });
});

describe("R-12.11 — boss damage follows 1 + coef x (D - 1)", () => {
  it("equals 1 at D = 1, follows the 0.35 coefficient, and differs from the bare D", () => {
    expect(bossDamageMult(1)).toBe(1);
    expect(BOSS_DAMAGE_SCALE_COEF).toBe(0.35);
    for (const d of [1.25, 2, 4.5]) {
      expect(bossDamageMult(d)).toBeCloseTo(1 + 0.35 * (d - 1), 12);
      expect(bossDamageMult(d)).not.toBeCloseTo(d, 3);
    }
  });

  it("a coefficient of 1.0 reproduces the bare-D numbers", () => {
    for (const d of [1, 1.25, 2, 4.5]) expect(damageMultWith(d, 1)).toBeCloseTo(d, 12);
  });
});
