// `02` §9.1 / R-24.5: the render snapshot carries each XP orb's value at spawn in `orbValues`,
// aligned with the entity rows, and 0 on every other row.
import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { createRngStreams } from "@/core/rng";
import { createSim, type SimDeps } from "@/sim";
import { progressionFor, spawnHealGlobe, spawnXpOrbs } from "@/sim/progression";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";

function sim() {
  const deps: SimDeps = {
    rng: { create: (seed: number) => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: () => undefined },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "emberling",
      runSeed: 7,
      metaStats: {},
    },
  };
  return createSim(deps);
}

describe("RenderSnapshot.orbValues (02 §9.1, R-24.5)", () => {
  it("carries each XP orb's value and 0 for the heal globe and every other row", () => {
    const s = sim();
    const run = progressionFor(s.world);
    const values = [3, 17, 40];
    for (let i = 0; i < values.length; i += 1) spawnXpOrbs(run, "basic", 1, 1, i, 5);
    for (let i = 0; i < values.length; i += 1) run.orbs[i]!.value = values[i]!;
    spawnHealGlobe(run, 10, 9, 5);

    const snap = publishRenderSnapshot(s, 0);
    const rows = snap.entityHandles.length;
    expect(snap.orbValues?.length).toBe(rows);
    const orbs: number[] = [];
    let globes = 0;
    for (let i = 0; i < rows; i += 1) {
      const kind = snap.entities[i * 7 + 5]!;
      const value = snap.orbValues![i]!;
      if (kind === MESH_KIND.XP_ORB) orbs.push(value);
      else {
        expect(value, `row ${i} (mesh kind ${kind}) is not an XP orb`).toBe(0);
        if (kind === MESH_KIND.HEAL_GLOBE) globes += 1;
      }
    }
    expect(orbs).toEqual(values);
    expect(globes).toBe(1);
  });
});
