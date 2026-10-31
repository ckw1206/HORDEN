/**
 * `tests/unit/sim/hash/hashed-coverage` — the check that makes a `=hashed`
 * classification **load-bearing** (`AGENTS.md` §3: "A rule with no check is a
 * rule that will be dropped silently"; the D-H1 defect this task closes).
 *
 * **The defect.** `HASHED_FIELDS` (per store, `02` §7.4.1) and
 * `WORLD_FIELD_PLACEMENT` (per `World` member, `02` §7.4) are `satisfies`-typed,
 * so a *missing* entry is a compile error. But the fold in
 * `sim/hash/state-hash` never read either manifest: a developer could classify a
 * field `hashed` and leave it unfolded, and the type guard was satisfied while
 * the hash stayed blind to it. The guard forced a decision but never checked it.
 *
 * **The mechanism (behavioural).** For every field the manifests classify as
 * reaching the hash, this file mutates that field and asserts the `R-16.5` digest
 * changes. That is the property that actually matters — a field the hash cannot
 * see is exactly the blind spot. It generalises to N fields: the required set is
 * derived from `HASHED_FIELDS`/`WORLD_FIELD_PLACEMENT` at runtime, so a newly
 * classified field is *automatically* required to have a mutator. The registry
 * below supplies the per-field mutation; a missing entry is a **loud failure**,
 * so a new hashed field cannot pass silently — it must come with proof that the
 * hash sees it.
 *
 * **Why behavioural over structural.** Making the fold consume the manifest (the
 * structural option) would tie the fold's code to the manifest's shape and still
 * permit a hand-written per-store case that ignores a field. The behavioural test
 * checks the *output* (the digest), which is what a replay compares, and needs no
 * change to the fold's structure.
 *
 * **Test world construction.** M1 registers no gameplay systems and declares no
 * concrete component-row shapes, so each fixture installs a one-row store through
 * the world's own `stores.byName` seam. An `AoSStore` is used uniformly because
 * the fold reads any `{ slots(), get() }` pair and is storage-shape-agnostic; the
 * declared Scalar/AoS side of a store is `02` §4.4's concern and does not affect
 * whether the fold sees a field. Values are literals, so the test reads no clock
 * and no unseeded randomness (`14` §3).
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps, type World } from "@/sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { AoSStore } from "@/sim/ecs";
import {
  HASHED_FIELDS,
  WORLD_FIELD_PLACEMENT,
  stateHash,
  type ClassifiedWorldField,
  type WorldFieldPlacement,
} from "@/sim/hash";

const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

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

const PROGRESSION = { level: 1, xp: 0 };

/**
 * A per-field mutation: the value the field holds in the base world, and a value
 * with a different bit pattern in the mutated world. `unknown` because a store
 * row is `Record<string, unknown>` once it reaches the fold — the fold handles
 * numbers, booleans, strings, `bigint` and arrays (`sim/hash/state-hash`).
 */
interface FieldMutation {
  readonly base: unknown;
  readonly mutated: unknown;
}

/**
 * The mutation for one store field, keyed `"Store.field"`. Every field named in
 * `HASHED_FIELDS` must appear here — the coverage test derives the required set
 * from the manifest and fails on any key that has no entry, so a new `=hashed`
 * field cannot ship without a mutator proving the hash sees it.
 *
 * M1 declares no concrete component-row shape, so scalar fields use numbers and
 * the few semantically non-numeric fields (`grounded`/`coyote` are booleans;
 * `StatusEffects.instances` is an inline instance array, `02` §7.4) use their
 * real shape. The choice of type does not affect what the test proves: mutating
 * the field must move the digest, and `foldValue` folds whatever shape it is.
 */
const STORE_FIELD_MUTATIONS: Readonly<Record<string, FieldMutation>> = {
  // Transform: `pos`/`rotY` are vectors/scalars; the exact shape is the
  // component owner's, and a distinct number is enough to move the digest.
  "Transform.pos": { base: 1, mutated: 2 },
  "Transform.rotY": { base: 1, mutated: 2 },

  "Velocity.vx": { base: 1, mutated: 2 },
  "Velocity.vy": { base: 1, mutated: 2 },
  "Velocity.vz": { base: 1, mutated: 2 },
  "Velocity.grounded": { base: false, mutated: true },

  "Health.health": { base: 1, mutated: 2 },
  "Health.maxHealth": { base: 1, mutated: 2 },
  "Health.shield": { base: 1, mutated: 2 },
  "Health.shieldMax": { base: 1, mutated: 2 },
  "Health.regen": { base: 1, mutated: 2 },

  "Player.controllerState": { base: 1, mutated: 2 },
  "Player.dashState": { base: 1, mutated: 2 },
  "Player.coyote": { base: false, mutated: true },
  "Player.buffer": { base: 1, mutated: 2 },

  "Enemy.archetypeId": { base: 1, mutated: 2 },
  "Enemy.faction": { base: 1, mutated: 2 },
  "Enemy.spawnAnchorIdx": { base: 1, mutated: 2 },
  "Enemy.tier": { base: 1, mutated: 2 },

  "Boss.phaseFsmState": { base: 1, mutated: 2 },
  "Boss.phaseIndex": { base: 1, mutated: 2 },
  "Boss.moveIndex": { base: 1, mutated: 2 },
  "Boss.telegraphPhase": { base: 1, mutated: 2 },

  "Target.targetHandle": { base: 1, mutated: 2 },
  "Target.lockedAt": { base: 1, mutated: 2 },

  "Movement.desiredDir": { base: 1, mutated: 2 },

  "AbilityInstance.cooldownLeft": { base: 1, mutated: 2 },
  "AbilityInstance.triggerKind": { base: 1, mutated: 2 },

  "Projectile.pos": { base: 1, mutated: 2 },
  "Projectile.vel": { base: 1, mutated: 2 },
  "Projectile.lifetime": { base: 1, mutated: 2 },
  "Projectile.pierceRem": { base: 1, mutated: 2 },
  "Projectile.homingTarget": { base: 1, mutated: 2 },
  "Projectile.behaviorKind": { base: 1, mutated: 2 },
  "Projectile.ballistic": { base: false, mutated: true },

  "Lifetime.remainingTicks": { base: 1, mutated: 2 },
  "ExperiencePickup.xpValue": { base: 1, mutated: 2 },

  "StatusEffects.instances": { base: [1], mutated: [2] },
  "StatusEffects.count": { base: 1, mutated: 2 },

  "HazardVolume.tickTimer": { base: 1, mutated: 2 },
  "Portal.chargeTicks": { base: 1, mutated: 2 },

  "Summon.ownerHandle": { base: 1, mutated: 2 },
  "Summon.purpose": { base: 1, mutated: 2 },

  "Invulnerability.untilTick": { base: 1, mutated: 2 },
  "KnockbackState.immunityUntilTick": { base: 1, mutated: 2 },

  "RewardTag.essenceValue": { base: 1, mutated: 2 },
  "RewardTag.xpValue": { base: 1, mutated: 2 },
  "RewardTag.tier": { base: 1, mutated: 2 },
};

/**
 * The mutation for one non-store `World` member that reaches the hash, keyed by
 * the manifest key `"<member>"` (or `"<member>.<subfield>"` when the member is a
 * group, like `run`). A mutator edits the world in place; the test hashes before
 * and after.
 */
type WorldMutation = (world: World) => void;

/**
 * A `"{parent}.{child}"` sub-field list for the `World` members whose placement
 * is a group. `run` is the only one: `02` §7.4 lists the phase enum, `runTimeS`,
 * `outcome` and `regionIndex` beside each other and folds them together at the
 * enum's step.
 */
const WORLD_GROUP_SUBFIELDS: Readonly<Record<string, readonly string[]>> = {
  run: ["phase", "runTimeS", "outcome", "regionIndex"],
};

/** The mutations for the hash-reaching `World` members and their sub-fields. */
const WORLD_MUTATIONS: Readonly<Record<string, WorldMutation>> = {
  tick: (world) => {
    world.tick += 1;
  },
  budget: (world) => {
    world.budget.budget += 1;
  },
  contentVersion: (world) => {
    world.contentVersion = `${world.contentVersion}-mutated`;
  },
  rng: (world) => {
    (world.rng as RngStreams).STREAM_SIM.nextU32();
  },
  "run.phase": (world) => {
    world.run.phase = "PAUSED";
  },
  "run.runTimeS": (world) => {
    world.run.runTimeS += 1;
  },
  "run.outcome": (world) => {
    world.run.outcome = "lost";
  },
  "run.regionIndex": (world) => {
    world.run.regionIndex += 1;
  },
};

/**
 * Install a one-row store with the given field values through the world's
 * `stores.byName` seam. Returns the world for chaining.
 */
function installStore(world: World, storeName: string, row: Record<string, unknown>): void {
  const store = new AoSStore<Record<string, unknown>>();
  store.set(1, row);
  (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
    world.stores.byName as ReadonlyMap<string, unknown>,
  ).set(storeName, store);
}

/**
 * The row a store's fold needs: every manifest field for that store, drawn from
 * `STORE_FIELD_MUTATIONS`'s `base` value — except `overrideField`, which takes
 * `overrideValue`. Building the row from the manifest (not a hand-written list)
 * means a field added to `HASHED_FIELDS` is present here automatically, and its
 * missing mutator is caught by the coverage assertion below.
 */
function manifestRow(
  storeName: keyof typeof HASHED_FIELDS,
  overrideField: string,
  overrideValue: unknown,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const field of HASHED_FIELDS[storeName]) {
    if (field === overrideField) {
      row[field] = overrideValue;
      continue;
    }
    const entry = STORE_FIELD_MUTATIONS[`${storeName}.${field}`];
    if (entry === undefined) continue; // the coverage assertion flags this
    row[field] = entry.base;
  }
  return row;
}

const HASH_STORE_NAMES = Object.keys(HASHED_FIELDS) as (keyof typeof HASHED_FIELDS)[];

/**
 * Every `"Store.field"` the manifest classifies as hashed — the set the mutator
 * registry must cover. Derived from `HASHED_FIELDS`, so adding a field to the
 * manifest adds it here with no test edit.
 */
const REQUIRED_STORE_FIELDS: readonly string[] = HASH_STORE_NAMES.flatMap((store) =>
  HASHED_FIELDS[store].map((field) => `${store}.${field}`),
);

/** Whether a `World` member's placement means the hash must change under it. */
function placementReachesHash(placement: WorldFieldPlacement): boolean {
  return typeof placement === "string" && placement !== "stores";
}

/**
 * Every `World` key the mutator registry must cover: a hash-reaching member, or
 * each sub-field of a hash-reaching group member.
 */
const REQUIRED_WORLD_KEYS: readonly string[] = (
  Object.keys(WORLD_FIELD_PLACEMENT) as ClassifiedWorldField[]
).flatMap((field) => {
  if (!placementReachesHash(WORLD_FIELD_PLACEMENT[field])) return [];
  const subfields = WORLD_GROUP_SUBFIELDS[field];
  if (subfields === undefined) return [field];
  return subfields.map((sub) => `${field}.${sub}`);
});

describe("sim/hash: every field classified =hashed is actually folded (D-H1)", () => {
  it("every =hashed store field has a mutation proving the hash sees it", () => {
    // A missing mutator would let a newly-classified field pass silently — the
    // exact defect this task closes. Naming the gaps makes the failure loud.
    const missing = REQUIRED_STORE_FIELDS.filter((key) => STORE_FIELD_MUTATIONS[key] === undefined);
    expect(missing, `=hashed store fields with no mutation: ${missing.join(", ")}`).toEqual([]);
  });

  it("every hash-reaching World member (and run sub-field) has a mutation", () => {
    const missing = REQUIRED_WORLD_KEYS.filter((key) => WORLD_MUTATIONS[key] === undefined);
    expect(missing, `hash-reaching World members with no mutation: ${missing.join(", ")}`).toEqual(
      [],
    );
  });

  it.each(REQUIRED_STORE_FIELDS)("mutating %s changes the R-16.5 hash", (key) => {
    const dot = key.indexOf(".");
    const storeName = key.slice(0, dot) as keyof typeof HASHED_FIELDS;
    const field = key.slice(dot + 1);
    const mutation = STORE_FIELD_MUTATIONS[key]!;

    // Two worlds identical in every way except this field's value. If the field
    // is unfolded, the two digests are equal and the assertion fails — the hash
    // is blind to a field the manifest claims it sees.
    const base = freshWorld();
    installStore(base, storeName, manifestRow(storeName, field, mutation.base));
    const h0 = stateHash(base, PROGRESSION);

    const mutated = freshWorld();
    installStore(mutated, storeName, manifestRow(storeName, field, mutation.mutated));
    const h1 = stateHash(mutated, PROGRESSION);

    expect(h1, `${key} is classified =hashed but does not change the hash`).not.toBe(h0);
  });

  it.each(REQUIRED_WORLD_KEYS)("mutating %s changes the R-16.5 hash", (key) => {
    const mutation = WORLD_MUTATIONS[key]!;
    const world = freshWorld();
    const h0 = stateHash(world, PROGRESSION);
    mutation(world);
    const h1 = stateHash(world, PROGRESSION);
    expect(h1, `${key} reaches the hash but mutating it does not change it`).not.toBe(h0);
  });

  it("the mutation set covers exactly the hashed classifications, no extras", () => {
    // Guards the other direction (`AGENTS.md` §6): a mutator for a field the
    // manifest does not classify hashed would be a stale artifact, and a
    // `=hashed` field that is somehow not in the required set would be a hole in
    // the derivation above.
    const storeKeys = Object.keys(STORE_FIELD_MUTATIONS).sort();
    expect(storeKeys).toEqual([...REQUIRED_STORE_FIELDS].sort());
    const worldKeys = Object.keys(WORLD_MUTATIONS).sort();
    expect(worldKeys).toEqual([...REQUIRED_WORLD_KEYS].sort());
  });

  it("the run group expands to its four hashed sub-fields, not the object as a whole", () => {
    // The whole `run` object hashes through its members; the registry keys them
    // individually so a divergence in any one is caught by name.
    expect(REQUIRED_WORLD_KEYS).toEqual(
      expect.arrayContaining(["run.phase", "run.runTimeS", "run.outcome", "run.regionIndex"]),
    );
  });

  it("a world is not mutated by the uncovered World members (pools, input, queues)", () => {
    // The excluded members must not reach the hash: mutating one and re-hashing
    // must be a no-op, so they are not silently folded through another path.
    const world = freshWorld();
    const h0 = stateHash(world, PROGRESSION);
    world.input = { ...NEUTRAL_INPUT, seq: 99 };
    (world.pools as { kinds: readonly string[] }).kinds = ["mutated"];
    expect(stateHash(world, PROGRESSION)).toBe(h0);
  });
});
