/**
 * The P3 gate's meta loop (`15-roadmap.md` P3 gate, headless half): the permanent build a run
 * carries is its tree's folded `buildEntries` (R-22.8), and it reaches the run. Two runs of one
 * tape that differ only in a `maxHealthPct` tree entry differ in the R-16.5 hash and in max
 * health; a run with no entry equals the base run in both.
 */
import { describe, expect, it } from "vitest";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import { treeByClass, type SkillTreeDef } from "@/content/skill-trees";
import type { InputFrame } from "@/core/input";
import { stepSimulation, type Sim } from "@/sim";
import type { HealthStore } from "@/sim/combat";
import { stateHash } from "@/sim/hash";
import { playerHandleOf } from "@/sim/player";

/** The Mage's first Ward node, a Max HP % passive next to the start node (R-22.8, R-22.13). */
const MAX_HP_NODE = "mage_ward_t1";
/** `MAX_HP_NODE`'s rank-1 `maxHealthPct`, read from its content record (R-22.19). */
const MAX_HP_NODE_PCT = (treeByClass("mage") as SkillTreeDef).nodes
  .find((n) => n.id === MAX_HP_NODE)!
  .entries!.find((e) => e.stat === "maxHealthPct")!.value;
/** A live mid-wave tick, so the hash covers a running world, not a tick-0 skeleton. */
const TAPE_TICKS = 300;
const SETUP = { ...P1_RUN_SETUP, runSeed: 0x93 };

/** The tape: one neutral frame per tick, a pure function of the tick. */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/** One run of the tape; `allocatedNodes` undefined is a profile with no tree read at all. */
function play(allocatedNodes?: Readonly<Record<string, number>>): Sim {
  const sim = createRunSim(
    SETUP,
    undefined,
    undefined,
    allocatedNodes === undefined ? {} : { allocatedNodes },
  );
  for (let t = 0; t < TAPE_TICKS; t += 1) stepSimulation(sim, 1, frame(t));
  return sim;
}

function maxHealth(sim: Sim): number {
  const handle = playerHandleOf(sim.world)!;
  const store = sim.world.stores.byName.get("Health") as HealthStore;
  return store.peek(handle)!.maxHealth;
}

describe("P3 meta loop: the tree's build entries reach the run (R-22.8, R-16.5, R-7.1)", () => {
  const base = play();
  const boosted = play({ [MAX_HP_NODE]: 1 });
  const empty = play({});

  it("R-22.8: the two runs differ only in buildEntries, a single maxHealthPct tree entry", () => {
    expect(base.world.progression.buildEntries).toEqual([]);
    expect(boosted.world.progression.buildEntries).toEqual([
      { stat: "maxHealthPct", mode: "pct", value: MAX_HP_NODE_PCT },
    ]);
    expect(boosted.world.progression.heartwoods).toEqual(base.world.progression.heartwoods);
    expect(boosted.world.progression.tunings).toEqual(base.world.progression.tunings);
    expect(boosted.world.tick).toBe(TAPE_TICKS);
    expect(base.world.tick).toBe(TAPE_TICKS);
  });

  it("R-16.5, R-7.1: the entry changes the hash and scales max health by (1 + pct)", () => {
    expect(stateHash(boosted.world)).not.toBe(stateHash(base.world));
    expect(maxHealth(boosted)).toBeCloseTo(maxHealth(base) * (1 + MAX_HP_NODE_PCT), 9);
  });

  it("R-22.8: a run with no entry equals the base run in hash and max health", () => {
    expect(stateHash(empty.world)).toBe(stateHash(base.world));
    expect(maxHealth(empty)).toBe(maxHealth(base));
  });
});
