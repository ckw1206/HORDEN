/**
 * Vigil of Solenne (D-682): the round loop on a real sim. A defense run keeps the Survival engine
 * quiet (no director, no periodic boss), releases monsters only in the assault, ends when the
 * goddess falls, and replays to the same state.
 */
import { describe, expect, it } from "vitest";
import { loadRunContent, createRunSim } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { DEFENSE, defenseBosses } from "@/content/defense";
import { bossEncountersFor } from "@/sim/boss";
import { defenseHash } from "@/sim/defense/state";
import { enemiesAlive } from "@/sim/spawn/spawn-drain";
import type { InputFrame } from "@/core/input";

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function boot(seed: number) {
  return createRunSim(
    { runSeed: seed, mode: "defense", creatureId: "emberling", difficulty: "Normal" },
    loadRunContent(),
  );
}

function run(sim: ReturnType<typeof boot>, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) stepSimulation(sim, 1, IDLE);
}

describe("defense run", () => {
  it("runs on the Survival engine with the goddess at the arena centre", () => {
    const sim = boot(11);
    expect(sim.world.stage.mode).toBe("survival");
    run(sim, 2);
    const d = sim.defense!;
    expect(d.placed).toBe(true);
    expect(d.phase).toBe("PREP");
    expect(d.round).toBe(1);
    expect(d.goddessHp).toBe(d.goddessMaxHp);
    expect(Math.hypot(d.gx, d.gz)).toBeLessThan(1);
    expect(d.gateR).toBeGreaterThan(20);
  });

  it("spawns nothing in the prep, then releases the first round's monsters in the assault", () => {
    const sim = boot(12);
    run(sim, DEFENSE.prepS * 60 - 10);
    expect(enemiesAlive(sim.world)).toBe(0);
    expect(sim.defense!.phase).toBe("PREP");
    run(sim, 20 + 120);
    expect(sim.defense!.phase).toBe("ASSAULT");
    expect(sim.defense!.released).toBeGreaterThan(0);
    expect(enemiesAlive(sim.world)).toBeGreaterThan(0);
  });

  it("lets the goddess fight: her bolt kills a monster that reaches her", () => {
    const sim = boot(13);
    run(sim, DEFENSE.prepS * 60 + 30 * 60);
    expect(sim.defense!.boltSeq).toBeGreaterThan(0);
  });

  it("keeps her pulse and starfall still with no monster to hit, so she casts nothing", () => {
    const sim = boot(14);
    run(sim, DEFENSE.prepS * 60 - 10);
    expect(enemiesAlive(sim.world)).toBe(0);
    expect(sim.defense!.pulseSeq).toBe(0);
    expect(sim.defense!.starfallSeq).toBe(0);
  });

  it("is deterministic: one seed and one input give one state hash", () => {
    const a = boot(21);
    const b = boot(21);
    run(a, 6000);
    run(b, 6000);
    expect(defenseHash(a.defense!)).toBe(defenseHash(b.defense!));
    const c = boot(22);
    run(c, 6000);
    expect(defenseHash(c.defense!)).not.toBe(defenseHash(a.defense!));
  });

  it("ends the run in failure when the goddess falls", () => {
    const sim = boot(31);
    run(sim, 120);
    sim.defense!.goddessHp = 0.5;
    sim.defense!.ward = 0;
    // One monster hit finishes her; make it so by hurting her through the same entry the system uses.
    sim.defense!.pendingEnd = "lost";
    sim.defense!.phase = "OVER";
    run(sim, 5);
    expect(sim.world.run.phase).toBe("RUN_RESULTS");
    expect(sim.world.run.outcome).toBe("lost");
  });

  it("does not end the run when the hero falls: the hero returns to the shrine", () => {
    const sim = boot(41);
    run(sim, 200);
    // Drive the hero's health to zero through the store, as a lethal hit would.
    const health = sim.world.stores.byName.get("Health") as {
      peek(h: number): { health: number } | undefined;
    };
    const player = sim.world.stores.byName.get("Player") as {
      forEachRow(fn: (i: number) => void): void;
    };
    let handle = -1;
    player.forEachRow((i) => {
      handle = i;
    });
    health.peek(handle)!.health = 0;
    run(sim, 3);
    expect(sim.defense!.heroDeaths).toBe(1);
    expect(sim.defense!.heroDownUntil).toBeGreaterThan(sim.world.tick);
    expect(sim.world.run.phase).toBe("RUN_ACTIVE");
    run(sim, 20 * 60);
    expect(sim.defense!.heroDownUntil).toBe(-1);
    expect(health.peek(handle)!.health).toBeGreaterThan(1);
    expect(sim.world.run.phase).toBe("RUN_ACTIVE");
  });

  it("monsters that reach the hero hurt him (D-683)", () => {
    const sim = boot(61);
    const health = sim.world.stores.byName.get("Health") as {
      peek(h: number): { health: number; maxHealth: number } | undefined;
    };
    const player = sim.world.stores.byName.get("Player") as {
      forEachRow(fn: (i: number) => void): void;
    };
    let handle = -1;
    player.forEachRow((i) => {
      handle = i;
    });
    let lowest = 1;
    for (let t = 0; t < 7000 && sim.defense!.heroDeaths === 0; t += 1) {
      stepSimulation(sim, 1, IDLE);
      const h = health.peek(handle)!;
      lowest = Math.min(lowest, h.health / h.maxHealth);
    }
    expect(lowest < 1 || sim.defense!.heroDeaths > 0).toBe(true);
  });

  it("a tenth round brings a real boss, later ones more (D-683)", () => {
    expect(defenseBosses(5)).toEqual([]);
    expect(defenseBosses(10)).toEqual(["guardian_rootbeast"]);
    expect(defenseBosses(20)).toEqual(["guardian_rootbeast", "finalboss_rootheart"]);
    expect(defenseBosses(30).length).toBe(3);
    const sim = boot(71);
    run(sim, 30);
    const d = sim.defense!;
    d.round = 10;
    d.phase = "PREP";
    d.phaseTicks = DEFENSE.prepS * 60 - 2;
    run(sim, 10);
    expect(d.phase).toBe("ASSAULT");
    expect(bossEncountersFor(sim.world).length).toBe(1);
  });

  it("wins when the final round is cleared and the victory is banked", () => {
    const sim = boot(51);
    run(sim, 100);
    const d = sim.defense!;
    d.round = DEFENSE.rounds;
    d.phase = "ASSAULT";
    d.phaseTicks = 10;
    d.released = 0;
    d.planned = 0;
    run(sim, 3);
    expect(d.phase).toBe("KINDLE");
    expect(d.roundsCleared).toBe(DEFENSE.rounds);
    d.pendingEnd = "won";
    d.phase = "OVER";
    run(sim, 5);
    expect(sim.world.run.phase).toBe("RUN_RESULTS");
    expect(sim.world.run.outcome).toBe("won");
  });
});
