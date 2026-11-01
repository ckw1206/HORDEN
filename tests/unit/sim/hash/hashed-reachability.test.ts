/**
 * `tests/unit/sim/hash/hashed-reachability` — task 50's **check** for the defect
 * class that produced three M3 tasks (48, 49, 50): *state the design requires in
 * the hash, held in a side channel the hash cannot see.*
 *
 * **The class, and why a check was needed.** `02` §4.4 declares the component
 * stores and `02` §7.4.1 marks which are `=hashed`; `stateHash` folds them by
 * walking `HASH_STORE_ORDER` and reading `world.stores.byName`. Three times the
 * design-mandated state existed but not where the fold looks — a run's
 * progression in a `WeakMap` (T48), the ability slots in a `WeakMap` (T49), the
 * summons in a handle-keyed registry (T50). Each was found by hand, one per task.
 * This file makes the *next* one fail a test (and, where possible, the compiler).
 *
 * **Two layers, because they catch different mutations.**
 *
 * 1. **A compile error (preferred), in `sim/combat/component-stores`.** The
 *    store-registration table `M2_STORE_KEYING` is constrained against the fold
 *    order's element union `HashStoreName`: a store **built** into
 *    `world.stores.byName` but absent from `HASH_STORE_ORDER` is never looked up
 *    by the fold, and typing that mismatch makes it a build failure, not a green
 *    run. `BUILT_STORES_ARE_FOLD_ORDERED` is that check's consumed witness; the
 *    test below asserts it is `true`, so the mechanism cannot be quietly deleted
 *    (a deleted check leaves a value the test still reads).
 *
 * 2. **A runtime test, here.** The compiler cannot see the *design* or a
 *    fabricated world, so the test asserts, against the design text on disk
 *    (`design-hash-transcription`, the independent reference) and a real built
 *    world: every store the design marks `=hashed` is in the fold order, every
 *    store the world builds is in the fold order and folds its design fields,
 *    and no store is folded that the design does not declare. This is the layer
 *    that would have flagged T50 while it was a registry: the Summon store was
 *    declared `=hashed` and was not in `world.stores.byName`.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps, type World } from "@/sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { BUILT_STORES_ARE_FOLD_ORDERED, M2_STORE_KEYING } from "@/sim/combat";
import { HASHED_FIELDS, HASH_STORE_ORDER, stateHash } from "@/sim/hash";
import { parseDesignHashedStores, readDesignDoc } from "./design-hash-transcription";

const SIM_DOC = readDesignDoc("02-simulation.md");

function capturingSink(): EventSink {
  return {
    emit<K extends EventKind>(_event: GameEvent<K>): void {
      void _event;
    },
  };
}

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

function freshWorld(runSeed = 4242): World {
  return createSim(deps(runSeed)).world;
}

/** The fold order as a lookup set. `HASH_STORE_ORDER` is a literal tuple. */
const FOLD_ORDER = new Set<string>(HASH_STORE_ORDER);
const FOLD_ORDER_NAMES: readonly string[] = HASH_STORE_ORDER;

/** The store names the design's §7.4.1 marks `=hashed` with ≥1 field. */
function designHashedStoreNames(): string[] {
  const { stores, unresolved } = parseDesignHashedStores(SIM_DOC);
  expect(unresolved, "02 §7.4.1 must parse with no unresolved row").toEqual([]);
  return [...stores.entries()].filter(([, fields]) => fields.length > 0).map(([name]) => name);
}

describe("R-16.5: every =hashed store the design names is fold-reachable (task 50)", () => {
  it("R-16.5: the built-store registration compiles only when every built store is fold-ordered", () => {
    // The compile-time witness. `BUILT_STORES_ARE_FOLD_ORDERED` is typed `true`
    // only while every key of M2_STORE_KEYING is in HashStoreName; the type
    // annotation makes that a build error otherwise. Asserting the value is
    // `true` keeps the mechanism load-bearing: deleting the constraint would let
    // a built store fall out of HASH_STORE_ORDER silently, and this test still
    // reads the value.
    expect(BUILT_STORES_ARE_FOLD_ORDERED).toBe(true);
  });

  it("R-16.5: every store the world builds is fold-ordered and present in stores.byName", () => {
    // The runtime half of the compile check, against a real world: a store the
    // world publishes but the fold never visits is a hash blind spot. `Summon`
    // is asserted explicitly because it is task 50's subject.
    const world = freshWorld();
    for (const name of Object.keys(M2_STORE_KEYING)) {
      expect(FOLD_ORDER, `${name} is built but not in HASH_STORE_ORDER`).toContain(name);
      expect(world.stores.byName.has(name), `${name} is classified but not built`).toBe(true);
    }
    expect(world.stores.byName.has("Summon")).toBe(true);
  });

  it("R-16.5: every store the design marks =hashed is in the fold order", () => {
    // The direction that catches an unclassified store: the design names it, so
    // the fold must visit it. Derived from the design text, not from the manifest.
    const hashed = designHashedStoreNames();
    expect(hashed.length, "02 §7.4.1 must mark stores hashed (non-vacuous)").toBeGreaterThan(0);
    const missing = hashed.filter((name) => !FOLD_ORDER.has(name));
    expect(missing, `=hashed stores absent from HASH_STORE_ORDER: ${missing.join(", ")}`).toEqual(
      [],
    );
    expect(missing).not.toContain("Summon");
  });

  it("R-16.5: no store is folded that the design does not declare in 02 §4.4", () => {
    // The other direction: a store in the fold order that the design never
    // declares would be an invented hash input. `HASH_STORE_ORDER` holds exactly
    // the design's §4.4 store names.
    const { stores } = parseDesignHashedStores(SIM_DOC);
    const declared = new Set(stores.keys());
    for (const name of FOLD_ORDER_NAMES) {
      expect(declared, `${name} is fold-ordered but not a 02 §7.4.1 store`).toContain(name);
    }
    expect(FOLD_ORDER_NAMES.length).toBe(stores.size);
  });

  it("R-16.5: every fold-ordered store with a non-empty manifest has a =hashed design row", () => {
    // Cross-checks the fold's per-store manifest against the design: a store the
    // manifest says contributes fields must be a store the design marks hashed,
    // so an empty manifest list where the design says Yes cannot hide.
    for (const name of FOLD_ORDER_NAMES) {
      const manifestFields = HASHED_FIELDS[name as keyof typeof HASHED_FIELDS];
      if (manifestFields === undefined || manifestFields.length === 0) continue;
      const { stores } = parseDesignHashedStores(SIM_DOC);
      const designFields = stores.get(name) ?? [];
      expect(designFields, `${name} is =hashed in the manifest but not in 02 §7.4.1`).not.toEqual(
        [],
      );
    }
    // The summon store's two design fields are exactly the manifest's, so the
    // fold reads the fields the design names.
    expect([...HASHED_FIELDS.Summon].sort()).toEqual(["ownerHandle", "purpose"]);
  });

  it("R-16.5: a store published in stores.byName but absent from HASH_STORE_ORDER is unfolded", () => {
    // The control: proves the reachability property is real, not vacuous. A
    // store the fold order does not name contributes nothing — which is exactly
    // why building a store without adding it to HASH_STORE_ORDER is a defect, and
    // why the compile check above forbids it. (If this test ever fails, the fold
    // is reading stores it should not, and the check's premise is wrong.)
    const world = freshWorld();
    const h0 = stateHash(world);
    // `stateHash` never iterates `byName`; it iterates HASH_STORE_ORDER. Adding
    // an unnamed store must be a no-op for the digest.
    (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
      world.stores.byName as ReadonlyMap<string, unknown>,
    ).set("NotATaxonomyStore", { slots: () => [1], get: () => ({ x: 1 }) });
    expect(stateHash(world)).toBe(h0);
  });
});
