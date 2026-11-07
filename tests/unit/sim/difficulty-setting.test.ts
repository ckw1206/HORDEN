/**
 * `R-11.5` / `R-16.5` — the run's difficulty setting reaches the sim: `RunConfig.difficulty`
 * becomes `World.difficultySetting`, the director's `D` and the spawned enemies' health read
 * it, and the state hash folds it. The same seed on Easy and on Hard must differ in all four.
 */
import { describe, expect, it } from "vitest";
import { DIFFICULTY_SETTING_MULT_EASY, DIFFICULTY_SETTING_MULT_HARD } from "@/content/balance";
import { healthStoreFor } from "@/sim/systems/health-system";
import { loadContent } from "@/content/registry";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const SEED = 0x5eed_0011;
const MAX_TICKS = 3000;

function build(difficulty: "Easy" | "Normal" | "Hard"): SimHarness {
  return makeSim({
    content: loadContent(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty,
  });
}

/** Step until the director has funded a request; return its `D` and the tick it appeared on. */
function firstSpawnD(harness: SimHarness): number {
  for (let i = 0; i < MAX_TICKS; i += 1) {
    harness.step(1);
    const requests = harness.sim.world.spawnRequests;
    if (requests.count > 0) return requests.ds[0]!;
  }
  throw new Error("no spawn request within the tick budget");
}

/** `Health.maxHealth` of the lowest-index non-player entity after `ticks` ticks. */
function firstEnemyMaxHealth(harness: SimHarness, ticks: number): number {
  harness.step(ticks);
  const store = healthStoreFor(harness.sim.world);
  const slots = [...store.slots()];
  // The player is allocated first, so it holds the lowest slot.
  const enemySlot = slots[1];
  if (enemySlot === undefined) throw new Error("no enemy spawned");
  return store.recordAt(enemySlot)!.maxHealth;
}

describe("the run's difficulty setting reaches the sim (R-11.5)", () => {
  it("RunConfig.difficulty becomes World.difficultySetting, in all three spellings", () => {
    expect(build("Easy").sim.world.difficultySetting).toBe("easy");
    expect(build("Normal").sim.world.difficultySetting).toBe("normal");
    expect(build("Hard").sim.world.difficultySetting).toBe("hard");
  });

  it("the same seed gives a different state hash on Easy and on Hard (R-16.5)", () => {
    const easy = build("Easy");
    const hard = build("Hard");
    expect(easy.hash()).not.toBe(hard.hash());
    // The control: the same setting twice is the same run.
    expect(build("Hard").hash()).toBe(hard.hash());
  });

  it("the director's D follows the setting: Hard scales above Easy by the setting factors", () => {
    const easyD = firstSpawnD(build("Easy"));
    const hardD = firstSpawnD(build("Hard"));
    expect(hardD).toBeGreaterThan(easyD);
    // Both are within the ramp of one setting factor: D at the first spawn is about the
    // factor itself, since little run time has passed.
    expect(easyD).toBeLessThan(1);
    expect(hardD).toBeGreaterThan(1);
    expect(DIFFICULTY_SETTING_MULT_HARD / DIFFICULTY_SETTING_MULT_EASY).toBeGreaterThan(1.5);
  });

  it("spawned enemies have more health on Hard than on Easy (R-11.6)", () => {
    const easyHp = firstEnemyMaxHealth(build("Easy"), 1500);
    const hardHp = firstEnemyMaxHealth(build("Hard"), 1500);
    expect(hardHp).toBeGreaterThan(easyHp);
  });
});
