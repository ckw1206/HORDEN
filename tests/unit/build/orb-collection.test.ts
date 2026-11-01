import { describe, expect, it } from "vitest";
import {
  createRunProgression,
  spawnXpOrbs,
  stepOrbCollection,
  xpToNext,
} from "@/sim/progression";
import { PICKUP_RADIUS_BASE_M } from "@/sim/progression";
import { TICKS_PER_SECOND } from "@/core/time";

/**
 * `R-9.3`/`R-9.4`/`R-9.7` — the drop and collection path: an enemy death creates
 * `dropCount` orbs; each tick the magnet is evaluated before the collection test,
 * collected orbs are summed and awarded once, and overflow carries forward.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

const DT = 1 / TICKS_PER_SECOND;

describe("sim/progression orb drops and collection", () => {
  it("R-9.3: an enemy death creates dropCount orbs at the orb's tier value", () => {
    const run = createRunProgression();
    run.playerX = 0;
    run.playerZ = 0;
    spawnXpOrbs(run, "basic", 1, undefined, 5, 0);
    expect(run.orbs).toHaveLength(1);
    expect(run.orbs[0]?.value).toBe(3);

    spawnXpOrbs(run, "elite", 1, 3, 5, 0);
    expect(run.orbs).toHaveLength(4); // 1 + 3
    expect(run.orbs[3]?.value).toBe(25);
  });

  it("R-9.4: collection pulls an orb inside the magnet radius and banks its XP", () => {
    const run = createRunProgression();
    spawnXpOrbs(run, "basic", 1, undefined, PICKUP_RADIUS_BASE_M - 0.1, 0);
    stepOrbCollection(run, 0, DT);
    expect(run.orbs).toHaveLength(0);
    expect(run.xpTotal).toBe(3);
  });

  it("R-9.3: several orbs collected in one tick are summed into a single award", () => {
    const run = createRunProgression();
    for (let i = 0; i < 3; i += 1) {
      spawnXpOrbs(run, "fast", 1, undefined, 1 + i * 0.1, 0);
    }
    const awards: number[] = [];
    stepOrbCollection(run, 0, DT, (event) => {
      if (event.kind === "XpAwarded") awards.push((event as { amount: number }).amount);
    });
    // One award of 2 + 2 + 2 = 6 XP (05 §2.4 step 4: one award per tick).
    expect(awards).toEqual([6]);
    expect(run.xpTotal).toBe(6);
  });

  it("R-9.7: an orb collected at the boundary crosses the threshold and carries the excess", () => {
    const run = createRunProgression();
    // An elite orb worth 25 XP when xpToNext(1) is 13: crosses the threshold and
    // carries 12 into level 2 (R-9.7).
    spawnXpOrbs(run, "elite", 1, undefined, 1, 0);
    stepOrbCollection(run, 0, DT);
    expect(run.level).toBe(2);
    expect(run.xpTotal).toBe(25 - xpToNext(1));
    expect(run.pendingLevelCount).toBe(1);
  });

  it("R-9.4: an orb outside the magnet radius stays in the world uncollected", () => {
    const run = createRunProgression();
    spawnXpOrbs(run, "basic", 1, undefined, PICKUP_RADIUS_BASE_M + 10, 0);
    stepOrbCollection(run, 0, DT);
    expect(run.orbs).toHaveLength(1);
    expect(run.xpTotal).toBe(0);
  });
});