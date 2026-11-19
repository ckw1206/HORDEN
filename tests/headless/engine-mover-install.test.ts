// D-529, D-550: every run resolves enemy steps through the engine, and the player's steps through the same mover. `initPhysics` installs the mover, the
// headless setup calls it, and a stress-scene run reaches it for every enemy step. A run built
// before `initPhysics` would use the stock slide, which is why the app awaits it at boot.
import { afterEach, describe, expect, it } from "vitest";
import { enemyMoveBackend, setEnemyMoveBackend, type EnemyMoveBackend } from "@/sim/world";
import { EngineEnemyMoveBackend, initPhysics } from "@/sim/physics";
import {
  STRESS_LOAD_ON,
  buildStressScene,
  loadStressTape,
  stepStress,
} from "../fixtures/replays/stress.scene";

const installed = enemyMoveBackend();
afterEach(() => setEnemyMoveBackend(installed));

describe("the engine mover is installed for every run (D-529)", () => {
  it("initPhysics installed the engine's mover in the test setup", () => {
    expect(installed).toBeInstanceOf(EngineEnemyMoveBackend);
  });

  it("initPhysics installs only when no mover is installed, and is safe to call again", async () => {
    setEnemyMoveBackend(null);
    await initPhysics();
    expect(enemyMoveBackend()).toBeInstanceOf(EngineEnemyMoveBackend);
    const custom: EnemyMoveBackend = enemyMoveBackend()!;
    await initPhysics();
    expect(enemyMoveBackend(), "a second call keeps the installed mover").toBe(custom);
  });

  it("a stress run moves enemies and bosses' steps through the installed mover", () => {
    const inner = installed as EngineEnemyMoveBackend;
    let moves = 0;
    setEnemyMoveBackend({
      move: (...a) => {
        moves += 1;
        inner.move(...a);
      },
      moveBoss: (...a) => inner.moveBoss(...a),
      bossFeelerBlocked: (...a) => inner.bossFeelerBlocked(...a),
      slidePlayerAxis: (...a) => inner.slidePlayerAxis(...a),
    });
    const { tape } = loadStressTape();
    const scene = buildStressScene(STRESS_LOAD_ON);
    for (let i = 0; i < 120; i += 1) stepStress(scene, tape);
    expect(moves, "enemy steps reached the installed mover").toBeGreaterThan(1000);
  });

  it("a stress run takes the player's steps through the installed mover (D-550)", () => {
    // `env.region` is what sends the player to the mover: unset, the count is 0 and this fails.
    const inner = installed as EngineEnemyMoveBackend;
    let axes = 0;
    setEnemyMoveBackend({
      move: (...a) => inner.move(...a),
      moveBoss: (...a) => inner.moveBoss(...a),
      bossFeelerBlocked: (...a) => inner.bossFeelerBlocked(...a),
      slidePlayerAxis: (...a) => {
        axes += 1;
        return inner.slidePlayerAxis(...a);
      },
    });
    const { tape } = loadStressTape();
    const scene = buildStressScene(STRESS_LOAD_ON);
    for (let i = 0; i < 120; i += 1) stepStress(scene, tape);
    expect(axes, "two axis steps per player tick").toBeGreaterThanOrEqual(120);
  });

  it("control: with no mover installed the run takes the stock slide and calls no engine", () => {
    const inner = installed as EngineEnemyMoveBackend;
    const world = inner.worldFor;
    let engineCalls = 0;
    inner.worldFor = (...a) => {
      engineCalls += 1;
      return world.apply(inner, a);
    };
    try {
      setEnemyMoveBackend(null);
      const { tape } = loadStressTape();
      const scene = buildStressScene(STRESS_LOAD_ON);
      for (let i = 0; i < 30; i += 1) stepStress(scene, tape);
      expect(engineCalls).toBe(0);
    } finally {
      inner.worldFor = world;
    }
  });
});
