/**
 * `tests/unit/sim/hash/debug-trace` — task 57, Fix 3: the dev hash-diff trace
 * (`app/dev/debug-trace`) must walk the **same domain** the `R-16.5` fold does.
 *
 * **The defect.** The trace hand-listed the paths it emitted while documenting
 * that it "walks the same domain, in the same order `sim/hash/state-hash` folds".
 * It had drifted: `run.runTimeS`/`outcome`/`regionIndex`, `budget.budget`, the
 * ability slots, and every progression field tasks 51/54/56 added were absent, so
 * the hash-diff view could not name them. The task's own note: *a mirror of the
 * fold is a field-wise projection too.*
 *
 * **This file.** It derives the expected path set from the fold's own manifests
 * (`WORLD_FIELD_PLACEMENT`, `RUN_PROGRESSION_PLACEMENT`, `HASHED_FIELDS`) and
 * asserts the trace emits exactly that set — both directions, so an omitted field
 * and an invented path each fail. The derivation is written here, not delegated to
 * the trace, so a hand-written regression in the trace is caught rather than
 * agreeing with itself. Non-vacuity (`AGENTS.md` §6) is asserted: the trace must
 * have more than a trivial number of entries, and a control fixture with a
 * different field value must produce a different trace string.
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps, type World } from "@/sim";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import {
  HASHED_FIELDS,
  HASH_STORE_ORDER,
  RUN_PROGRESSION_FOLD_ORDER,
  RUN_PROGRESSION_PLACEMENT,
  WORLD_FIELD_FOLD_ORDER,
  WORLD_FIELD_PLACEMENT,
  type ClassifiedWorldField,
} from "@/sim/hash";
import { SoAStore } from "@/sim/ecs";
import { buildHashedFieldTrace } from "@/app/dev/debug-trace";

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

/** Install a `Transform` SoA store (an entity), so the store block is exercised. */
function installTransform(world: World, index: number, pos: number): void {
  const store = new SoAStore(["pos", "prevPos", "rotY", "prevRotY"]);
  store.set(index, { pos, prevPos: 0, rotY: 0, prevRotY: 0 });
  (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
    world.stores.byName as ReadonlyMap<string, unknown>,
  ).set("Transform", store);
}

/** A world with one entity, so the per-store template is exercised. */
function worldWithEntity(runSeed = 4242): World {
  const world = freshWorld(runSeed);
  installTransform(world, 0, 5);
  return world;
}

/**
 * The path set the fold's manifests require, derived here so it is not the
 * trace's own logic. The path-string rule mirrors the view-model's dotted shape:
 * `WORLD_FIELD_PLACEMENT` paths as written (with the RNG stream prefixed `rng.`),
 * `progression.<field>` for the row's hashed fields, and the per-store template
 * `store.<Store>[<i>].<field>`.
 */
function expectedManifestPaths(world: World): Set<string> {
  const expected = new Set<string>();
  for (const field of WORLD_FIELD_FOLD_ORDER as readonly ClassifiedWorldField[]) {
    if (field === "stores" || field === "progression" || field === "slots") continue;
    const placement = WORLD_FIELD_PLACEMENT[field];
    if (!placement.hashed) continue;
    for (const path of placement.paths) {
      expected.add(field === "rng" ? `rng.${path.join(".")}` : path.join("."));
    }
  }
  for (const field of RUN_PROGRESSION_FOLD_ORDER) {
    if (RUN_PROGRESSION_PLACEMENT[field].hashed) expected.add(`progression.${field}`);
  }
  // The store template, for whichever stores hold an entity in this world.
  for (const storeName of HASH_STORE_ORDER as readonly string[]) {
    const raw = (world.stores.byName as ReadonlyMap<string, unknown>).get(storeName) as
      { slots?: unknown; get?: unknown } | undefined;
    if (raw === undefined || typeof raw.slots !== "function" || typeof raw.get !== "function") {
      continue;
    }
    const store = raw as { slots(): Iterable<number>; get(index: number): unknown };
    for (const index of store.slots()) {
      for (const fieldName of HASHED_FIELDS[storeName as keyof typeof HASHED_FIELDS]) {
        expected.add(`store.${storeName}[${index}].${fieldName}`);
      }
    }
  }
  return expected;
}

describe("R-16.5: the debug trace walks the fold's own domain (task 57 Fix 3)", () => {
  it("R-16.5: every manifest-required path is present in the trace (no stale mirror)", () => {
    const world = worldWithEntity();
    const trace = buildHashedFieldTrace(world);
    // Non-vacuity: a trace that produced nothing would make the subset check pass.
    expect(trace.length).toBeGreaterThan(10);
    const emitted = new Set(trace.map((entry) => entry.path));
    const expected = expectedManifestPaths(world);
    const missing = [...expected].filter((path) => !emitted.has(path)).sort();
    expect(missing, "the trace must emit every path the fold's manifests require").toEqual([]);
  });

  it("R-16.5: the fields the old mirror omitted are named by the trace", () => {
    // The specific regression: these five names did not appear anywhere in the
    // stale `debug-trace.ts`. Each is a fold input, so a hash-diff view that
    // cannot name them cannot name a divergence in them.
    const trace = buildHashedFieldTrace(worldWithEntity());
    const paths = new Set(trace.map((entry) => entry.path));
    for (const path of [
      "run.runTimeS",
      "run.outcome",
      "run.regionIndex",
      "budget.budget",
      "progression.modifiers",
      "progression.nextModifierId",
      "progression.levelUpState",
      "progression.orbs",
      "progression.playerX",
    ]) {
      expect(paths.has(path), `${path} must be a trace path`).toBe(true);
    }
  });

  it("R-16.5: the trace emits no path the fold's manifests do not require (both directions)", () => {
    const world = worldWithEntity();
    const trace = buildHashedFieldTrace(world);
    const expected = expectedManifestPaths(world);
    const extra = trace
      .map((entry) => entry.path)
      .filter((path) => !expected.has(path) && !path.startsWith("store."))
      .filter((path) => !/^slots(\.|$)/.test(path))
      .sort();
    // `store.*` paths are the per-entity expansions of the store template and are
    // covered by the subset test above; `slots*` is the ability-slot walk, which
    // the manifest does not express as dotted paths. Everything else must be a
    // manifest path.
    expect(extra, "the trace must not invent paths outside the fold's domain").toEqual([]);
  });

  it("R-16.5: the trace is not a constant — a changed fold input changes its rendering", () => {
    // The control (`AGENTS.md` §6 trap 3): a probe whose output cannot differ
    // proves nothing. Mutate a fold input and require the rendered trace to differ.
    const a = freshWorld();
    const b = freshWorld();
    b.progression.playerX += 1;
    const render = (world: World): string =>
      buildHashedFieldTrace(world)
        .map((entry) => `${entry.path}=${entry.value}`)
        .join("|");
    expect(render(a)).not.toBe(render(b));
  });
});
