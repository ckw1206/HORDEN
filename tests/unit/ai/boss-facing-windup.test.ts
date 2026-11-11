/**
 * `R-12.14`, `R-11.8`: a boss’s facing is owned by the boss aim path.
 * `aimBossDuringWindup` turns the boss through the first half of a wind-up
 * (`moveTicksLeft * 2 > moveTicksTotal`) and holds its aim through the second
 * half, and `stepBossMovement` mirrors the walk direction — both write the
 * `facingX`/`facingZ` columns on the `Transform` row and never the yaw column:
 * the sim leaves `rotY` unwritten for enemies, whose mesh heading the renderer
 * derives from the published movement delta (`R-2.12`). A boss carries no AI
 * record (`enemy-ai-registry`), so the per-tick intent facing that drives
 * ordinary enemies never reaches the boss row either.
 *
 * The wind-up cases drive the real `aimBossDuringWindup` against a real
 * `TransformStore`; the isolation case runs the full simulation at a live gate
 * and contrasts the boss row with a crawler's row in the same run.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { guardianRootbeast } from "@/content/bosses";
import { setInvulnerable, TransformStore } from "@/sim/combat";
import {
  aimBossDuringWindup,
  bossEncountersFor,
  bossStoreFor,
  createBossFsmState,
  stepBossMovement,
  type BossEncounter,
  type BossFsmState,
  type BossTransformView,
} from "@/sim/boss";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { ENEMY_DETECT_RADIUS_M } from "@/sim/ai/enemy-ai-core";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";

function frame(seq: number): InputFrame {
  return {
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  };
}
const TAPE = { at: frame };

function transformStore(h: SimHarness): BossTransformView {
  return h.sim.world.stores.byName.get("Transform") as unknown as BossTransformView;
}

function yawRow(h: SimHarness, handle: EntityHandle): Record<string, number> {
  const row = (
    transformStore(h) as unknown as {
      get(index: number): Record<string, number> | undefined;
    }
  ).get(idx(handle));
  if (row === undefined) throw new Error(`entity ${idx(handle)} carries no Transform row`);
  return row;
}

/** The facing mirror written by `stepBossMovement` / `aimBossDuringWindup`. */
function facingOf(h: SimHarness, handle: EntityHandle): { x: number; z: number } {
  const row = yawRow(h, handle);
  return { x: row["facingX"] ?? 0, z: row["facingZ"] ?? 0 };
}

function dotUnit(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const len = Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z);
  return len === 0 ? 0 : (a.x * b.x + a.z * b.z) / len;
}

function placePlayer(h: SimHarness, at: { x: number; z: number }): void {
  h.sim.world.progression.playerX = at.x;
  h.sim.world.progression.playerZ = at.z;
}

/** A live Classic sim with an invulnerable player, standing still. */
function liveSim(seed: number): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const player = playerHandleOf(h.sim.world);
  if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
  return h;
}

function atGate(h: SimHarness): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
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

/** Drive to `ACTIVE` (the intro runs `BOSS_INTRO_S`). */
function toActive(h: SimHarness): void {
  h.step(200, TAPE);
  expect(onlyEncounter(h).fsm.state).toBe("ACTIVE");
}

function bossXz(h: SimHarness): { x: number; z: number } {
  const out = { x: 0, z: 0 };
  expect(transformStore(h).xzOf(idx(bossHandleOf(h)), out)).toBe(true);
  return out;
}

/** Realise one crawler near `at` on the production spawn path. */
function spawnCrawler(h: SimHarness, at: { x: number; z: number }): EntityHandle {
  const records = h.sim.world.enemyAi.records;
  const occupied: boolean[] = [];
  for (let slot = 0; slot < records.length; slot += 1) occupied[slot] = records[slot] !== undefined;

  const requests = createSpawnRequestBuffer();
  requests.archetypeIds[0] = "basic_crawler" as EnemyDefId;
  requests.xs[0] = at.x;
  requests.zs[0] = at.z;
  requests.ds[0] = 1;
  requests.count = 1;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);

  for (let slot = 0; slot < records.length; slot += 1) {
    const record = records[slot];
    if (record !== undefined && occupied[slot] !== true) return record.handle;
  }
  throw new Error("the spawn drain realised an enemy with no AI record");
}

describe("R-12.14 the boss aim path owns boss facing", () => {
  /** A wind-up FSM on an ACTIVE boss, `left` ticks from a `total`-tick wind-up. */
  function windupFsm(left: number, total: number): BossFsmState {
    const fsm = createBossFsmState(guardianRootbeast, 1000);
    fsm.state = "ACTIVE";
    fsm.movePhase = "windup";
    fsm.moveTicksLeft = left;
    fsm.moveTicksTotal = total;
    return fsm;
  }

  it("tracks the moved player through the first half of a wind-up", () => {
    const store = new TransformStore();
    store.place(7, { x: 0, z: 0 }, 0);
    const view = store as unknown as BossTransformView;

    const aim = (fsm: BossFsmState, at: { x: number; z: number }): { x: number; z: number } => {
      aimBossDuringWindup(view, 7, fsm, at.x, at.z);
      const row = (view as unknown as { get(index: number): Record<string, number> }).get(7);
      return { x: row["facingX"] ?? 0, z: row["facingZ"] ?? 0 };
    };

    const first = aim(windupFsm(8, 10), { x: 5, z: 5 });
    expect(dotUnit(first, { x: 5, z: 5 }), "the aim tracks the player").toBeGreaterThan(0.99);

    // The player steps to the other side; the first half is still open, so the
    // aim follows. The old facing is a near-reversal of the new one, so holding
    // it would fail the second assertion rather than pass by accident.
    const fsm = windupFsm(6, 10);
    const second = aim(fsm, { x: -5, z: -4 });
    expect(dotUnit(second, { x: -5, z: -4 }), "the aim follows the moved player").toBeGreaterThan(
      0.99,
    );
    expect(
      dotUnit(first, second),
      "and the two aims point in near-opposite directions",
    ).toBeLessThan(-0.9);
  });

  it("holds the locked aim through the second half of a wind-up", () => {
    const store = new TransformStore();
    store.place(7, { x: 0, z: 0 }, 0);
    const view = store as unknown as BossTransformView;

    aimBossDuringWindup(view, 7, windupFsm(8, 10), 5, 5);
    const rowBefore = (view as unknown as { get(index: number): Record<string, number> }).get(7);
    const locked = { x: rowBefore["facingX"] ?? 0, z: rowBefore["facingZ"] ?? 0 };
    expect(dotUnit(locked, { x: 5, z: 5 }), "the aim was established").toBeGreaterThan(0.99);

    // Second half: the counter is at or below half, so the aim is committed.
    aimBossDuringWindup(view, 7, windupFsm(5, 10), -5, -5);
    aimBossDuringWindup(view, 7, windupFsm(1, 10), -5, -5);
    const rowAfter = (view as unknown as { get(index: number): Record<string, number> }).get(7);
    expect(rowAfter["facingX"], "a late step does not move the aim").toBe(locked.x);
    expect(rowAfter["facingZ"], "a late step does not move the aim").toBe(locked.z);
    expect(
      dotUnit(locked, { x: -5, z: -5 }),
      "the new target is behind the boss, so a follow would show",
    ).toBeLessThan(-0.9);

    // And the walk mirror writes nothing outside a walk.
    const idle = createBossFsmState(guardianRootbeast, 1000);
    idle.state = "ACTIVE";
    aimBossDuringWindup(view, 7, idle, -5, -5);
    const rowIdle = (view as unknown as { get(index: number): Record<string, number> }).get(7);
    expect(rowIdle["facingX"], "no wind-up, no aim write").toBe(locked.x);
  });

  // The boss's own facing path mirrors the walk direction: stepping toward a
  // target sets the mirror to that direction, and re-targeting turns it. `rotY`
  // — the generic writer's column — stays at the placed value.
  it("mirrors the walk direction through the boss movement step", () => {
    const store = new TransformStore();
    store.place(9, { x: 0, z: 0 }, 0);
    const view = store as unknown as BossTransformView;
    const fsm = createBossFsmState(guardianRootbeast, 1000);
    fsm.state = "ACTIVE";
    const row = () => (view as unknown as { get(index: number): Record<string, number> }).get(9);

    stepBossMovement(view, 9, guardianRootbeast, fsm, 10, 0, 1);
    expect(
      dotUnit({ x: row()["facingX"] ?? 0, z: row()["facingZ"] ?? 0 }, { x: 10, z: 0 }),
      "the walk mirror points at the walk target",
    ).toBeGreaterThan(0.99);
    expect(row()["x"] ?? 0, "and the boss stepped toward it").toBeGreaterThan(0);

    stepBossMovement(view, 9, guardianRootbeast, fsm, -10, 4, 1);
    const towardsNew = { x: -10 - (row()["x"] ?? 0), z: 4 };
    expect(
      dotUnit({ x: row()["facingX"] ?? 0, z: row()["facingZ"] ?? 0 }, towardsNew),
      "re-targeting turns the mirror to the new direction",
    ).toBeGreaterThan(0.99);
    expect(row()["rotY"], "the walk writes no yaw — rotY is not the boss path's column").toBe(0);
  });

  it("leaves the boss facing to the boss path while the live run drives crawler intent facing (R-11.7, R-11.8)", () => {
    const h = liveSim(0xb055_f001);
    atGate(h);
    toActive(h);
    const boss = bossHandleOf(h);

    // The isolation mechanism: the intent-facing writer walks AI records, and
    // a boss carries none.
    expect(aiRecordFor(h.sim.world, boss), "the boss carries no AI record").toBeUndefined();

    // A wind-up on the live boss: the first half tracks the live player position
    // — the boss's own aim path, through the real system, is the only facing
    // writer — so after a relocation the mirror names the new position exactly.
    const fsm = onlyEncounter(h).fsm;
    fsm.movePhase = "windup";
    fsm.moveTicksTotal = 48;
    fsm.moveTicksLeft = 40;
    const far = { x: 26, z: 22 };
    placePlayer(h, far);
    h.step(2, TAPE);
    const aimed = facingOf(h, boss);
    const aimPos = bossXz(h);
    expect(
      dotUnit(aimed, { x: far.x - aimPos.x, z: far.z - aimPos.z }),
      "the wind-up aim tracks the relocated player",
    ).toBeGreaterThan(0.99);

    // Second half (the counter at or below half locks the aim): the player moves
    // to the other side of the arena. A generic heading write on the boss row
    // would move these floats; the lock means they hold bit-exactly.
    fsm.moveTicksLeft = 20;
    const away = { x: -24, z: -26 };
    placePlayer(h, away);

    const crawler = spawnCrawler(h, {
      x: away.x - 8,
      z: away.z - 6,
    });
    expect(Math.hypot(away.x - (away.x - 8), away.z - (away.z - 6))).toBeLessThan(
      ENEMY_DETECT_RADIUS_M,
    );

    h.step(10, TAPE);

    const held = facingOf(h, boss);
    expect(held.x, "the locked wind-up aim does not snap to the new player position").toBe(aimed.x);
    expect(held.z, "the locked wind-up aim does not snap to the new player position").toBe(aimed.z);
    const lockPos = bossXz(h);
    expect(
      dotUnit(held, { x: away.x - lockPos.x, z: away.z - lockPos.z }),
      "and the held aim clearly does not point at the player's new position",
    ).toBeLessThan(0);

    const bossRow = yawRow(h, boss);
    expect(bossRow["rotY"], "the boss aim path never writes the yaw column").toBe(0);

    // Contrast in the same run: the movement system writes the crawler's
    // facing from its AI intent every tick (R-11.7), so the run is demonstrably
    // driving facing columns — the boss assertions above are not an artifact of
    // a run where nothing wrote facing at all.
    h.step(30, TAPE);
    const crawlerRow = yawRow(h, crawler);
    const towardsPlayer = {
      x: away.x - (crawlerRow["x"] ?? 0),
      z: away.z - (crawlerRow["z"] ?? 0),
    };
    expect(
      dotUnit({ x: crawlerRow["facingX"] ?? 0, z: crawlerRow["facingZ"] ?? 0 }, towardsPlayer),
      "the crawler in the same run faces the player it is pursuing",
    ).toBeGreaterThan(0.9);
  });
});
