/**
 * `RenderSnapshot.attackRows` (`R-30.1`): every attack in its wind-up is a row with the key of its
 * registry entry and the attack's own reach, read from state the sim already holds. Each case
 * sets the sim's wind-up state directly and reads the published rows back; the hash must not
 * move when the rows are published.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { BOSS_TRANSITION_TICKS, startBossEncounter } from "@/sim/boss";
import type { BossStore } from "@/sim/boss";
import type { TransformStore } from "@/sim/combat";
import { attachEnemy, aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { stateHash } from "@/sim/hash";
import { idx } from "@/core/ecs";
import { ATTACK_ROW, ATTACK_ROW_FLOATS } from "@/core/contracts";
import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import { BOSS_DEFS, bossMoveEffectFor } from "@/content/bosses";

const SEED = 0xc1a5_51c0;

function run(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/** An enemy of archetype `code` at `(x, z)` with `left` of `total` wind-up ticks remaining. */
function windingEnemy(
  h: SimHarness,
  code: number,
  x: number,
  z: number,
  left: number,
  total: number,
) {
  const world = h.sim.world;
  const handle = world.handles.alloc();
  (world.stores.byName.get("Transform") as TransformStore).place(idx(handle), { x, z }, 0);
  (
    world.stores.byName.get("Enemy") as {
      set(i: number, row: Record<string, number>): void;
    }
  ).set(idx(handle), { archetypeId: code, faction: 0, spawnAnchorIdx: 0, tier: 0 });
  const record = attachEnemy(world, handle, x, z, 1, undefined, undefined);
  record.windupTicksLeft = left;
  record.windupTicksTotal = total;
  expect(aiRecordFor(world, handle)).toBe(record);
  return { handle, record };
}

function attacks(snap: ReturnType<typeof publishRenderSnapshot>) {
  const out: { key: string; row: number[] }[] = [];
  for (let i = 0; i < (snap.attackCount ?? 0); i += 1) {
    out.push({
      key: snap.attackKeys![i]!,
      row: Array.from(
        snap.attackRows!.subarray(i * ATTACK_ROW_FLOATS, (i + 1) * ATTACK_ROW_FLOATS),
      ),
    });
  }
  return out;
}

/** The boss of `def`, bound with a `Transform` row at `(x, z)`. */
function boss(h: SimHarness, def: (typeof BOSS_DEFS)[number], x: number, z: number) {
  const world = h.sim.world;
  const handle = world.handles.alloc();
  (world.stores.byName.get("Transform") as TransformStore).place(idx(handle), { x, z }, 0);
  const encounter = startBossEncounter(world, def, 1, 1, handle);
  encounter.fsm.state = "ACTIVE";
  return { handle, encounter };
}

describe("enemy wind-ups publish attack rows (R-30.1)", () => {
  it("R-30.1: publishes the archetype's key, its own reach, its ticks and a NaN yaw (face the player)", () => {
    const h = run();
    h.step(1);
    h.sim.world.progression.playerX = 0;
    h.sim.world.progression.playerZ = 0;
    const tick = h.sim.world.tick;
    for (let code = 0; code < ENEMY_DEFS.length; code += 1) {
      const def = ENEMY_DEFS[code]!;
      if (def.attack === null) continue;
      const { handle } = windingEnemy(h, code, 6, -8, 12, 21);
      const snap = publishRenderSnapshot(h.sim, 0);
      const mine = attacks(snap).filter(
        (a) => snap.entityHandles[a.row[ATTACK_ROW.ENTITY_ROW]!] === handle,
      );
      expect(mine, def.id).toHaveLength(1);
      const { key, row } = mine[0]!;
      expect(key).toBe(def.presentation.telegraphStyle);
      const reach =
        def.attack.kind === "detonate"
          ? def.attack.radius
          : ARCHETYPE_STATS.get(def.id)!.attackRangeM;
      expect(row[ATTACK_ROW.REACH_M]).toBeCloseTo(reach, 5);
      expect(row[ATTACK_ROW.END_TICK]).toBe(tick + 12);
      expect(row[ATTACK_ROW.START_TICK]).toBe(tick + 12 - 21);
      expect([row[ATTACK_ROW.X], row[ATTACK_ROW.Z]]).toEqual([6, -8]);
      expect(row[ATTACK_ROW.YAW]).toBeNaN();
      h.sim.world.handles.free(handle);
    }
  });

  it("skips an enemy that is not winding up, one past TELEGRAPH_ENEMY_RANGE_M, and caps the rows", () => {
    const h = run();
    h.step(1);
    h.sim.world.progression.playerX = 0;
    h.sim.world.progression.playerZ = 0;
    windingEnemy(h, 0, 3, 0, 0, 0); // idle
    windingEnemy(h, 0, 40, 0, 5, 20); // far
    expect(publishRenderSnapshot(h.sim, 0).attackCount).toBe(0);
    for (let i = 0; i < 40; i += 1) windingEnemy(h, 0, 2 + (i % 5), -(i % 7), 5, 20);
    expect(publishRenderSnapshot(h.sim, 0).attackCount).toBe(32);
  });

  it("does not move the state hash", () => {
    const h = run();
    h.step(1);
    windingEnemy(h, 0, 3, 0, 5, 20);
    const before = stateHash(h.sim.world);
    const snap = publishRenderSnapshot(h.sim, 0);
    expect(snap.attackCount).toBe(1);
    expect(stateHash(h.sim.world)).toBe(before);
  });
});

describe("boss wind-ups publish attack rows (R-30.1)", () => {
  it("every move of every phase of every boss publishes its id with the move's own shape", () => {
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          const h = run();
          h.step(1);
          const { handle, encounter } = boss(h, def, 5, 5);
          const tick = h.sim.world.tick;
          encounter.fsm.phaseIndex = phase.index;
          encounter.fsm.currentMoveId = move.id;
          encounter.fsm.movePhase = "windup";
          encounter.fsm.moveTicksLeft = 30;
          encounter.fsm.moveTicksTotal = 48;
          const snap = publishRenderSnapshot(h.sim, 0);
          const rows = attacks(snap).filter(
            (a) => snap.entityHandles[a.row[ATTACK_ROW.ENTITY_ROW]!] === handle,
          );
          expect(rows, `${def.id} ${move.id}`).toHaveLength(1);
          expect(rows[0]!.key).toBe(move.id);
          const effect = bossMoveEffectFor(move.abilityRef);
          const row = rows[0]!.row;
          expect(row[ATTACK_ROW.END_TICK]).toBe(tick + 30);
          expect(row[ATTACK_ROW.START_TICK]).toBe(tick + 30 - 48);
          if (effect !== undefined && effect.kind !== "none") {
            expect(row[ATTACK_ROW.REACH_M]).toBeCloseTo(effect.reachM, 5);
            expect(row[ATTACK_ROW.SHAPE]).toBeCloseTo(
              effect.kind === "line" || effect.kind === "dash" ? effect.widthM : effect.arcCosHalf,
              5,
            );
          } else {
            expect(row[ATTACK_ROW.REACH_M]).toBeCloseTo(move.summons?.spread ?? 0, 5);
            expect(row[ATTACK_ROW.SHAPE]).toBe(0);
          }
        }
      }
    }
  });

  it("a boss's wind-up row is aimed along its facing, not the never-written rotY", () => {
    const def = BOSS_DEFS[0]!;
    const phase = def.phases[0]!;
    const move = phase.moves[0]!;
    const h = run();
    h.step(1);
    const { handle, encounter } = boss(h, def, 5, 5);
    const transform = h.sim.world.stores.byName.get("Transform") as TransformStore;
    // Facing +X: yaw = atan2(1, 0) = pi/2; rotY stays 0 (the sim never writes it for a boss).
    transform.setFacing(idx(handle), 1, 0);
    encounter.fsm.phaseIndex = phase.index;
    encounter.fsm.currentMoveId = move.id;
    encounter.fsm.movePhase = "windup";
    encounter.fsm.moveTicksLeft = 30;
    encounter.fsm.moveTicksTotal = 48;
    const snap = publishRenderSnapshot(h.sim, 0);
    const rows = attacks(snap).filter(
      (a) => snap.entityHandles[a.row[ATTACK_ROW.ENTITY_ROW]!] === handle,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.row[ATTACK_ROW.YAW]).toBeCloseTo(Math.PI / 2, 5);
  });

  it("a phase transition publishes its key over the transition's length; a move outside a wind-up publishes nothing", () => {
    const h = run();
    h.step(1);
    const { encounter } = boss(h, BOSS_DEFS[0]!, 0, 0);
    expect(publishRenderSnapshot(h.sim, 0).attackCount).toBe(0);
    encounter.fsm.state = "PHASE_TRANSITION";
    encounter.fsm.stateTicksLeft = 40;
    const tick = h.sim.world.tick;
    const [only] = attacks(publishRenderSnapshot(h.sim, 0));
    expect(only!.key).toBe("boss_phase_transition");
    expect(only!.row[ATTACK_ROW.END_TICK]).toBe(tick + 40);
    expect(only!.row[ATTACK_ROW.START_TICK]).toBe(tick + 40 - BOSS_TRANSITION_TICKS);
    const store = h.sim.world.stores.byName.get("Boss") as BossStore;
    expect(store.size).toBe(1);
  });
});
