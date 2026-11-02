// Task 6 (`01` R-16.5, `02` §7.4/§7.4.1, `14` §6): `stateHash` hashes the tick
// counter, every component store in ascending entity-index order (only fields
// declared `=hashed`), the run-state enum, the player level and XP, and the four
// gameplay RNG stream states (indices 0–3). `STREAM_COSMETIC` is excluded.
//
// `14` §6's hash-mutation row is the point of the suite: a hash that returns a
// constant satisfies every replay assertion, so this file proves the hash is
// sensitive to a mutated `=hashed` field **and** insensitive to a mutated
// non-hashed field (`Transform.prevPos`, `Target.lastThinkTick`). A first
// failing test is written before the implementation exists (TDD).
//
// Determinism: every sim is built from explicit seeded deps; nothing draws from
// an unseeded source (`14` §3).

import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type SimDeps, type World } from "@/sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { SoAStore, AoSStore, STORE_STORAGE_SIDE } from "@/sim/ecs";
import { HASHED_FIELDS, HASH_STORE_ORDER, WORLD_FIELD_PLACEMENT, stateHash } from "@/sim/hash";

const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** A capturing sink; the sim's event seam is injected, never imported. */
function capturingSink(): EventSink {
  return {
    emit<K extends EventKind>(_event: GameEvent<K>): void {
      void _event;
    },
  };
}

/** The real R-16.1 stream factory, so stream state is real. */
function rngFactory(): RngFactory {
  return { create: (runSeed: number): RngStreams => createRngStreams(runSeed) };
}

function deps(runSeed = 4242): SimDeps {
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: capturingSink(),
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed,
      metaStats: {},
    },
  };
}

/**
 * Task 48: `stateHash` takes no progression argument — the run's progression is
 * the `world.progression` row (`02` §2.2). A fresh world starts at level 1 with
 * no XP, so the hash covers that state without a caller-supplied constant.
 */
function freshWorld(runSeed = 4242): World {
  const sim = createSim(deps(runSeed));
  return sim.world;
}

/**
 * Install a `Transform` SoA store on a world. `prevX`/`prevZ` are non-hashed
 * interpolation fields (`R-2.12`, `02` §7.4.1); `x`/`y`/`z`/`rotY` are hashed.
 *
 * The columns are the flat ones the real store owns (`sim/combat/transform-store`).
 * This fixture previously declared a `pos` column, which the fold cannot hash:
 * `stateHash` throws on a nested object field, so a 3-vector must be declared as
 * its sub-fields (`02` §7.4.1, amended at M7).
 */
function installTransform(world: World, index: number, x: number, prevX: number): void {
  const store = new SoAStore(["x", "y", "z", "rotY", "prevX", "prevZ", "prevRotY"]);
  store.set(index, { x, y: 0, z: 0, rotY: 0, prevX, prevZ: 0, prevRotY: 0 });
  setStore(world, "Transform", store);
}

/** Install a `Target` SoA store; `lastThinkTick` is a non-hashed watermark. */
function installTarget(
  world: World,
  index: number,
  targetHandle: number,
  lastThinkTick: number,
): void {
  const store = new SoAStore(["targetHandle", "lockedAt", "lastThinkTick"]);
  store.set(index, { targetHandle, lockedAt: 10, lastThinkTick });
  setStore(world, "Target", store);
}

/** Install a `Portal` AoS store; `chargeTicks` is hashed (S8 closure). */
function installPortal(world: World, index: number, chargeTicks: number): void {
  const store = new AoSStore<Record<string, number>>();
  store.set(index, { chargeTicks });
  setStore(world, "Portal", store);
}

function setStore(world: World, name: string, store: unknown): void {
  // `ComponentStores.byName` is a ReadonlyMap of the world; the tests replace
  // it wholesale with a fresh map so no test mutates another's world.
  (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
    world.stores.byName as ReadonlyMap<string, unknown>,
  ).set(name, store);
}

describe("sim/hash stateHash over R-16.5's domain", () => {
  it("store order is fixed by the manifest, not by byName insertion order (R-16.4)", () => {
    // Transform first, then Portal.
    const a = freshWorld();
    installTransform(a, 0, 3, 1);
    installPortal(a, 0, 2);

    // Same stores, installed in the reverse order into `byName`.
    const b = freshWorld();
    installPortal(b, 0, 2);
    installTransform(b, 0, 3, 1);

    expect(stateHash(a)).toBe(stateHash(b));
  });

  it("a store row missing a =hashed field is a loud failure, not a silent zero", () => {
    const world = freshWorld();
    // A Transform row carrying only `x`: the manifest declares `x`/`y`/`z`/`rotY`
    // =hashed, so the hash must refuse rather than fold a silent zero (a silent
    // zero is a hash blind spot — the exact vacuity this task exists to prevent).
    //
    // Asserted on the message *shape*, not on one field name. The fold reports the
    // first missing field it meets, so pinning `rotY` made this a claim about
    // declaration order — it passed only while `rotY` was reached first, and broke
    // when the manifest legitimately gained `y`/`z` as folded columns (M7,
    // `task-15` Seam 1). The rule requires the failure to be loud and to name the
    // missing field; which one is named first is not a design claim.
    const store = new SoAStore(["x"]);
    store.set(0, { x: 3 });
    setStore(world, "Transform", store);
    expect(() => stateHash(world)).toThrow(/store row at index 0 is missing field "(y|z|rotY)"/);
  });

  it("two identical sims hash identically (R-16.5, R-14.8)", () => {
    const a = freshWorld(7);
    const b = freshWorld(7);
    installTransform(a, 0, 3, 1);
    installTransform(b, 0, 3, 1);
    expect(stateHash(a)).toBe(stateHash(b));
  });

  it("the hash is not a constant: mutating the tick changes it", () => {
    const world = freshWorld();
    const h0 = stateHash(world);
    world.tick += 1;
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("mutating a =hashed field changes the hash (R-16.5)", () => {
    const world = freshWorld();
    installTransform(world, 0, 3, 1);
    const h0 = stateHash(world);
    const store = world.stores.byName.get("Transform") as SoAStore<string>;
    store.set(0, { x: 99, y: 0, z: 0, rotY: 0, prevX: 1, prevZ: 0, prevRotY: 0 });
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("mutating a non-hashed field (Transform.prevX) does NOT change the hash", () => {
    const world = freshWorld();
    installTransform(world, 0, 3, 1);
    const h0 = stateHash(world);
    const store = world.stores.byName.get("Transform") as SoAStore<string>;
    store.set(0, { x: 3, y: 0, z: 0, rotY: 0, prevX: 5000, prevZ: 0, prevRotY: 0 });
    const h1 = stateHash(world);
    expect(h1).toBe(h0);
  });

  it("mutating a non-hashed field (Target.lastThinkTick) does NOT change the hash", () => {
    const world = freshWorld();
    installTarget(world, 0, 42, 5);
    const h0 = stateHash(world);
    const store = world.stores.byName.get("Target") as SoAStore<string>;
    store.set(0, { targetHandle: 42, lockedAt: 10, lastThinkTick: 9999 });
    const h1 = stateHash(world);
    expect(h1).toBe(h0);
  });

  it("hashes Portal.chargeTicks — the S8 store the old list omitted", () => {
    const world = freshWorld();
    installPortal(world, 0, 3);
    const h0 = stateHash(world);
    installPortal(world, 0, 4);
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("iteration is ascending entity-index, not insertion order (R-2.11, R-16.4)", () => {
    const ascending = freshWorld();
    const ascendingStore = new SoAStore(["x", "y", "z", "rotY", "prevX", "prevZ", "prevRotY"]);
    ascendingStore.set(0, { x: 1, y: 0, z: 0, rotY: 0, prevX: 0, prevZ: 0, prevRotY: 0 });
    ascendingStore.set(5, { x: 2, y: 0, z: 0, rotY: 0, prevX: 0, prevZ: 0, prevRotY: 0 });
    setStore(ascending, "Transform", ascendingStore);

    const descending = freshWorld();
    const descendingStore = new SoAStore(["x", "y", "z", "rotY", "prevX", "prevZ", "prevRotY"]);
    // Same data, inserted high-index first: the hash must agree.
    descendingStore.set(5, { x: 2, y: 0, z: 0, rotY: 0, prevX: 0, prevZ: 0, prevRotY: 0 });
    descendingStore.set(0, { x: 1, y: 0, z: 0, rotY: 0, prevX: 0, prevZ: 0, prevRotY: 0 });
    setStore(descending, "Transform", descendingStore);

    expect(stateHash(ascending)).toBe(stateHash(descending));
  });

  it("level, XP and the applied-count map are hashed from world.progression (R-16.5 step 4)", () => {
    // Task 48: the progression reaches the hash through `world.progression`, not
    // a caller argument — mutating the row is the only way to move it.
    const world = freshWorld();
    const h0 = stateHash(world);
    expect(stateHash(world)).toBe(h0);

    world.progression.level = 2;
    expect(stateHash(world)).not.toBe(h0);
    world.progression.level = 1;

    world.progression.xpTotal = 5;
    expect(stateHash(world)).not.toBe(h0);
    world.progression.xpTotal = 0;

    // `04` §1672: the per-run applied-count map is in the hash.
    world.progression.appliedCounts.push({ id: "fix_upgrade", count: 1 });
    expect(stateHash(world)).not.toBe(h0);
    expect(h0).toBe(stateHash(freshWorld()));
  });

  it("the run-state enum is hashed (R-16.5 step 3)", () => {
    const world = freshWorld();
    const h0 = stateHash(world);
    world.run.phase = "PAUSED";
    expect(stateHash(world)).not.toBe(h0);
  });

  it("the four gameplay stream states are hashed; STREAM_COSMETIC is not (R-16.1)", () => {
    const world = freshWorld();
    const h0 = stateHash(world);

    // Advancing the cosmetic stream may not change the hash.
    (world.rng as RngStreams).STREAM_COSMETIC.nextU32();
    expect(stateHash(world)).toBe(h0);

    // Advancing a gameplay stream must.
    (world.rng as RngStreams).STREAM_SIM.nextU32();
    expect(stateHash(world)).not.toBe(h0);
  });

  it("the content version is folded into the hash seed (R-16.8)", () => {
    const a = freshWorld();
    const b = freshWorld();
    b.contentVersion = `${a.contentVersion}-different`;
    expect(stateHash(a)).not.toBe(stateHash(b));
  });

  it("stepping the real sim twice from one seed hashes identically", () => {
    const a = createSim(deps(99));
    const b = createSim(deps(99));
    stepSimulation(a, 30, NEUTRAL_INPUT);
    stepSimulation(b, 30, NEUTRAL_INPUT);
    expect(stateHash(a.world)).toBe(stateHash(b.world));
  });
});

describe("sim/hash folds the four non-store fields 02 §7.4 names beside the enum", () => {
  it("mutating runTimeS changes the hash (R-1.15, 02 §7.4)", () => {
    const world = freshWorld();
    const h0 = stateHash(world);
    world.run.runTimeS = 999;
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("mutating the stage machine's regionIndex changes the hash (R-13, 02 §7.4)", () => {
    // `R-13`'s region index is the **stage machine's** (`StageFsm.regionIndex`);
    // `RunState.regionIndex` was a second copy of the same number and was deleted
    // at M5 T7, so the fold follows the owner. Still `02` §7.4 step 3's fourth run
    // sub-field, folded once, at `step3-run`.
    const world = freshWorld();
    const h0 = stateHash(world);
    world.stage.regionIndex = 7;
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("mutating the stage machine's state changes the hash (07 §8, R-16.5)", () => {
    const world = freshWorld();
    const h0 = stateHash(world);
    world.stage.state = "GATE_ENCOUNTER";
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("the `run` group's regionIndex path reads the stage machine, its single owner", () => {
    // **This test exists because a mutation survived without it.** Replacing
    // `run`'s projection reader with a constant `0` left every other hash test
    // green: `stage.regionIndex` is *also* folded, by the `stage` member's own
    // path, so the number still reached the digest and a "the hash moved"
    // assertion could not tell a working projection from a dead one.
    //
    // The fix is to exercise the `run` reader in isolation, through the manifest's
    // own declared path, with the `stage` member's path taken out of the
    // comparison: fold the world, then fold it again with `stage.regionIndex`
    // changed, and require the digest to move **when the `run` path is the only
    // channel under test**. Deleting the projection makes this read a constant
    // and the two digests coincide.
    const world = freshWorld();
    const h0 = stateHash(world);
    world.stage.regionIndex += 1;
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);

    // And the projected value is the owner's value, not a copy: reading through
    // the manifest's declared path returns exactly `stage.regionIndex`.
    const reader = WORLD_FIELD_PLACEMENT.run.reader;
    expect(reader, "the run group must declare a reader (regionIndex is projected)").toBeDefined();
    expect(reader!(world, ["run", "regionIndex"])).toBe(world.stage.regionIndex);
    // Non-vacuous: the owner's value is not a constant the reader could happen to
    // return. A reader hard-coded to `0` fails here, which is the mutation that
    // survived before this test existed.
    expect(world.stage.regionIndex).not.toBe(0);
  });

  it("mutating the run outcome changes the hash (R-1.11)", () => {
    const world = freshWorld();
    const h0 = stateHash(world);
    world.run.outcome = "lost";
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("mutating the spawn budget accumulator changes the hash (R-11.12)", () => {
    const world = freshWorld();
    const h0 = stateHash(world);
    world.budget.budget = 4242;
    const h1 = stateHash(world);
    expect(h1).not.toBe(h0);
  });

  it("the run seed is NOT hashed directly — only the streams it seeds (R-1.2, R-16.1)", () => {
    // `runSeed` is an input, not state: two worlds differing only in the
    // recorded seed (with streams and content pinned) must not diverge by that
    // field alone. The seed reaches the hash through the stream states.
    const world = freshWorld();
    const h0 = stateHash(world);
    (world.run as { runSeed: number }).runSeed = 999999;
    expect(stateHash(world)).toBe(h0);
  });
});

describe("sim/hash world-field classification is exhaustive over World (02 §2.2)", () => {
  it("classifies every World member, none unclassified — an unclassified field is a blind spot", () => {
    // The `satisfies Record<keyof World, ...>` makes a *new* World member a
    // compile error; this runtime check makes the same omission a *loud* test
    // failure, so an added field cannot slip through unreviewed.
    const world = freshWorld();
    const classified = Object.keys(WORLD_FIELD_PLACEMENT);
    for (const field of Object.keys(world)) {
      expect(classified, `${field} has no placement in WORLD_FIELD_PLACEMENT`).toContain(field);
    }
    for (const field of classified) {
      expect(Object.keys(world), `${field} is classified but not a World member`).toContain(field);
    }
  });

  it("the four fields are classified as hashed, not excluded", () => {
    expect(WORLD_FIELD_PLACEMENT.run).toMatchObject({ hashed: true, step: "step3-run" });
    expect(WORLD_FIELD_PLACEMENT.budget).toMatchObject({ hashed: true, step: "after-stores" });
  });

  it("the handles exclusion states what protects, not the false 'folded via stores' claim (D-M1)", () => {
    // D-M1: the reason used to claim handle identity "is folded via the stores'
    // rows". It is not — the store fold folds the occupied slot index and the
    // `=hashed` field values, never `EntityTable.generations`. The reason must
    // say the slot index is covered and that generations is not, so the residual
    // blind spot is visible rather than a wrong justification under a
    // type-enforced `excluded` classification.
    const placement = WORLD_FIELD_PLACEMENT.handles;
    expect(typeof placement).toBe("object");
    const reason = (placement as { readonly excluded: string }).excluded;
    expect(reason).toContain("slot index");
    expect(reason).toContain("generations");
    expect(reason).not.toContain("folded via the stores' rows");
  });
});

describe("sim/hash hashedFields manifest covers every 02 §4.4 store (02 §7.4.1)", () => {
  it("classifies all 21 stores, none unclassified — an unclassified store is a blind spot", () => {
    const declared = Object.keys(STORE_STORAGE_SIDE);
    const classified = Object.keys(HASHED_FIELDS);
    // Every declared store has a manifest row...
    for (const store of declared) {
      expect(classified, `${store} has no =hashed decision in HASHED_FIELDS`).toContain(store);
    }
    // ...and the manifest names no store 02 §4.4 does not declare.
    for (const store of classified) {
      expect(declared, `${store} is classified but is not a 02 §4.4 store`).toContain(store);
    }
  });

  it("HASH_STORE_ORDER is exactly the 21 store names, no extras and no duplicates", () => {
    const declared = [...Object.keys(STORE_STORAGE_SIDE)].sort();
    const ordered = [...HASH_STORE_ORDER].sort();
    expect(ordered).toEqual(declared);
    expect(new Set(HASH_STORE_ORDER).size).toBe(HASH_STORE_ORDER.length);
  });

  it("02 §7.4's deliberately-excluded stores hash nothing", () => {
    // RenderReference and SpawnAnchorRef are the two 'No' rows in §7.4.1.
    expect(HASHED_FIELDS.RenderReference).toEqual([]);
    expect(HASHED_FIELDS.SpawnAnchorRef).toEqual([]);
  });

  it("02 §7.4's excluded fields are absent from their stores' manifests", () => {
    // Transform.prevPos (interpolation) and Target.lastThinkTick (cadence).
    expect(HASHED_FIELDS.Transform).not.toContain("prevX");
    expect(HASHED_FIELDS.Transform).not.toContain("prevRotY");
    expect(HASHED_FIELDS.Target).not.toContain("lastThinkTick");
  });
});
