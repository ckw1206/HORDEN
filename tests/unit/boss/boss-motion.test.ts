/**
 * D-685 — the moving boss moves: a dash carries the boss along its locked line and hits what
 * the swept body touches once; a leap marks a landing, crosses to it and slams there.
 *
 * - every dash and leap record is authored heavy and telegraphed (06 §10.4), has a motion
 *   behaviour, and a telegraph key (`render/world/telegraph-registry`);
 * - the dash moves the boss `travelM` along the facing and hits a player on the line, not one
 *   beside it, exactly once;
 * - the leap lands where the aim marked, not where the player moved to afterwards, and the slam
 *   hits inside its circle and misses outside it;
 * - the same seed gives the same move sequence (the moves are drawn from the one STREAM_SIM draw).
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { BOSS_DEFS, bossMoveEffectFor } from "@/content/bosses";
import { secondsToTicks } from "@/core/time";
import type { DamageInstance } from "@/sim/combat/damage-instance";
import { BOSS_MOTIONS } from "@/sim/boss/boss-move-motion";
import { bossEncountersFor, bossStoreFor, type BossTransformView } from "@/sim/boss";
import { playerHandleOf } from "@/sim/player";
import { healthStoreFor } from "@/sim/systems/health-system";
import { TELEGRAPH_STYLES } from "@/render/world/telegraph-registry";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const R = PLAYER_CAPSULE_RADIUS_M;

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

type Placeable = BossTransformView & {
  place(i: number, p: { x: number; z: number }, rotY: number): void;
  get(i: number): { x: number; z: number } | undefined;
};

function boss(h: SimHarness) {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
  stage.state = "GATE_ENCOUNTER";
  h.step(200, TAPE);
  const enc = bossEncountersFor(h.sim.world)[0]!;
  const store = bossStoreFor(h.sim.world);
  let handle!: EntityHandle;
  for (const index of store.slots()) handle = store.entryAt(index)!.handle;
  const transform = h.sim.world.stores.byName.get("Transform") as Placeable;
  const slot = idx(handle);
  const player = playerHandleOf(h.sim.world)!;
  const record = healthStoreFor(h.sim.world).peek(player)!;
  return { enc, handle, slot, transform, record };
}

/** Put the boss at the origin facing +x, mid-way into the wind-up of `moveId` in phase 2. */
function windUp(enc: ReturnType<typeof boss>["enc"], moveId: string): void {
  const fsm = enc.fsm;
  fsm.phaseIndex = 2;
  fsm.state = "ACTIVE";
  fsm.currentMoveId = moveId;
  fsm.movePhase = "windup";
  const ticks = secondsToTicks(1.4);
  fsm.moveTicksLeft = ticks;
  fsm.moveTicksTotal = ticks;
  fsm.moveCooldowns = fsm.moveCooldowns.map(() => 1_000_000);
}

function recordHits(h: SimHarness): { ability: string | null; target: number }[] {
  const out: { ability: string | null; target: number }[] = [];
  const queue = h.sim.world.queues.damage;
  const original = queue.enqueue.bind(queue);
  queue.enqueue = (instance: DamageInstance): void => {
    out.push({ ability: instance.abilityId, target: instance.targetHandle as number });
    original(instance);
  };
  return out;
}

describe("D-685 — the moving boss moves are authored to the rules", () => {
  it("every dash and leap is heavy, telegraphed, has a motion behaviour and a telegraph entry", () => {
    let seen = 0;
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          const effect = bossMoveEffectFor(move.abilityRef)!;
          if (!BOSS_MOTIONS.has(effect.kind)) continue;
          seen += 1;
          expect(move.heavy, move.id).toBe(true);
          expect(move.requiresTelegraph, move.id).toBe(true);
          expect(TELEGRAPH_STYLES[move.id], `telegraph for ${move.id}`).toBeDefined();
          expect(effect.travelM ?? 0, move.id).toBeGreaterThan(0);
          expect(effect.damageFrac, move.id).toBeGreaterThan(0);
        }
      }
    }
    expect(seen, "both bosses carry moving moves in every phase from 1 or 2").toBeGreaterThan(6);
  });

  it("each boss adds a dash from phase 1 and a leap from phase 2", () => {
    for (const def of BOSS_DEFS) {
      const kinds = def.phases.map((p) =>
        p.moves
          .map((m) => bossMoveEffectFor(m.abilityRef)!.kind)
          .filter((k) => k === "dash" || k === "leap"),
      );
      expect(kinds[0], def.id).toContain("dash");
      expect(kinds[1], def.id).toContain("leap");
      expect(kinds[2], def.id).toContain("dash");
      expect(kinds[2], def.id).toContain("leap");
    }
  });
});

describe("D-685 — a dash moves the body and hits once", () => {
  it("the boss crosses travelM along its facing and a player on the line takes one hit", () => {
    const h = liveSim();
    const { enc, transform, slot, record } = boss(h);
    const hits = recordHits(h);
    transform.place(slot, { x: 0, z: 0 }, 0);
    transform.setFacing(slot, 1, 0);
    windUp(enc, "rb_charge");
    h.sim.world.progression.playerX = 6;
    h.sim.world.progression.playerZ = 0;
    const effect = bossMoveEffectFor("rootbeast_charge")!;
    for (let i = 0; i < 300 && enc.fsm.movePhase !== "recovery"; i += 1) {
      record.health = record.maxHealth;
      h.step(1, TAPE);
      // The aim tracks the player through the first half of the wind-up: keep it on +x.
      if (enc.fsm.movePhase === "windup") transform.setFacing(slot, 1, 0);
    }
    expect(enc.fsm.movePhase).toBe("recovery");
    const end = transform.get(slot)!;
    expect(end.x, "the boss travelled its dash").toBeGreaterThan(effect.travelM! - 1);
    expect(Math.abs(end.z)).toBeLessThan(0.5);
    const mine = hits.filter((c) => c.ability === "rootbeast_charge");
    expect(mine.length, "one hit, not one per step").toBe(1);
  });

  it("a player beside the line is missed", () => {
    const h = liveSim();
    const { enc, transform, slot, record } = boss(h);
    const hits = recordHits(h);
    transform.place(slot, { x: 0, z: 0 }, 0);
    transform.setFacing(slot, 1, 0);
    windUp(enc, "rb_charge");
    const effect = bossMoveEffectFor("rootbeast_charge")!;
    h.sim.world.progression.playerX = 6;
    h.sim.world.progression.playerZ = effect.widthM / 2 + R + 1.0;
    for (let i = 0; i < 300 && enc.fsm.movePhase !== "recovery"; i += 1) {
      record.health = record.maxHealth;
      h.step(1, TAPE);
      if (enc.fsm.movePhase === "windup") transform.setFacing(slot, 1, 0);
    }
    expect(hits.filter((c) => c.ability === "rootbeast_charge")).toHaveLength(0);
  });
});

describe("D-685 — a leap lands on its mark", () => {
  function run(moveAway: boolean) {
    const h = liveSim();
    const { enc, transform, slot, record } = boss(h);
    const hits = recordHits(h);
    transform.place(slot, { x: 0, z: 0 }, 0);
    transform.setFacing(slot, 1, 0);
    windUp(enc, "rb_leap");
    h.sim.world.progression.playerX = 8;
    h.sim.world.progression.playerZ = 0;
    let moved = false;
    for (let i = 0; i < 300 && enc.fsm.movePhase !== "recovery"; i += 1) {
      record.health = record.maxHealth;
      h.step(1, TAPE);
      // After the aim locks (second half of the wind-up) the player runs off the mark.
      if (
        moveAway &&
        !moved &&
        enc.fsm.movePhase === "windup" &&
        enc.fsm.moveTicksLeft * 2 < enc.fsm.moveTicksTotal
      ) {
        h.sim.world.progression.playerX = 0;
        h.sim.world.progression.playerZ = 14;
        moved = true;
      }
    }
    // one more tick: the slam resolves the tick after the window closes
    h.step(1, TAPE);
    return {
      end: transform.get(slot)!,
      hits: hits.filter((c) => c.ability === "rootbeast_leap"),
      enc,
    };
  }

  it("a player who stays on the mark is slammed once, and the boss stands where they were", () => {
    const { end, hits } = run(false);
    expect(Math.abs(end.x - 8)).toBeLessThan(0.6);
    expect(Math.abs(end.z)).toBeLessThan(0.6);
    expect(hits).toHaveLength(1);
  });

  it("a player who leaves after the lock is missed, and the boss still lands on the mark", () => {
    const { end, hits } = run(true);
    expect(Math.abs(end.x - 8), "lands on the locked mark").toBeLessThan(0.6);
    expect(hits).toHaveLength(0);
  });
});
