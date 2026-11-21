/**
 * `R-12.6` / `R-12.7` / `R-12.8` / `R-12.11` / `R-12.14` — what a boss move does.
 *
 * - every authored move names a record, and a record that can hurt has a shape (`06` §11.1);
 * - each shape hits inside it and misses outside it, both directions (arc, circle, line);
 * - a move's active frame enqueues one pipeline instance scaled by the R-12.11 factor, tagged
 *   with the record id so `DamageDealt` publishes, and a player who left the shape takes none;
 * - the boss turns to the player through the first half of a windup and holds the aim;
 * - in Survival the enrage clock fires after `SURVIVAL_BOSS_ENRAGE_AFTER_S` and not before,
 *   and never in Classic.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import {
  BOSS_DAMAGE_SCALE_COEF,
  BOSS_DEFS,
  BOSS_MOVE_EFFECTS,
  BOSS_SLAM_ZONE_ABILITY_ID,
  SLAM_ZONE_RADIUS_M,
  SURVIVAL_BOSS_ENRAGE_AFTER_S,
  bossMoveEffectFor,
  guardianRootbeast,
  validateBossCatalog,
  validateBossMoveRecords,
  type BossDef,
  type BossMoveEffectDef,
} from "@/content/bosses";
import {
  STUN_IMMUNITY_S,
  STUN_IMMUNITY_TICKS,
  playerStunTicks,
  setInvulnerable,
  type PlayerStore,
} from "@/sim/combat";
import { CONTROLLER_STUNNED } from "@/sim/player";
import { secondsToTicks } from "@/core/time";
import type { DamageInstance } from "@/sim/combat/damage-instance";
import {
  BOSS_MOVE_BEHAVIOURS,
  aimBossDuringWindup,
  bossEncountersFor,
  bossMoveDamage,
  bossStoreFor,
  createBossFsmState,
  raiseSlamZone,
  startBossEncounter,
  stepBoss,
  stepBossEncounters,
  resolveBossMove,
  type BossMoveContext,
  type BossTransformView,
} from "@/sim/boss";
import { playerHandleOf } from "@/sim/player";
import { healthStoreFor } from "@/sim/systems/health-system";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const R = PLAYER_CAPSULE_RADIUS_M;

function ctx(over: Partial<BossMoveContext>): BossMoveContext {
  return { bossX: 0, bossZ: 0, facingX: 1, facingZ: 0, playerX: 0, playerZ: 0, ...over };
}

function effectOf(id: string): BossMoveEffectDef {
  const effect = bossMoveEffectFor(id);
  expect(effect, `record ${id}`).toBeDefined();
  return effect!;
}

describe("R-12.6 / 06 §10.1 — every authored move names a record", () => {
  it("every abilityRef of every phase of every boss resolves, and the catalogue validates", () => {
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          expect(bossMoveEffectFor(move.abilityRef), `${def.id}/${move.id}`).toBeDefined();
        }
      }
    }
    const sources = BOSS_DEFS.map((def) => ({ file: `content/bosses/${def.id}.ts`, def }));
    expect(validateBossCatalog(sources)).toEqual([]);
  });

  it("rejects a move whose abilityRef has no record, naming the file, field and rule (negative)", () => {
    const phase = guardianRootbeast.phases[0]!;
    const ghost = { ...phase.moves[0]!, abilityRef: "no_such_record" as never };
    const bad: BossDef = { ...guardianRootbeast, phases: [{ ...phase, moves: [ghost] }] };
    const issues = validateBossMoveRecords("content/bosses/__bad__.ts", bad);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.file).toBe("content/bosses/__bad__.ts");
    expect(issues[0]!.field).toBe("phases[0].moves[0].abilityRef");
    expect(issues[0]!.ruleId).toBe("R-12.6");
  });

  it("rejects a shapeless record carried by a move with neither hazard nor summon pack (negative)", () => {
    const phase = guardianRootbeast.phases[0]!;
    const slam = phase.moves.find((m) => m.id === "rb_slam")!;
    const { spawnsHazard: _dropped, ...bare } = slam;
    void _dropped;
    const bad: BossDef = { ...guardianRootbeast, phases: [{ ...phase, moves: [bare] }] };
    expect(validateBossMoveRecords("x.ts", bad).map((i) => i.field)).toEqual([
      "phases[0].moves[0].abilityRef",
    ]);
  });

  it("rejects a hazard hook naming a mechanic the record does not host (R-12.8)", () => {
    const phase = guardianRootbeast.phases[0]!;
    const bad: BossDef = {
      ...guardianRootbeast,
      arenaMechanics: [],
      phases: [phase],
    };
    const fields = validateBossCatalog([{ file: "x.ts", def: bad }])
      .filter((i) => i.ruleId === "R-12.8")
      .map((i) => i.field);
    expect(fields).toContain("phases[0].moves[1].spawnsHazard");
  });

  it("every hazard hook of the authored bosses names a hosted mechanic (R-12.8)", () => {
    for (const def of BOSS_DEFS) {
      const hosted = def.arenaMechanics.map((m) => m.kind);
      for (const phase of def.phases) {
        for (const hook of phase.onEnterHazards ?? []) expect(hosted).toContain(hook.kind);
        for (const move of phase.moves) {
          if (move.spawnsHazard !== undefined) expect(hosted).toContain(move.spawnsHazard.kind);
        }
      }
    }
  });

  it("every slamZone hook of the authored bosses declares R-12.8's radius itself (R-12.8)", () => {
    let hooks = 0;
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const hook of phase.onEnterHazards ?? []) {
          if (hook.kind !== "slamZone") continue;
          hooks += 1;
          expect(hook.radiusM, `${def.id} phase hook`).toBe(SLAM_ZONE_RADIUS_M);
        }
      }
    }
    expect(hooks).toBeGreaterThan(0);
  });

  it("no non-heavy move can take more than the heavy fraction of a 100 HP player at D = 4.5 (06 §10.4)", () => {
    const d = 4.5;
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          const effect = effectOf(move.abilityRef);
          const hit = bossMoveDamage(effect, def.baseDamage, d);
          if (!move.heavy) expect(hit, `${def.id}/${move.id}`).toBeLessThan(25);
        }
      }
    }
  });
});

describe("R-12.14 — the shapes", () => {
  const arc = (id: string): BossMoveEffectDef => effectOf(id);
  const hits = (id: string, c: BossMoveContext): boolean => {
    const effect = effectOf(id);
    return BOSS_MOVE_BEHAVIOURS.get(effect.kind)!(effect, c);
  };

  it("R-12.14: an arc hits inside its reach and half angle, and misses beyond either (both directions)", () => {
    const swipe = arc("rootbeast_swipe");
    expect(swipe.kind).toBe("arc");
    const reach = swipe.reachM + R;
    // Straight ahead, inside the reach.
    expect(hits("rootbeast_swipe", ctx({ playerX: reach - 0.05 }))).toBe(true);
    // Straight ahead, just beyond the reach.
    expect(hits("rootbeast_swipe", ctx({ playerX: reach + 0.05 }))).toBe(false);
    // Behind the boss, inside the reach.
    expect(hits("rootbeast_swipe", ctx({ playerX: -2 }))).toBe(false);
    // 120 degrees: half angle 60. 50 degrees off the facing hits, 70 degrees off misses.
    const at = (deg: number): Partial<BossMoveContext> => {
      const rad = (deg * Math.PI) / 180;
      return { playerX: 3 * Math.cos(rad), playerZ: 3 * Math.sin(rad) };
    };
    expect(hits("rootbeast_swipe", ctx(at(50)))).toBe(true);
    expect(hits("rootbeast_swipe", ctx(at(70)))).toBe(false);
    expect(hits("rootbeast_swipe", ctx(at(-50)))).toBe(true);
    expect(hits("rootbeast_swipe", ctx(at(-70)))).toBe(false);
  });

  it("a wider arc (140 degrees) hits at 65 degrees where the 120 degree arc misses", () => {
    const rad = (65 * Math.PI) / 180;
    const c = ctx({ playerX: 3 * Math.cos(rad), playerZ: 3 * Math.sin(rad) });
    expect(hits("rootheart_cleave", c)).toBe(true);
    expect(hits("rootbeast_swipe", c)).toBe(false);
  });

  it("a circle hits all around inside its radius and nowhere outside it", () => {
    const quake = effectOf("rootbeast_rootquake");
    const reach = quake.reachM + R;
    for (const [x, z] of [
      [reach - 0.05, 0],
      [-(reach - 0.05), 0],
      [0, reach - 0.05],
      [0, -(reach - 0.05)],
    ] as const) {
      expect(hits("rootbeast_rootquake", ctx({ playerX: x, playerZ: z }))).toBe(true);
    }
    for (const [x, z] of [
      [reach + 0.05, 0],
      [-(reach + 0.05), 0],
      [0, reach + 0.05],
      [0, -(reach + 0.05)],
    ] as const) {
      expect(hits("rootbeast_rootquake", ctx({ playerX: x, playerZ: z }))).toBe(false);
    }
  });

  it("a line hits along its length within its width, not beside, behind or beyond it", () => {
    const lash = effectOf("rootheart_lash");
    expect(lash.kind).toBe("line");
    const half = lash.widthM / 2 + R;
    expect(hits("rootheart_lash", ctx({ playerX: 6, playerZ: half - 0.05 }))).toBe(true);
    expect(hits("rootheart_lash", ctx({ playerX: 6, playerZ: -(half - 0.05) }))).toBe(true);
    expect(hits("rootheart_lash", ctx({ playerX: 6, playerZ: half + 0.05 }))).toBe(false);
    expect(hits("rootheart_lash", ctx({ playerX: -1, playerZ: 0 }))).toBe(false);
    expect(hits("rootheart_lash", ctx({ playerX: lash.reachM + R + 0.05, playerZ: 0 }))).toBe(
      false,
    );
    expect(hits("rootheart_lash", ctx({ playerX: lash.reachM + R - 0.05, playerZ: 0 }))).toBe(true);
  });

  it("a shapeless move hits nothing; every record's kind has a behaviour", () => {
    expect(hits("rootbeast_slam", ctx({}))).toBe(false);
    expect(hits("boss_summon_pack", ctx({}))).toBe(false);
    for (const effect of BOSS_MOVE_EFFECTS) {
      expect(BOSS_MOVE_BEHAVIOURS.has(effect.kind), effect.id).toBe(true);
    }
  });
});

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

function liveSim(mode: "classic" | "survival" = "classic"): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode,
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  return h;
}

function atGate(h: SimHarness): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
  stage.state = "GATE_ENCOUNTER";
  h.step(1, TAPE);
}

interface Captured {
  readonly base: number;
  readonly abilityId: string | null;
  readonly element: string;
  readonly crit: boolean;
  readonly source: number;
  readonly target: number;
}

/** Record every damage instance enqueued while `run` executes. */
function capture(h: SimHarness, run: () => void): Captured[] {
  const queue = h.sim.world.queues.damage;
  const original = queue.enqueue.bind(queue);
  const out: Captured[] = [];
  queue.enqueue = (instance: DamageInstance): void => {
    out.push({
      base: instance.baseDamage,
      abilityId: instance.abilityId,
      element: instance.element,
      crit: instance.critEligible,
      source: instance.sourceHandle as number,
      target: instance.targetHandle as number,
    });
    original(instance);
  };
  try {
    run();
  } finally {
    queue.enqueue = original;
  }
  return out;
}

function bossSlot(h: SimHarness): { handle: EntityHandle; slot: number } {
  const store = bossStoreFor(h.sim.world);
  for (const index of store.slots()) {
    const handle = store.entryAt(index)!.handle;
    return { handle, slot: idx(handle) };
  }
  throw new Error("no boss bound");
}

describe("R-12.14 — a move's active frame goes through the damage pipeline", () => {
  function setup(d: number) {
    const h = liveSim();
    atGate(h);
    h.step(200, TAPE);
    const enc = bossEncountersFor(h.sim.world)[0]!;
    expect(enc.fsm.state).toBe("ACTIVE");
    // The scheduler stays out of the way: the boss is mid-recovery for good.
    enc.fsm.movePhase = "recovery";
    enc.fsm.moveTicksLeft = 1_000_000;
    enc.fsm.moveTicksTotal = 1_000_000;
    (enc as { difficulty: number }).difficulty = d;
    const { handle, slot } = bossSlot(h);
    const transform = h.sim.world.stores.byName.get("Transform") as BossTransformView & {
      place(i: number, p: { x: number; z: number }, rotY: number): void;
    };
    transform.place(slot, { x: 0, z: 0 }, 0);
    transform.setFacing(slot, 1, 0);
    const player = playerHandleOf(h.sim.world)!;
    return { h, enc, handle, player };
  }

  it("R-12.14: a hit enqueues damageFrac x baseDamage x the R-12.11 factor, tagged with the record id", () => {
    for (const d of [1, 4.5, 8]) {
      const { h, enc, handle, player } = setup(d);
      h.sim.world.progression.playerX = 2;
      h.sim.world.progression.playerZ = 0;
      const got = capture(h, () => {
        expect(resolveBossMove(h.sim, enc, handle, "rootbeast_swipe", false)).toBe(true);
      });
      expect(got).toHaveLength(1);
      const swipe = effectOf("rootbeast_swipe");
      const factor = 1 + BOSS_DAMAGE_SCALE_COEF * (d - 1);
      expect(got[0]!.base).toBeCloseTo(swipe.damageFrac * guardianRootbeast.baseDamage * factor, 9);
      expect(got[0]!.abilityId).toBe("rootbeast_swipe");
      expect(got[0]!.element).toBe(swipe.element);
      expect(got[0]!.crit).toBe(false);
      expect(got[0]!.source).toBe(handle as number);
      expect(got[0]!.target).toBe(player as number);
    }
  });

  it("the player's health falls and DamageDealt publishes the record id once the tick runs", () => {
    const { h, enc, handle, player } = setup(4.5);
    h.sim.world.progression.playerX = 2;
    h.sim.world.progression.playerZ = 0;
    const record = healthStoreFor(h.sim.world).peek(player)!;
    const before = record.health;
    h.drainEvents();
    resolveBossMove(h.sim, enc, handle, "rootbeast_swipe", false);
    h.step(1, TAPE);
    expect(record.health).toBeLessThan(before);
    const dealt = h.drainEvents().filter((e) => e.kind === "DamageDealt") as unknown as {
      abilityId: string;
      amount: number;
    }[];
    const swipe = dealt.filter((e) => e.abilityId === "rootbeast_swipe");
    expect(swipe).toHaveLength(1);
    expect(swipe[0]!.amount).toBeGreaterThan(0);
    expect(swipe[0]!.amount).toBeCloseTo(before - record.health, 6);
  });

  it("a player outside the shape takes nothing (dodge), and a dash i-frame blocks the hit", () => {
    const { h, enc, handle, player } = setup(4.5);
    h.sim.world.progression.playerX = 9;
    h.sim.world.progression.playerZ = 0;
    const record = healthStoreFor(h.sim.world).peek(player)!;
    const before = record.health;
    const missed = capture(h, () => {
      expect(resolveBossMove(h.sim, enc, handle, "rootbeast_swipe", false)).toBe(false);
    });
    expect(missed).toHaveLength(0);
    h.step(1, TAPE);
    expect(record.health).toBe(before);

    h.sim.world.progression.playerX = 2;
    setInvulnerable(record, h.sim.world.tick + 100);
    resolveBossMove(h.sim, enc, handle, "rootbeast_swipe", false);
    h.step(1, TAPE);
    expect(record.health, "an invulnerable player is not hurt").toBe(before);
  });

  it("a slamZone eruption deals its damage as boss_slam_zone, so DamageDealt publishes", () => {
    const { h, enc, player } = setup(4.5);
    const mechanic = guardianRootbeast.arenaMechanics[0]!;
    h.sim.world.progression.playerX = 20;
    h.sim.world.progression.playerZ = 20;
    raiseSlamZone(enc.arena, 20, 20, mechanic);
    const record = healthStoreFor(h.sim.world).peek(player)!;
    const before = record.health;
    h.drainEvents();
    const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
    let maxStun = 0;
    const got = capture(h, () => {
      for (let i = 0; i < 120; i += 1) {
        h.step(1, TAPE);
        maxStun = Math.max(maxStun, players.getField(idx(player), "stunTicksLeft") ?? 0);
      }
    });
    expect(got.some((c) => c.abilityId === (BOSS_SLAM_ZONE_ABILITY_ID as string))).toBe(true);
    expect(record.health).toBeLessThan(before);
    expect(maxStun, "R-8.12: a slamZone eruption never stuns, on any tick").toBe(0);
    const ids = (
      h.drainEvents().filter((e) => e.kind === "DamageDealt") as unknown as { abilityId: string }[]
    ).map((e) => e.abilityId);
    expect(ids).toContain(BOSS_SLAM_ZONE_ABILITY_ID as string);
  });

  it("the scheduler resolves a move on its active frame: a stationary player in reach is hurt", () => {
    const h = liveSim();
    atGate(h);
    h.step(200, TAPE);
    const enc = bossEncountersFor(h.sim.world)[0]!;
    const { slot } = bossSlot(h);
    const transform = h.sim.world.stores.byName.get("Transform") as BossTransformView & {
      place(i: number, p: { x: number; z: number }, rotY: number): void;
    };
    transform.place(slot, { x: 0, z: 0 }, 0);
    h.sim.world.progression.playerX = 2.5;
    h.sim.world.progression.playerZ = 0;
    const hurt = capture(h, () => h.step(600, TAPE)).filter(
      (c) => c.abilityId === "rootbeast_swipe",
    );
    expect(enc.fsm.selectedMoves.length).toBeGreaterThan(0);
    expect(hurt.length, "no swipe reached a player standing in its reach").toBeGreaterThan(0);
  });
  describe("R-8.9 / R-3.11 — a boss move hit stuns the player", () => {
    function stunLeft(h: SimHarness, player: EntityHandle): number {
      const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
      return players.getField(idx(player), "stunTicksLeft")!;
    }
    function immunityLeft(h: SimHarness, player: EntityHandle): number {
      const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
      return players.getField(idx(player), "stunImmunityTicksLeft")!;
    }
    function stunnedFlag(h: SimHarness, player: EntityHandle): boolean {
      const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
      return ((players.getField(idx(player), "controllerState") ?? 0) & CONTROLLER_STUNNED) !== 0;
    }
    /** Walk along +x every tick: screen-left at aim yaw 0 (R-3.3). */
    const WALK = {
      at: (seq: number): InputFrame => ({
        move: { x: -1, y: 0 },
        aimYaw: 0,
        aimPitch: 0,
        buttons: 0,
        pressed: 0,
        seq,
      }),
    };

    it("a hit stuns for STUN_BASE_DURATION_S; the stun blocks walking, then ends", () => {
      const { h, enc, handle, player } = setup(1);
      h.sim.world.progression.playerX = 2;
      h.sim.world.progression.playerZ = 0;
      expect(resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true)).toBe(true);
      const ticks = secondsToTicks(0.6);
      expect(stunLeft(h, player)).toBe(ticks);

      const startX = h.sim.world.progression.playerX;
      h.step(ticks, WALK);
      expect(stunLeft(h, player)).toBe(0);
      expect(stunnedFlag(h, player)).toBe(true);
      expect(h.sim.world.progression.playerX, "no walking while stunned").toBe(startX);
      h.step(10, WALK);
      expect(stunnedFlag(h, player)).toBe(false);
      expect(h.sim.world.progression.playerX).toBeGreaterThan(startX);
    });

    it("a new stun takes the longer remaining duration, never a sum", () => {
      const { h, enc, handle, player } = setup(1);
      h.sim.world.progression.playerX = 2;
      const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
      players.applyStun(idx(player), 100);
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player)).toBe(100);
      players.applyStun(idx(player), 1);
      expect(stunLeft(h, player)).toBe(100);
    });

    it("a miss or a dash i-frame window applies no stun", () => {
      const { h, enc, handle, player } = setup(1);
      h.sim.world.progression.playerX = 9;
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player)).toBe(0);
      h.sim.world.progression.playerX = 2;
      setInvulnerable(healthStoreFor(h.sim.world).peek(player)!, h.sim.world.tick + 100);
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player)).toBe(0);
    });

    it("the i-frame test uses the tick the hit resolves: stun and damage land together", () => {
      // A window ending at T+1 covers the cast tick T only; the hit resolves at T+1 and lands.
      const { h, enc, handle, player } = setup(1);
      h.sim.world.progression.playerX = 2;
      const record = healthStoreFor(h.sim.world).peek(player)!;
      setInvulnerable(record, h.sim.world.tick + 1);
      const before = record.health + record.shield;
      expect(resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true)).toBe(true);
      expect(stunLeft(h, player), "stun lands with the damage").toBe(secondsToTicks(0.6));
      h.step(1);
      expect(record.health + record.shield, "the hit lands at T+1").toBeLessThan(before);

      // A window ending at T+2 covers the resolving tick: neither the stun nor the damage lands.
      const second = setup(1);
      second.h.sim.world.progression.playerX = 2;
      const covered = healthStoreFor(second.h.sim.world).peek(second.player)!;
      setInvulnerable(covered, second.h.sim.world.tick + 2);
      const hp = covered.health + covered.shield;
      resolveBossMove(second.h.sim, second.enc, second.handle, "rootbeast_rootquake", true);
      expect(stunLeft(second.h, second.player)).toBe(0);
      second.h.step(1);
      expect(covered.health + covered.shield).toBe(hp);
    });

    it("R-8.12: a light move hit deals damage and never stuns; a heavy move hit stuns for 0.6 s", () => {
      const light = setup(1);
      light.h.sim.world.progression.playerX = 2;
      const record = healthStoreFor(light.h.sim.world).peek(light.player)!;
      const before = record.health + record.shield;
      expect(resolveBossMove(light.h.sim, light.enc, light.handle, "rootbeast_swipe", false)).toBe(
        true,
      );
      expect(stunLeft(light.h, light.player), "a light hit applies no stun").toBe(0);
      light.h.step(1);
      expect(record.health + record.shield, "the light hit still damages").toBeLessThan(before);

      const heavy = setup(1);
      heavy.h.sim.world.progression.playerX = 2;
      expect(
        resolveBossMove(heavy.h.sim, heavy.enc, heavy.handle, "rootbeast_rootquake", true),
      ).toBe(true);
      expect(stunLeft(heavy.h, heavy.player)).toBe(playerStunTicks(0));
      expect(playerStunTicks(0)).toBe(36);
    });

    it("R-8.12: the scheduler's live swipe never stuns a player in reach, and its live rootquake does", () => {
      const h = liveSim();
      atGate(h);
      h.step(200, TAPE);
      const enc = bossEncountersFor(h.sim.world)[0]!;
      const { slot } = bossSlot(h);
      const transform = h.sim.world.stores.byName.get("Transform") as BossTransformView & {
        place(i: number, p: { x: number; z: number }, rotY: number): void;
      };
      const player = playerHandleOf(h.sim.world)!;
      const record = healthStoreFor(h.sim.world).peek(player)!;
      const queue = h.sim.world.queues.damage;
      const original = queue.enqueue.bind(queue);
      const hits: string[] = [];
      queue.enqueue = (instance: DamageInstance): void => {
        hits.push(instance.abilityId as string);
        original(instance);
      };
      // The player stands in reach of a boss that stays put; health is topped up every tick.
      const tick = (): number => {
        record.health = record.maxHealth;
        transform.place(slot, { x: 0, z: 0 }, 0);
        transform.setFacing(slot, 1, 0);
        h.sim.world.progression.playerX = 2.5;
        h.sim.world.progression.playerZ = 0;
        h.step(1, TAPE);
        return stunLeft(h, player);
      };
      try {
        // Phase 1 has the light swipe (and a shapeless slam): hits land, no stun ever does.
        let stunnedTicks = 0;
        for (let i = 0; i < 1800; i += 1) stunnedTicks += tick() > 0 ? 1 : 0;
        expect(
          hits.filter((id) => id === "rootbeast_swipe").length,
          "swipes landed",
        ).toBeGreaterThan(0);
        expect(hits).not.toContain("rootbeast_rootquake");
        expect(stunnedTicks, "a live light move never stuns").toBe(0);

        // Phase 3 adds the heavy rootquake: its hit stuns.
        enc.fsm.health = enc.fsm.maxHealth * 0.2;
        for (
          let i = 0;
          i < 600 && !(enc.fsm.phaseIndex === 2 && enc.fsm.state === "ACTIVE");
          i += 1
        ) {
          tick();
        }
        expect(enc.fsm.phaseIndex).toBe(2);
        let longest = 0;
        for (let i = 0; i < 1800; i += 1) longest = Math.max(longest, tick());
        expect(hits, "the rootquake landed").toContain("rootbeast_rootquake");
        expect(longest, "a live heavy move stuns").toBeGreaterThan(0);
      } finally {
        queue.enqueue = original;
      }
    });

    it("R-8.12: a heavy hit scales with the player's resist (resist 0.5 gives 18 ticks)", () => {
      const { h, enc, handle, player } = setup(1);
      h.sim.world.progression.playerX = 2;
      h.sim.world.progression.modifiers.push({
        id: 1,
        sourceKind: "runUpgrade",
        sourceId: "test_resist",
        stat: "statusResist",
        op: "pctAdd",
        value: 0.5,
      });
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player)).toBe(18);
    });

    it("R-8.12: no stun lands inside the immunity window after a stun ends, and one lands after it", () => {
      const { h, enc, handle, player } = setup(1);
      h.sim.world.progression.playerX = 2;
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player)).toBe(36);
      h.step(36);
      expect(stunLeft(h, player)).toBe(0);
      expect(immunityLeft(h, player), "the window starts when the stun ends").toBe(
        STUN_IMMUNITY_TICKS,
      );
      // Control: the same hit one tick after the stun ended is dropped.
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player), "inside the window").toBe(0);
      // The window runs out, then the same hit stuns again.
      h.step(STUN_IMMUNITY_TICKS - 1);
      expect(immunityLeft(h, player)).toBe(1);
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player), "one tick before it ends").toBe(0);
      h.step(1);
      expect(immunityLeft(h, player)).toBe(0);
      resolveBossMove(h.sim, enc, handle, "rootbeast_rootquake", true);
      expect(stunLeft(h, player), "after the window").toBe(36);
    });

    it("R-8.12: STUN_IMMUNITY_S is 1.5 s", () => {
      expect(STUN_IMMUNITY_S).toBe(1.5);
      expect(STUN_IMMUNITY_TICKS).toBe(secondsToTicks(1.5));
    });

    it("R-3.11: the duration scales by (1 - playerStatusResist), the resist clamped to [0, 0.9]", () => {
      expect(playerStunTicks(0)).toBe(secondsToTicks(0.6));
      expect(playerStunTicks(0.5)).toBe(secondsToTicks(0.3));
      expect(playerStunTicks(2)).toBe(secondsToTicks(0.6 * (1 - 0.9)));
      expect(playerStunTicks(-1)).toBe(secondsToTicks(0.6));
    });
  });
});

describe("R-12.14 — the boss faces the player through the first half of a windup", () => {
  function view() {
    const pos = { x: 0, z: 0 };
    const facing = { x: 0, z: 0 };
    const transform: BossTransformView = {
      xzOf: (_i, out) => {
        out.x = pos.x;
        out.z = pos.z;
        return true;
      },
      moveTo: () => {},
      setFacing: (_i, fx, fz) => {
        facing.x = fx;
        facing.z = fz;
      },
    };
    return { transform, facing };
  }

  it("tracks the player early in the windup and holds the aim late in it (control)", () => {
    const { transform, facing } = view();
    const fsm = createBossFsmState(guardianRootbeast, 1000);
    fsm.state = "ACTIVE";
    fsm.movePhase = "windup";
    fsm.moveTicksTotal = 100;

    fsm.moveTicksLeft = 80;
    aimBossDuringWindup(transform, 1, fsm, 0, 10);
    expect(facing).toEqual({ x: 0, z: 1 });

    fsm.moveTicksLeft = 40;
    aimBossDuringWindup(transform, 1, fsm, 10, 0);
    expect(facing, "the aim holds in the second half").toEqual({ x: 0, z: 1 });

    fsm.movePhase = "recovery";
    fsm.moveTicksLeft = 90;
    aimBossDuringWindup(transform, 1, fsm, 10, 0);
    expect(facing, "no aiming outside a windup").toEqual({ x: 0, z: 1 });
  });
});

describe("R-12.7 — the Survival enrage clock", () => {
  function activeFsm() {
    const fsm = createBossFsmState(guardianRootbeast, 1000);
    fsm.state = "ACTIVE";
    return fsm;
  }
  const world = (survivalElapsedS?: number) => ({
    tick: 0,
    triggerFired: true,
    distanceToPlayer: 10,
    playerAlive: true,
    reduceMotion: false,
    runTimeS: 0,
    ...(survivalElapsedS === undefined ? {} : { survivalElapsedS }),
  });

  it("enrages once the encounter has been ACTIVE for SURVIVAL_BOSS_ENRAGE_AFTER_S, not before", () => {
    const early = activeFsm();
    expect(stepBoss(early, world(SURVIVAL_BOSS_ENRAGE_AFTER_S - 0.01), 1).enragedNow).toBe(false);
    expect(early.enraged).toBe(false);

    const due = activeFsm();
    const result = stepBoss(due, world(SURVIVAL_BOSS_ENRAGE_AFTER_S), 1);
    expect(result.enragedNow).toBe(true);
    expect(due.enraged).toBe(true);
    // Monotonic: it is not raised twice.
    expect(stepBoss(due, world(SURVIVAL_BOSS_ENRAGE_AFTER_S + 5), 1).enragedNow).toBe(false);
    expect(due.enraged).toBe(true);
  });

  it("never enrages in Classic, where the clock is absent (control)", () => {
    const fsm = activeFsm();
    for (let i = 0; i < 5; i += 1) stepBoss(fsm, world(), 1);
    expect(fsm.enraged).toBe(false);
  });

  it("a Survival encounter enrages SURVIVAL_BOSS_ENRAGE_AFTER_S seconds after it turned ACTIVE; Classic never does", () => {
    for (const mode of ["survival", "classic"] as const) {
      const h = liveSim(mode);
      h.step(1, TAPE);
      const world = h.sim.world;
      const enc = startBossEncounter(world, guardianRootbeast, 1, 1, world.handles.alloc());
      for (let i = 0; i < 200; i += 1) stepBossEncounters(h.sim, 1);
      expect(enc.fsm.state).toBe("ACTIVE");
      expect(enc.activeSinceS).not.toBeNull();
      // Keep the boss out of phase 3 and the player alive; only the clock varies.
      enc.fsm.health = enc.fsm.maxHealth;
      const run = h.sim.world.run;
      run.runTimeS = enc.activeSinceS! + SURVIVAL_BOSS_ENRAGE_AFTER_S - 1;
      stepBossEncounters(h.sim, 1);
      expect(enc.fsm.enraged, `${mode}: before the clock`).toBe(false);
      run.runTimeS = enc.activeSinceS! + SURVIVAL_BOSS_ENRAGE_AFTER_S + 1;
      stepBossEncounters(h.sim, 1);
      expect(enc.fsm.enraged, `${mode}: after the clock`).toBe(mode === "survival");
    }
  });
});
