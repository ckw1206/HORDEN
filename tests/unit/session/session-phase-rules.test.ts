/**
 * `tests/unit/session/session-phase-rules` — the session phases a live run passes
 * through around a boss intro, a level-up's grace and a region clear:
 *
 * - `R-12.9` / `R-1.14` / `R-14.3`: an encounter's intro holds the session in
 *   `BOSS_INTRO` (player frozen, run timer running), then returns to `RUN_ACTIVE`.
 * - `R-14.4` / `R-9.8`: the `LEVEL_UP_GRACE_TICKS` grace ticks run gameplay with
 *   the input withheld; after them gameplay freezes. A death in grace discards
 *   the level-up and the run reaches `RUN_RESULTS` (`R-18.7`).
 * - `R-1.10` / `R-13.5`: a portal entry queues the forced level-up, which opens
 *   once the new region's `RUN_ACTIVE` resumes.
 */

import { describe, expect, it } from "vitest";

import { BOSS_DEFS } from "@/content/bosses";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { introTicksFor, startBossEncounter } from "@/sim/boss";
import { NULL_HANDLE } from "@/core/ecs";
import { playerHandleOf } from "@/sim/player";
import { LEVEL_UP_GRACE_TICKS } from "@/sim/progression";
import { PORTAL_CHARGE_TICKS_REQUIRED, spawnPortal } from "@/sim/stage";
import { StageSystem } from "@/sim/systems/stage-system";
import { SpawnSystem } from "@/sim/systems/spawn-system";
import { maskIncludes } from "@/sim/systems/system-def";

import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const PAST_MIN_RUN = 70;

function harness(): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x0b055_1a7,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
  h.step(PAST_MIN_RUN);
  expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
  return h;
}

/** A frame holding full forward movement and a jump, so ignored input is visible. */
function pushing(seq: number): InputFrame {
  return {
    move: { x: 0, y: 1 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: INPUT_BUTTON.JUMP,
    pressed: INPUT_BUTTON.JUMP,
    seq,
  };
}

function playerPos(h: SimHarness): [number, number, number] {
  const p = h.sim.world.progression;
  return [p.playerX, p.playerY, p.playerZ];
}

function setPlayerHealth(h: SimHarness, health: number): void {
  const handle = playerHandleOf(h.sim.world);
  const store = h.sim.world.stores.byName.get("Health") as {
    recordFor(handle: unknown): { health: number };
  };
  store.recordFor(handle).health = health;
}

describe("R-12.9 / R-1.14: the boss intro holds the session in BOSS_INTRO", () => {
  it("enters BOSS_INTRO on the trigger, freezes the player, keeps the timer, and exits on intro end", () => {
    const h = harness();
    const def = BOSS_DEFS.find((d) => !d.isFinal)!;
    startBossEncounter(h.sim.world, def, 1, NULL_HANDLE, h.sim.world.handles.alloc());

    h.step(1);
    expect(h.sim.world.run.phase).toBe("BOSS_INTRO");

    const before = playerPos(h);
    const timeBefore = h.sim.world.run.runTimeS;
    const intro = introTicksFor(false);
    for (let i = 0; i < intro - 2; i += 1) h.step(1, { at: pushing });
    // R-14.3: PlayerMovementSystem is frozen in BOSS_INTRO; RunTimer ticks.
    expect(playerPos(h)).toEqual(before);
    expect(h.sim.world.run.phase).toBe("BOSS_INTRO");
    expect(h.sim.world.run.runTimeS).toBeGreaterThan(timeBefore);

    h.step(4);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
  });

  it("R-14.3: SpawnSystem ticks in BOSS_INTRO so the ramp does not stall", () => {
    expect(maskIncludes(SpawnSystem.phaseMask, "BOSS_INTRO")).toBe(true);
  });
});

describe("R-14.4 / R-9.8: the level-up grace ticks", () => {
  it("run gameplay as in RUN_ACTIVE with the input withheld, then freeze", () => {
    const h = harness();
    const run = h.sim.world.progression;
    run.pendingLevelCount = 1;
    h.step(1);
    expect(h.sim.world.run.phase).toBe("LEVEL_UP");
    expect(run.levelUpState).toBe("LU_GRACE");

    const pos = playerPos(h);
    const t0 = h.sim.world.run.runTimeS;
    for (let i = 0; i < LEVEL_UP_GRACE_TICKS - 1; i += 1) h.step(1, { at: pushing });
    // Gameplay ran (the clock moved) but the push and the jump were ignored.
    expect(h.sim.world.run.runTimeS).toBeGreaterThan(t0);
    expect(playerPos(h)).toEqual(pos);

    h.step(1);
    expect(run.levelUpState).toBe("LU_PRESENT");
    const frozen = h.sim.world.run.runTimeS;
    h.step(30);
    expect(h.sim.world.run.runTimeS).toBe(frozen);
    expect(h.sim.world.run.phase).toBe("LEVEL_UP");
  });

  it("R-18.7: a death during grace discards the level-up and the run reaches RUN_RESULTS", () => {
    const h = harness();
    const run = h.sim.world.progression;
    run.pendingLevelCount = 1;
    h.step(2);
    expect(run.levelUpState).toBe("LU_GRACE");

    setPlayerHealth(h, 0);
    h.step(1);
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(run.pendingLevelCount).toBe(0);
    for (let i = 0; i < 200 && h.sim.world.run.phase !== "RUN_RESULTS"; i += 1) h.step(1);
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
  });
});

describe("R-1.10 / R-13.5: the region clear forces a level-up", () => {
  it("a portal entry opens a level-up once RUN_ACTIVE resumes, with no level gained", () => {
    const h = harness();
    const { sim } = h;
    const fsm = sim.world.stage;
    const run = sim.world.progression;
    const level = run.level;
    const portal = spawnPortal(requireRegion(fsm.regionId));
    fsm.portalLive = true;
    fsm.portalChargeTicks = 0;
    fsm.state = "PORTAL_SPAWNED";
    run.playerX = portal.position.x;
    run.playerY = portal.position.y;
    run.playerZ = portal.position.z;
    const region = fsm.regionIndex;
    for (let i = 0; i < PORTAL_CHARGE_TICKS_REQUIRED + 5 && fsm.regionIndex === region; i += 1) {
      StageSystem.run(sim, sim.world.input);
    }
    expect(fsm.regionIndex).toBe(region + 1);
    expect(run.pendingLevelCount).toBe(1);

    h.step(1);
    expect(sim.world.run.phase).toBe("LEVEL_UP");
    expect(run.levelUpState).toBe("LU_GRACE");
    expect(run.level).toBe(level);
  });
});

describe("R-19.11 / R-1.10 interactions with the level-up window", () => {
  it("R-19.11: a queued round choice is discarded when the player is down", () => {
    const h = harness();
    h.sim.world.round.pendingRoundChoice = true;
    setPlayerHealth(h, 0);
    h.step(1);
    expect(h.sim.world.run.phase).not.toBe("LEVEL_UP");
    for (let i = 0; i < 200 && h.sim.world.run.phase !== "RUN_RESULTS"; i += 1) h.step(1);
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
  });

  it("R-1.10: a portal entry during grace keeps the session in LEVEL_UP", () => {
    const h = harness();
    const { sim } = h;
    const fsm = sim.world.stage;
    const run = sim.world.progression;
    run.pendingLevelCount = 1;
    h.step(1);
    expect(run.levelUpState).toBe("LU_GRACE");
    const portal = spawnPortal(requireRegion(fsm.regionId));
    fsm.portalLive = true;
    fsm.portalChargeTicks = PORTAL_CHARGE_TICKS_REQUIRED - 1;
    fsm.state = "PORTAL_SPAWNED";
    run.playerX = portal.position.x;
    run.playerY = portal.position.y;
    run.playerZ = portal.position.z;
    const region = fsm.regionIndex;
    for (let i = 0; i < 20; i += 1) h.step(1);
    expect(fsm.regionIndex).toBe(region + 1);
    expect(sim.world.run.phase).toBe("LEVEL_UP");
  });
});
