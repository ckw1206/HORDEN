/**
 * `app/run/run-ui-bridge` against a real seeded Classic sim. Rules: R-9.8 (a selection is
 * accepted only while the offer is open), R-9.10 (skip), R-14.9 (pause and resume, legal
 * phases only), R-1.11(c) (abandon ends the run as `abandoned`), R-1.16 (the guard), R-1.2
 * (restart builds a new run).
 */
import { describe, expect, it, vi } from "vitest";
import { P1_RUN_SETUP, createRunSim, createRunUiBridge, type BridgeHost } from "@/app/run";
import type { InputFrame } from "@/core/input";
import { LEVEL_UP_GRACE_TICKS, awardXp, xpToNext } from "@/sim/progression";
import { MIN_RUN_TICKS } from "@/sim/session";
import { applyLevelUpSelection, stepSimulation, type Sim } from "@/sim";
import type { UpgradeDefId } from "@/core/ids";

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function newSim(): Sim {
  return createRunSim({ ...P1_RUN_SETUP, runSeed: 0xc1a5_51c0 });
}

function step(sim: Sim, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) stepSimulation(sim, 1, IDLE);
}

function setup(sim: Sim | null = newSim()) {
  const onResumed = vi.fn<() => void>();
  const restart = vi.fn<() => void>();
  const host: BridgeHost = { sim: () => sim, onResumed, restart };
  return { sim, host: { onResumed, restart }, bridge: createRunUiBridge(host) };
}

/** Cross the level-1 threshold and run until the offer is open (`LU_PRESENT`). */
function openLevelUp(sim: Sim): void {
  awardXp(sim.world.progression, xpToNext(1));
  step(sim, LEVEL_UP_GRACE_TICKS + 4);
  expect(sim.world.progression.levelUpState).toBe("LU_PRESENT");
}

describe("RunUiBridge — session commands (R-14.9)", () => {
  it("pause moves RUN_ACTIVE to PAUSED and resume moves it back, clearing the accumulator", () => {
    const { sim, host, bridge } = setup();
    expect(sim!.session.phase).toBe("RUN_ACTIVE");
    bridge.pause();
    expect(sim!.session.phase).toBe("PAUSED");
    bridge.resume();
    expect(sim!.session.phase).toBe("RUN_ACTIVE");
    expect(host.onResumed).toHaveBeenCalledTimes(1);
  });

  it("resume does nothing, and does not claim to have resumed, unless the run is paused", () => {
    const { sim, host, bridge } = setup();
    bridge.resume();
    expect(sim!.session.phase).toBe("RUN_ACTIVE");
    expect(host.onResumed).not.toHaveBeenCalled();
  });

  it("pause is refused outside the live phases: LEVEL_UP stays LEVEL_UP", () => {
    const { sim, bridge } = setup();
    openLevelUp(sim!);
    expect(sim!.session.phase).toBe("LEVEL_UP");
    bridge.pause();
    expect(sim!.session.phase).toBe("LEVEL_UP");
  });

  it("a paused sim does not advance the run timer (R-1.15)", () => {
    const { sim, bridge } = setup();
    step(sim!, 30);
    bridge.pause();
    const frozen = sim!.world.run.runTimeS;
    step(sim!, 30);
    expect(sim!.world.run.runTimeS).toBe(frozen);
    bridge.resume();
    step(sim!, 30);
    expect(sim!.world.run.runTimeS).toBeGreaterThan(frozen);
  });
});

describe("RunUiBridge — abandon (R-1.11(c), R-1.16)", () => {
  it("latches the end; the run reaches RUN_RESULTS as abandoned once the guard has expired", () => {
    const { sim, bridge } = setup();
    bridge.abandonRun();
    // Before the guard expires (R-1.16) the run stays live.
    step(sim!, MIN_RUN_TICKS - 10);
    expect(sim!.session.phase).not.toBe("RUN_RESULTS");
    step(sim!, 20);
    expect(sim!.session.phase).toBe("RUN_RESULTS");
    expect((sim!.terminationScratch.result as { outcome: string }).outcome).toBe("abandoned");
  });

  it("without the command, the same ticks leave the run live", () => {
    const { sim } = setup();
    step(sim!, MIN_RUN_TICKS + 30);
    expect(sim!.session.phase).toBe("RUN_ACTIVE");
    expect(sim!.terminationScratch.result).toBeNull();
  });
});

describe("RunUiBridge — level-up commands (R-9.8, R-9.10)", () => {
  it("select delivers the chosen upgrade to the open offer", () => {
    const { sim, bridge } = setup();
    openLevelUp(sim!);
    bridge.selectUpgrade("up_test" as never);
    const run = sim!.world.progression;
    expect(run.levelUpState).toBe("LU_APPLY");
    expect(run.pendingLevelUpSelection).toEqual({ kind: "apply", upgradeDefId: "up_test" });
  });

  it("skip delivers a skip to the open offer", () => {
    const { sim, bridge } = setup();
    openLevelUp(sim!);
    bridge.skipLevelUp();
    const run = sim!.world.progression;
    expect(run.levelUpState).toBe("LU_APPLY");
    expect(run.pendingLevelUpSelection).toEqual({ kind: "skip" });
  });

  it("a selection with no open offer changes nothing (R-9.8)", () => {
    const { sim, bridge } = setup();
    bridge.selectUpgrade("up_test" as never);
    bridge.skipLevelUp();
    const run = sim!.world.progression;
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(run.pendingLevelUpSelection).toBeNull();
  });

  it("a level-up answered with a skip returns the run to RUN_ACTIVE", () => {
    const { sim, bridge } = setup();
    openLevelUp(sim!);
    bridge.skipLevelUp();
    step(sim!, 4);
    expect(sim!.session.phase).toBe("RUN_ACTIVE");
    expect(sim!.world.progression.levelUpState).toBe("LU_IDLE");
  });
});

describe("RunUiBridge — restart and the gaps", () => {
  it("restart is the host's: it is called once and the bridge touches no sim", () => {
    const { sim, host, bridge } = setup();
    const tick = sim!.world.tick;
    bridge.restartRun();
    expect(host.restart).toHaveBeenCalledTimes(1);
    expect(sim!.world.tick).toBe(tick);
  });

  it("with no live run every command is a no-op", () => {
    const { host, bridge } = setup(null);
    bridge.pause();
    bridge.resume();
    bridge.abandonRun();
    bridge.selectUpgrade("up_test" as never);
    bridge.skipLevelUp();
    bridge.reroll();
    bridge.banish("up_test" as never);
    expect(host.onResumed).not.toHaveBeenCalled();
    expect(host.restart).not.toHaveBeenCalled();
  });

  it("reroll and banish change no sim state: the sim has no entry point and the budgets are zero (R-9.10)", () => {
    const { sim, bridge } = setup();
    openLevelUp(sim!);
    const run = sim!.world.progression;
    expect([run.rerollsRemaining, run.banishesRemaining]).toEqual([0, 0]);
    bridge.reroll();
    bridge.banish("up_test" as never);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(run.banished).toEqual([]);
  });
});

describe("RunUiBridge — replace target (R-10.9, R-5.1)", () => {
  it("a new ability with every slot full needs a legal target from the run's slots; a refused pick leaves the offer open", () => {
    const { sim, bridge } = setup();
    const run = sim!.world.progression;
    for (const id of ["up_new_flame_nova", "up_new_frost_shard", "up_new_voltaic_arc"]) {
      applyLevelUpSelection(sim!, run, { kind: "apply", upgradeDefId: id });
    }
    expect(sim!.world.slots!.active.every((s) => s !== null)).toBe(true);
    openLevelUp(sim!);
    const id = "up_new_cinder_bolt" as UpgradeDefId;

    bridge.selectUpgrade(id);
    expect(run.levelUpState).toBe("LU_PRESENT");
    bridge.selectUpgrade(id, 0);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(run.openOffer).toHaveLength(3);

    bridge.selectUpgrade(id, 2);
    expect(run.levelUpState).toBe("LU_APPLY");
    step(sim!, 2);
    expect(sim!.world.slots!.active[2]).toMatchObject({ defId: "cinder_bolt", level: 1 });
  });
});
