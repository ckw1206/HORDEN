/**
 * `R-16.3` / `R-16.5` / `R-12.14` — a boss fight that lands real hits replays to the same digest.
 *
 * A stationary player stands next to the Guardian for fifteen seconds. The boss walks up, aims,
 * strikes and slams. Two sims of one seed fold to the same digest on every tick, a different
 * seed does not, and the fight demonstrably hurt the player, so the digest covers boss move
 * damage and not an idle boss.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { bossEncountersFor } from "@/sim/boss";
import { stateHash } from "@/sim/hash";
import { playerHandleOf } from "@/sim/player";
import { healthStoreFor } from "@/sim/systems/health-system";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

// The Guardian walks round the region's prop colliders to reach the player at the centre, so the
// first swipe lands later than on the bare arena; the window spans the walk and several moves.
const FIGHT_TICKS = 1500;

function fight(seed: number): {
  hashes: bigint[];
  damageTaken: number;
  moves: number;
  swipeHits: number;
} {
  const h: SimHarness = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const world = h.sim.world;
  // Enough health that the fight is a sequence of hits, not a death.
  const record = healthStoreFor(world).recordFor(playerHandleOf(world)!);
  record.maxHealth = 1e9;
  record.health = 1e9;
  world.stage.regionIndex = 2;
  world.stage.regionId = "region_verdant_deep" as never;
  world.stage.state = "GATE_ENCOUNTER";
  h.step(1, TAPE);
  h.step(200, TAPE);
  const enc = bossEncountersFor(world)[0]!;
  // Stand at the arena centre and hold still.
  world.progression.playerX = 0;
  world.progression.playerZ = 0;
  const hashes: bigint[] = [];
  let swipeHits = 0;
  h.drainEvents();
  for (let i = 0; i < FIGHT_TICKS; i += 1) {
    h.step(1, TAPE);
    hashes.push(stateHash(world));
    for (const e of h.drainEvents()) {
      if (
        e.kind === "DamageDealt" &&
        (e as unknown as { abilityId: string }).abilityId === "rootbeast_swipe"
      ) {
        swipeHits += 1;
      }
    }
  }
  return {
    hashes,
    damageTaken: world.progression.damageTaken,
    moves: enc.fsm.selectedMoves.length,
    swipeHits,
  };
}

describe("R-16.5 — a fight with landed boss hits is reproducible", () => {
  const a = fight(11);
  const b = fight(11);
  const c = fight(12);

  it("the fight hurt the player and the boss made moves", () => {
    expect(a.moves).toBeGreaterThan(2);
    expect(a.damageTaken, "no boss move landed").toBeGreaterThan(0);
    expect(a.swipeHits, "no swipe landed on a player beside the boss").toBeGreaterThan(0);
  });

  it("two sims of one seed fold to the same digest on every tick", () => {
    expect(b.hashes).toEqual(a.hashes);
    expect(b.damageTaken).toBe(a.damageTaken);
  });

  it("a different seed folds differently (control)", () => {
    expect(c.hashes[c.hashes.length - 1]).not.toBe(a.hashes[a.hashes.length - 1]);
  });
});
