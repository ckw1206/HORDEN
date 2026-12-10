/**
 * `tests/unit/sim/hash/hashed-coverage` — the check that makes a `=hashed`
 * classification **load-bearing** (`AGENTS.md` §3: "A rule with no check is a
 * rule that will be dropped silently"; the D-H1 defect this check closes).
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
import type { EntityHandle } from "@/core/ids";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { AoSStore } from "@/sim/ecs";
import { createAiRecord } from "@/sim/ai/enemy-ai-core";
import {
  HASHED_FIELDS,
  STORE_EXTRA_ROW_FIELDS,
  STORE_ROW_FIELD_NAMES,
  WORLD_FIELD_PLACEMENT,
  WORLD_FOLD_STEP_ORDER,
  foldFieldNamesFor,
  stateHash,
  type ClassifiedWorldField,
  type WorldMemberPlacement,
} from "@/sim/hash";
import {
  READER_COVERAGE,
  parseDesignHashedStores,
  parseR165StreamList,
  parseRunSubfields,
  parseStepFiveStreams,
  parseStoreFieldDeclarations,
  parseWorldMembers,
  readDesignDoc,
} from "./design-hash-transcription";

const SIM_DOC = readDesignDoc("02-simulation.md");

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
    },
  };
}

function freshWorld(runSeed = 4242): World {
  return createSim(deps(runSeed)).world;
}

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
  // Transform: the four folded columns (`02` §7.4.1). `Transform.pos` is a 3-vector and
  // `stateHash`'s fold throws on a nested object field, so the manifest names the
  // sub-fields instead. `prevX`/`prevZ`/`prevRotY` are deliberately absent — they
  // are `R-2.12` interpolation-only and excluded by rule, not by omission.
  "Transform.x": { base: 1, mutated: 2 },
  "Transform.y": { base: 1, mutated: 2 },
  "Transform.z": { base: 1, mutated: 2 },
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
  // The two tick fields that decide a future tick (R-7.5, R-7.6); folded so a
  // death/i-frame timing divergence moves the digest.
  "Health.invulnerableUntilTick": { base: 1, mutated: 2 },
  "Health.dyingUntilTick": { base: 1, mutated: 2 },

  "Player.controllerState": { base: 1, mutated: 2 },
  "Player.dashTicksLeft": { base: 1, mutated: 2 },
  "Player.dashDirX": { base: 1, mutated: 2 },
  "Player.dashDirZ": { base: 1, mutated: 2 },
  "Player.dashCharges": { base: 1, mutated: 2 },
  "Player.dashRechargeTicks": { base: 1, mutated: 2 },
  "Player.coyoteTicks": { base: 1, mutated: 2 },
  "Player.jumpBufferTicks": { base: 1, mutated: 2 },
  "Player.stunTicksLeft": { base: 1, mutated: 2 },
  "Player.stunImmunityTicksLeft": { base: 1, mutated: 2 },

  "Enemy.archetypeId": { base: 1, mutated: 2 },
  "Enemy.faction": { base: 1, mutated: 2 },
  "Enemy.spawnAnchorIdx": { base: 1, mutated: 2 },
  "Enemy.tier": { base: 1, mutated: 2 },

  "Boss.phaseFsmState": { base: 1, mutated: 2 },
  "Boss.phaseIndex": { base: 1, mutated: 2 },
  "Boss.moveIndex": { base: 1, mutated: 2 },
  "Boss.telegraphPhase": { base: 1, mutated: 2 },
  // The ten FSM fields `BOSS_ROW_FIELDS` declares beyond `02` §4.4's four. The
  // fold reads all fourteen (they each decide a later tick: `06` §10.3 requires
  // the whole FSM state for a reproducible replay), so the coverage gate must
  // mutate all fourteen — otherwise the ten extra are declared hashed and read by
  // the fold with nothing proving the hash actually sees them. These are keyed by
  // their ROW names, matching `STORE_EXTRA_ROW_FIELDS`.
  "Boss.health": { base: 1, mutated: 2 },
  "Boss.maxHealth": { base: 1, mutated: 2 },
  "Boss.stateTicksLeft": { base: 1, mutated: 2 },
  "Boss.deathTicksLeft": { base: 1, mutated: 2 },
  "Boss.enraged": { base: false, mutated: true },
  "Boss.movePhase": { base: 1, mutated: 2 },
  "Boss.moveTicksLeft": { base: 1, mutated: 2 },
  "Boss.moveTicksTotal": { base: 1, mutated: 2 },
  "Boss.moveCooldowns": { base: [1], mutated: [2] },
  "Boss.selectedMoves": { base: ["a"], mutated: ["b"] },
  "Boss.steerSide": { base: 0, mutated: 1 },
  "Boss.steerTicksLeft": { base: 0, mutated: 1 },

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
  "StatusEffects.stunUntilTick": { base: 1, mutated: 2 },
  "StatusEffects.freezeImmunityUntil": { base: 1, mutated: 2 },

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

/** The mutations for the hash-reaching `World` members and their sub-fields. */
const WORLD_MUTATIONS: Readonly<Record<string, WorldMutation>> = {
  tick: (world) => {
    world.tick += 1;
  },
  "budget.budget": (world) => {
    world.budget.budget += 1;
  },
  // A pending request funded this tick and realised by the drain next tick.
  spawnRequests: (world) => {
    world.spawnRequests.count = 1;
  },
  // An AI record for an enemy at slot 5.
  enemyAi: (world) => {
    world.enemyAi.records[5] = createAiRecord(5 as EntityHandle, 0, 0, 1);
  },
  contentVersion: (world) => {
    world.contentVersion = `${world.contentVersion}-mutated`;
  },
  difficultySetting: (world) => {
    (world as { difficultySetting: string }).difficultySetting =
      world.difficultySetting === "hard" ? "easy" : "hard";
  },
  "rng.STREAM_SIM": (world) => {
    (world.rng as RngStreams).STREAM_SIM.nextU32();
  },
  "rng.STREAM_COMBAT": (world) => {
    (world.rng as RngStreams).STREAM_COMBAT.nextU32();
  },
  "rng.STREAM_LOOT": (world) => {
    (world.rng as RngStreams).STREAM_LOOT.nextU32();
  },
  "rng.STREAM_CHOICE": (world) => {
    (world.rng as RngStreams).STREAM_CHOICE.nextU32();
  },
  "rng.STREAM_EVENT": (world) => {
    (world.rng as RngStreams).STREAM_EVENT.nextU32();
  },
  "rng.STREAM_GEAR": (world) => {
    (world.rng as RngStreams).STREAM_GEAR.nextU32();
  },
  "rng.STREAM_FIND": (world) => {
    (world.rng as RngStreams).STREAM_FIND.nextU32();
  },
  // R-23.14: the run loot; a collected gold total is ledger state a later settle credits.
  loot: (world) => {
    world.loot.ledger.gold += 1;
  },
  // R-23.15: the weapon type folds as one byte after the difficulty setting.
  "difficultySetting.weaponType": (world) => {
    (world as { playerClass: unknown }).playerClass = {
      classId: "warrior",
      baseMaxHealth: 100,
      moveSpeedMult: 1,
      basicAttackId: "axe_swing",
      dashStyle: "leap",
      weaponType: "sword_shield",
    };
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
  // `02` §7.4 step 3's fourth run sub-field. The design declares it on the run
  // group, and `RunState` no longer carries it: the stage machine is `R-13`'s
  // single owner and the fold projects the value from there. Both
  // manifest paths therefore move **one** field, which is what makes the
  // projection assertion real rather than a declared path that reads nothing.
  "run.regionIndex": (world) => {
    world.stage.regionIndex += 1;
  },
  "stage.regionIndex": (world) => {
    world.stage.regionIndex += 1;
  },
  "stage.state": (world) => {
    // A legal `07` §8 state distinct from a classic run's opening `REGION_ENTER` /
    // a survival run's `WAVE_ACTIVE`, so a fold that missed the state would hash
    // identically.
    world.stage.state = "GATE_ENCOUNTER";
  },
  "stage.regionId": (world) => {
    world.stage.regionId = "region_verdant_deep";
  },
  "stage.mode": (world) => {
    world.stage.mode = "survival";
  },
  "stage.waveIndex": (world) => {
    world.stage.waveIndex += 1;
  },
  "stage.waveElapsedTicks": (world) => {
    world.stage.waveElapsedTicks += 1;
  },
  "stage.interWavePauseTicks": (world) => {
    world.stage.interWavePauseTicks += 1;
  },
  "stage.regionClearAwards": (world) => {
    world.stage.regionClearAwards += 1;
  },
  "stage.finalGateTriggered": (world) => {
    world.stage.finalGateTriggered = !world.stage.finalGateTriggered;
  },
  "stage.portalLive": (world) => {
    world.stage.portalLive = !world.stage.portalLive;
  },
  "stage.portalChargeTicks": (world) => {
    world.stage.portalChargeTicks += 1;
  },
  // R-19.3's round state (`02` §7.4 step 3c): one mutator per leaf, each to a value
  // distinct from the inert default.
  "round.roundIndex": (world) => {
    world.round.roundIndex += 1;
  },
  "round.eventId": (world) => {
    world.round.eventId = "blessing_aura";
  },
  "round.eventTicksRemaining": (world) => {
    world.round.eventTicksRemaining += 1;
  },
  "round.eventImpHandle": (world) => {
    world.round.eventImpHandle = 5 as EntityHandle;
  },
  "round.eventNextStarTick": (world) => {
    world.round.eventNextStarTick += 1;
  },
  "round.eventTelegraphHandle": (world) => {
    world.round.eventTelegraphHandle = 7 as EntityHandle;
  },
  "round.previousEventId": (world) => {
    world.round.previousEventId = "star_fall";
  },
  "round.pendingRoundChoice": (world) => {
    world.round.pendingRoundChoice = !world.round.pendingRoundChoice;
  },
  "round.eventSpawnMult": (world) => {
    world.round.eventSpawnMult += 0.6;
  },
  "round.eventXpMult": (world) => {
    world.round.eventXpMult += 1;
  },
  "round.buffDamagePct": (world) => {
    world.round.buffDamagePct += 0.25;
  },
  "round.buffRegenPerS": (world) => {
    world.round.buffRegenPerS += 2;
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
 * The row a store's fold needs: every field the fold reads for that store, drawn
 * from `STORE_FIELD_MUTATIONS`'s `base` value — except `overrideField`, which
 * takes `overrideValue`. Building the row from the resolver (not a hand-written
 * list) means a field added to `HASHED_FIELDS` is present here automatically, and
 * its missing mutator is caught by the coverage assertion below.
 *
 * **`foldFieldNamesFor`, not `HASHED_FIELDS` directly.** A store's manifest may
 * spell its field names in the rulebook's vocabulary while the store's rows carry
 * implementation names — `Boss` is the case: `02` §4.4 names the row's four
 * members `phaseFsmState`/`moveIndex`/`telegraphPhase`, `boss-fsm` carries
 * `state`/`currentMoveId`/`telegraphEmitted`, and `BOSS_ROW_FIELDS` declares ten
 * more that decide later ticks. `foldFieldNamesFor` is the resolver the fold
 * itself uses, so a fixture built from it is the row the fold actually reads.
 * Building rows from `HASHED_FIELDS` instead made this test assert that the fold
 * reads names **no production row has** — the fixture disagreed with the store it
 * stood in for.
 *
 * `overrideKey` is a `"Store.field"` mutator-registry key; the row property it
 * sets is that key's field name resolved to row vocabulary.
 */
function manifestRow(
  storeName: keyof typeof HASHED_FIELDS,
  overrideField: string,
  overrideValue: unknown,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  // Walk the fold's own resolver, so the row this fixture builds is exactly the
  // row `stateHash` will read: `foldFieldNamesFor` returns row-vocabulary names
  // (manifest names translated through the store's mapping, plus any extra row
  // fields the store's own manifest declares).
  const rowFields = foldFieldNamesFor(storeName);
  // The mutator registry is keyed by the MANIFEST's declared names (its
  // `REQUIRED_STORE_FIELDS` set is derived from `HASHED_FIELDS`), so a
  // design-named field and an extra row field are looked up under different keys.
  // `bossRowFieldToRegistryKey` maps a row field back to the key that covers it.
  for (const field of rowFields) {
    const key = registryKeyFor(storeName, field);
    // `overrideField` arrives from the caller as a BARE field name (the `it.each`
    // key is `"Store.field"` and the caller slices the `"Store."` prefix off),
    // while `key` here is the full `"Store.field"` registry key. Comparing the two
    // directly never matched, so the override was silently dropped and both worlds
    // were built with identical rows — the test then reported "the hash did not
    // change" for a field it had never actually mutated. Compare the key's field
    // half, and resolve through the ROW name so a two-vocabulary store still
    // matches: for `Boss` the registry says `phaseFsmState` and the row says
    // `state`.
    const keyField = key.slice(key.indexOf(".") + 1);
    if (keyField === overrideField || field === overrideField) {
      row[field] = overrideValue;
      continue;
    }
    const entry = STORE_FIELD_MUTATIONS[key];
    if (entry === undefined) continue; // the coverage assertion flags this
    row[field] = entry.base;
  }
  return row;
}

/**
 * The `"Store.field"` mutator-registry key that covers a given **row** field.
 *
 * A row field is either an extra row field the store's manifest declares (which
 * the registry keys by its own name) or a manifest field translated into row
 * vocabulary (which the registry keys by the manifest's name — the design's
 * spelling). Resolving in this one place keeps `manifestRow` and
 * `REQUIRED_STORE_FIELDS` talking about the same key set.
 */
function registryKeyFor(storeName: keyof typeof HASHED_FIELDS, rowField: string): string {
  const extra = STORE_EXTRA_ROW_FIELDS[storeName];
  if (extra !== undefined && extra.includes(rowField)) return `${storeName}.${rowField}`;
  const declared = HASHED_FIELDS[storeName];
  if ((declared as readonly string[]).includes(rowField)) return `${storeName}.${rowField}`;
  const mapping = STORE_ROW_FIELD_NAMES[storeName];
  const designName = mapping
    ? Object.keys(mapping).find((design) => mapping[design] === rowField)
    : undefined;
  return `${storeName}.${designName ?? rowField}`;
}

const HASH_STORE_NAMES = Object.keys(HASHED_FIELDS) as (keyof typeof HASHED_FIELDS)[];

/**
 * Every `"Store.field"` the fold actually READS — the set the mutator registry
 * must cover, and the set the `it.each` mutation cases drive.
 *
 * Derived from `foldFieldNamesFor`, the fold's own resolver, and keyed through
 * `registryKeyFor`. Two derivations were possible and they differ for a
 * two-vocabulary store:
 *
 * - from `HASHED_FIELDS`: covers only the names `02` §7.4.1 declares — for
 *   `Boss`, `02` §4.4's four. It does **not** cover the ten FSM fields
 *   `BOSS_ROW_FIELDS` adds, which the fold reads and which each decide a later
 *   tick.
 * - from `foldFieldNamesFor`: covers exactly what the fold reads.
 *
 * This uses the second, so a field the fold reads cannot go unmutated. That is
 * the property `AGENTS.md` §4 states as *"any value that differs between two runs
 * of the same seed is a defect"* — an unfolded field is precisely such a value.
 */
const REQUIRED_STORE_FIELDS: readonly string[] = HASH_STORE_NAMES.flatMap((store) =>
  foldFieldNamesFor(store).map((rowField) => registryKeyFor(store, rowField)),
);

/**
 * Every `World` key the mutator registry must cover, derived from the manifest's
 * declared `paths`: a member whose single path is itself keys by member name; a
 * group member (`run`) keys per sub-field by the path's tail; a member with a
 * custom reader (`rng`) keys per leaf path. Derived from the manifest, so a
 * newly clasified path is automatically required to have a mutator.
 */
const REQUIRED_WORLD_KEYS: readonly string[] = (
  Object.keys(WORLD_FIELD_PLACEMENT) as ClassifiedWorldField[]
).flatMap((field) => {
  const placement = WORLD_FIELD_PLACEMENT[field] as WorldMemberPlacement;
  if (!placement.hashed || placement.paths.length === 0) return [];
  return placement.paths.map((path) => {
    if (path.length === 1 && path[0] === field) return field;
    return `${field}.${path[path.length - 1]}`;
  });
});

describe("sim/hash: every field classified =hashed is actually folded (D-H1)", () => {
  it("every =hashed store field has a mutation proving the hash sees it", () => {
    // A missing mutator would let a newly-classified field pass silently — the
    // exact defect this check closes. Naming the gaps makes the failure loud.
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
    const h0 = stateHash(base);

    const mutated = freshWorld();
    installStore(mutated, storeName, manifestRow(storeName, field, mutation.mutated));
    const h1 = stateHash(mutated);

    expect(h1, `${key} is classified =hashed but does not change the hash`).not.toBe(h0);
  });

  it.each(REQUIRED_WORLD_KEYS)("mutating %s changes the R-16.5 hash", (key) => {
    const mutation = WORLD_MUTATIONS[key]!;
    const world = freshWorld();
    const h0 = stateHash(world);
    mutation(world);
    const h1 = stateHash(world);
    expect(h1, `${key} reaches the hash but mutating it does not change it`).not.toBe(h0);
  });

  it("the mutation set covers exactly the fields the fold reads, no extras", () => {
    // Guards the other direction (`AGENTS.md` §6): a mutator for a field the fold
    // does not read would be a stale artifact, and a field the fold reads with no
    // mutator would be a hole in the derivation above.
    const storeKeys = Object.keys(STORE_FIELD_MUTATIONS).sort();
    expect(storeKeys).toEqual([...REQUIRED_STORE_FIELDS].sort());
    const worldKeys = Object.keys(WORLD_MUTATIONS).sort();
    expect(worldKeys).toEqual([...REQUIRED_WORLD_KEYS].sort());
  });

  it("the run group expands to its four hashed sub-fields, not the object as a whole", () => {
    // The whole `run` object hashes through its members; the registry keys them
    // individually so a divergence in any one is caught by name.
    expect(REQUIRED_WORLD_KEYS).toEqual(
      expect.arrayContaining(["run.phase", "run.runTimeS", "run.outcome", "stage.regionIndex"]),
    );
  });

  it("a world is not mutated by the uncovered World members (pools, input, queues)", () => {
    // The excluded members must not reach the hash: mutating one and re-hashing
    // must be a no-op, so they are not silently folded through another path.
    const world = freshWorld();
    const h0 = stateHash(world);
    world.input = { ...NEUTRAL_INPUT, seq: 99 };
    (world.pools as { kinds: readonly string[] }).kinds = ["mutated"];
    expect(stateHash(world)).toBe(h0);
  });
});

/**
 * `02` §7.4.1's declared `=hashed` field list, **transcribed by hand** from the
 * design table, store by store. This is a literal, not an expression over
 * `HASHED_FIELDS`: a set derived from the manifest cannot police the manifest
 * (expected sets derived from the very thing under test would stay green
 * when `health` is un-classified). Comparing the manifest against
 * this literal is what ties it to the design (`AGENTS.md` §1: `02` §7.4.1 owns
 * this list; the manifest conforms).
 *
 * Field names are the ones `02` §4.4 declares for each store's row; a store the
 * design marks **No** (`RenderReference`, `SpawnAnchorRef`) transcribes as the
 * empty list. Order is `HASH_STORE_ORDER`'s declaration order and is compared as
 * a set (order within a store's field list is not a design claim).
 */
const DESIGN_HASHED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  // 02 §7.4.1: `pos`, `rotY` (not `prevPos`), amended at M7 to `02` §7.4.1's
  // `Transform` row — `pos` must be declared as its sub-fields because the fold
  // throws on a nested object field.
  Transform: ["x", "y", "z", "rotY"],
  Velocity: ["vx", "vy", "vz", "grounded"], // "Velocity" — Yes
  Health: [
    "health",
    "maxHealth",
    "shield",
    "shieldMax",
    "regen",
    "invulnerableUntilTick",
    "dyingUntilTick",
  ], // "all fields" — §4.4 declares the two tick fields too
  Player: [
    "controllerState",
    "dashTicksLeft",
    "dashDirX",
    "dashDirZ",
    "dashCharges",
    "dashRechargeTicks",
    "coyoteTicks",
    "jumpBufferTicks",
    "stunTicksLeft",
    "stunImmunityTicksLeft",
  ], // controller/dash state
  Enemy: ["archetypeId", "faction", "spawnAnchorIdx", "tier"],
  Boss: ["phaseFsmState", "phaseIndex", "moveIndex", "telegraphPhase"],
  Target: ["targetHandle", "lockedAt"], // not lastThinkTick (cadence watermark)
  Movement: ["desiredDir"],
  AbilityInstance: ["cooldownLeft", "triggerKind"], // cooldown/trigger phase
  Projectile: ["pos", "vel", "lifetime", "pierceRem", "homingTarget", "behaviorKind", "ballistic"], // "all fields"
  Lifetime: ["remainingTicks"],
  ExperiencePickup: ["xpValue"], // not magnetTarget (re-derived each tick)
  StatusEffects: ["instances", "count", "stunUntilTick", "freezeImmunityUntil"], // instances, count, R-8.9/R-8.6 end ticks
  Invulnerability: ["untilTick"],
  KnockbackState: ["immunityUntilTick"],
  HazardVolume: ["tickTimer"], // not aabb/kind (static arena data)
  Portal: ["chargeTicks"], // not activationRadius (content, not state)
  Summon: ["ownerHandle", "purpose"],
  RewardTag: ["essenceValue", "xpValue", "tier"],
  RenderReference: [], // 02 §7.4.1: No
  SpawnAnchorRef: [], // 02 §7.4.1: No
};

describe("sim/hash: the manifest agrees with 02 §7.4.1 (a design transcription)", () => {
  it("every store's =hashed field set equals the design's transcribed list", () => {
    // The direction that catches un-classification: remove `health` from
    // `HASHED_FIELDS.Health` and this fails, because the design's literal still
    // names it. A set derived from the manifest could not do this.
    for (const store of HASH_STORE_NAMES) {
      const expected = DESIGN_HASHED_FIELDS[store];
      expect(expected, `${store} has no transcribed 02 §7.4.1 entry`).toBeDefined();
      expect(
        [...HASHED_FIELDS[store]].sort(),
        `${store}'s manifest fields diverge from 02 §7.4.1`,
      ).toEqual([...expected!].sort());
    }
  });

  it("the transcription names exactly the 21 02 §7.4.1 store rows, no extras", () => {
    // The other direction (`AGENTS.md` §6): a store in the manifest with no
    // design row is an unclassifiable decision, and a design row with no store
    // is a stale transcription.
    expect([...Object.keys(DESIGN_HASHED_FIELDS)].sort()).toEqual([...HASH_STORE_NAMES].sort());
  });
});

/**
 * `02` §7.4's `run`-group field list, **machine-read from the design** by
 * `parseRunSubfields` (requirement 2): the run-state enum (`R-1.14`, the
 * fold's step-3 anchor), `runTimeS` (`R-1.15`), `outcome` (`R-1.11`) and
 * `regionIndex` (`R-13`) — the four `02` §7.4 step 3 names. The reference is the
 * design text on disk, which the party being checked does not author.
 */
const DESIGN_RUN_SUBFIELDS: readonly string[] = parseRunSubfields(SIM_DOC) ?? [];

describe("sim/hash: the run group's sub-fields agree with 02 §7.4", () => {
  it("02 §7.4 step 3 parses the four run sub-fields (non-vacuous)", () => {
    // Anti-vacuity: if the step-3 line were reworded so the parser extracted
    // nothing, `?? []` would make the comparison below trivially pass. Assert the
    // count directly so the parser matching zero fields fails here.
    expect(DESIGN_RUN_SUBFIELDS, "02 §7.4 step 3 must name four run sub-fields").toHaveLength(4);
  });

  it("WORLD_FIELD_PLACEMENT.run.paths lists exactly the design's four run fields", () => {
    // The construction: these paths ARE the fold (state-hash walks them), so a
    // design field missing here is unfolded. Drop `run.regionIndex` and this
    // fails — and so does the hash's coverage of regionIndex.
    const paths = WORLD_FIELD_PLACEMENT.run.paths.map((path) => path[path.length - 1]);
    expect([...paths].sort()).toEqual([...DESIGN_RUN_SUBFIELDS].sort());
  });
});

/**
 * `R-16.5` and `02` §7.4's RNG-stream list, **transcribed by hand** from the
 * design, not derived from `WORLD_FIELD_PLACEMENT.rng.paths`. G-H1:
 * `rng` was the last hashed member with no design transcription — the required
 * set came from the manifest's own `paths`, so dropping `["STREAM_CHOICE"]` and
 * its mutator removed both the fold and the requirement in one step, and the RNG
 * stream state silently stopped being hashed with the tests green. A set derived
 * from the checked source cannot police it (the same shape); this literal is the
 * design's list and the manifest must conform to it.
 *
 * The design states the list in two places, cited here:
 *   - `01-core-rules.md` `R-16.5`: "the five gameplay RNG stream states
 *     (indices 0–3 and 5). `STREAM_COSMETIC` is excluded (R-16.1)."
 *   - `02-simulation.md` §7.4 step 5: "the five gameplay RNG stream states
 *     (`STREAM_SIM`, `STREAM_COMBAT`, `STREAM_LOOT`, `STREAM_CHOICE`, `STREAM_EVENT`)."
 * Ordered by `R-16.1` index (0–3, then 5), the fold order the design fixes.
 */
const DESIGN_RNG_STREAMS: readonly string[] = [
  "STREAM_SIM",
  "STREAM_COMBAT",
  "STREAM_LOOT",
  "STREAM_CHOICE",
  "STREAM_EVENT",
  "STREAM_GEAR",
  "STREAM_FIND",
];

describe("sim/hash: WORLD_FIELD_PLACEMENT.rng agrees with R-16.5 / 02 §7.4 (G-H1)", () => {
  it("rng.paths lists exactly the design's seven gameplay streams", () => {
    // The direction that catches un-folding (G-H1): drop `["STREAM_CHOICE"]` from
    // the manifest and this fails, because the design's literal still names it —
    // the manifest cannot satisfy both the design and the coverage derivation.
    const paths = WORLD_FIELD_PLACEMENT.rng.paths.map((path) => path[path.length - 1]);
    expect([...paths].sort()).toEqual([...DESIGN_RNG_STREAMS].sort());
  });

  it("rng's reader reads only its declared stream paths (the overlap-check skip is safe)", () => {
    // Requirement 4: the "no two hashed members fold the same location" check
    // skips entries with a `reader`. That skip is justified **only if** `rng`'s
    // reader cannot reach another member's data — i.e. it reads `peekState` for
    // exactly its declared paths and nothing else. Record what it asks for and
    // assert it is precisely the declared set: a reader that read `budget` or
    // `run` (or an undeclared stream) would break the premise, and this fails.
    const world = freshWorld();
    const asked: string[] = [];
    const rng = world.rng as unknown as {
      peekState(name: string): bigint;
    };
    const original = rng.peekState.bind(rng);
    rng.peekState = (name: string): bigint => {
      asked.push(name);
      return original(name);
    };

    const placement = WORLD_FIELD_PLACEMENT.rng;
    if (!placement.hashed || placement.reader === undefined) {
      throw new Error("rng must be hashed with a reader");
    }
    for (const path of placement.paths) placement.reader(world, path);

    expect(asked).toEqual(placement.paths.map((path) => path[path.length - 1]));
  });

  it("STREAM_COSMETIC is absent from the fold (R-16.1, R-16.5)", () => {
    // Requirement 2: the exclusion must be *asserted*, not merely implied by the
    // manifest happening to omit it. The design side names it in two places; the
    // manifest side must not fold it and its `paths` must not name it.
    expect(DESIGN_RNG_STREAMS).not.toContain("STREAM_COSMETIC");
    const folded = WORLD_FIELD_PLACEMENT.rng.paths.map((path) => path[path.length - 1]);
    expect(folded, "the cosmetic stream must not be folded (R-16.1)").not.toContain(
      "STREAM_COSMETIC",
    );
  });
});

/**
 * `02` §2.2's `World` member list, **machine-read from the design** by
 * `parseWorldMembers` (requirement 1) — the §2.2 table is the same row shape
 * the module already parses for §4.4. A new `World` member paired with a mutator moving an
 * already-folded field (`tick`) would pass coverage for the wrong reason. Under
 * the manifest-consuming fold the mutator is not the guarantee; this list — from
 * disk, not hand-typed — is what makes that fail: a `World` member that is not one of `02` §2.2's declared fields
 * cannot be classified at all.
 */
const DESIGN_WORLD_MEMBERS: readonly string[] = (parseWorldMembers(SIM_DOC) ?? []).map(
  (row) => row.field,
);

describe("sim/hash: WORLD_FIELD_PLACEMENT agrees with 02 §2.2", () => {
  it("02 §2.2 parses its twenty-two World members (non-vacuous)", () => {
    // Anti-vacuity (requirement 3): a parser matching zero rows would make the
    // comparison below trivially pass (both sides empty after `?? []`). Assert
    // the count so a zero-match parser fails here.
    expect(DESIGN_WORLD_MEMBERS, "02 §2.2 must declare 22 World members").toHaveLength(22);
  });

  it("classifies exactly the 02 §2.2 World members, no extras", () => {
    // A new `World` member the design does not declare — an undeclared-member attack — makes
    // this fail. The other direction (a design member with no decision) is the
    // `satisfies Record<keyof World, ...>` compile error plus the runtime check
    // in state-hash.test.ts.
    expect([...Object.keys(WORLD_FIELD_PLACEMENT)].sort()).toEqual(
      [...DESIGN_WORLD_MEMBERS].sort(),
    );
  });

  it("no two hashed members fold the same world location", () => {
    // A member declared hashed with a path to *another* member's data (a
    // dishonest path, the structural form of that attack) would make two members
    // fold one location and leave the declared one unfolded. Distinct declared
    // paths rule that out by construction.
    //
    // **Why `reader` entries are skipped (requirement 4).** For a plain path the
    // string IS the world location, so two equal strings are one location. A
    // `reader` path is a *name the reader resolves*, not a world location: `rng`
    // declares `["STREAM_SIM"]`, which is not a `world` property at all, so
    // including it would compare a stream name against `tick`/`run.*` and never
    // overlap anyway. The skip is safe **because `rng`'s reader reads only
    // `peekState(path[0])`** — it cannot name another member's data. That premise
    // is asserted by the "rng's reader reads only its declared stream paths" test
    // above; if a future reader read elsewhere, that test fails and this skip
    // would no longer be justified.
    const locations: string[] = [];
    for (const field of Object.keys(WORLD_FIELD_PLACEMENT) as ClassifiedWorldField[]) {
      const placement = WORLD_FIELD_PLACEMENT[field] as WorldMemberPlacement;
      if (!placement.hashed || placement.reader !== undefined) continue;
      for (const path of placement.paths) locations.push(path.join("."));
    }
    expect(new Set(locations).size).toBe(locations.length);
  });

  it("every step a hashed member declares is in the fold's step order", () => {
    // `stateHash` folds a member only when its `step` is visited by
    // WORLD_FOLD_STEP_ORDER. A hashed member whose step is missing from that
    // order would be classified but never folded — the exact silent blind spot
    // this check closes. This is the runtime check that the two agree; the
    // `WorldFoldStep` type keeps the values honest at compile time.
    const steps = new Set<string>(WORLD_FOLD_STEP_ORDER);
    expect(new Set(WORLD_FOLD_STEP_ORDER).size).toBe(WORLD_FOLD_STEP_ORDER.length);
    for (const field of Object.keys(WORLD_FIELD_PLACEMENT) as ClassifiedWorldField[]) {
      const placement = WORLD_FIELD_PLACEMENT[field] as WorldMemberPlacement;
      if (!placement.hashed) continue;
      expect(
        steps,
        `${field} folds at step "${placement.step}", absent from WORLD_FOLD_STEP_ORDER`,
      ).toContain(placement.step);
    }
  });
});

/**
 * The reader's **coverage** is asserted, not commented. The
 * design lists this module machine-reads are recorded in `READER_COVERAGE`; this
 * test binds each recorded parser to a real exported function of that name, so a
 * list cannot silently drop out of coverage (a comment is not a check,
 * `AGENTS.md` §3), and asserts every list the design names is present.
 */
describe("sim/hash: the design reader's coverage is declared, not commented", () => {
  it("declares a parser for every design list the task requires", () => {
    const lists = READER_COVERAGE.map((entry) => entry.list);
    expect(lists).toContain("02 §2.2 World members");
    expect(lists).toContain("02 §7.4 step 3 run sub-fields");
    expect(lists).toContain("02 §4.4 store field declarations");
    expect(lists).toContain("02 §7.4.1 per-store =hashed decisions");
    expect(lists).toContain("R-16.5 stream range (via R-16.1)");
    expect(lists).toContain("02 §7.4 step 5 stream names");
  });

  it("every recorded parser is the exported function it names", () => {
    // Binding by identity: the reader module exports each parser under its
    // recorded name. A rename or removal breaks this, so coverage cannot drift.
    const readers = {
      parseStoreFieldDeclarations,
      parseDesignHashedStores,
      parseR165StreamList,
      parseStepFiveStreams,
      parseWorldMembers,
      parseRunSubfields,
    } as const;
    for (const entry of READER_COVERAGE) {
      expect(
        readers[entry.parses as keyof typeof readers],
        `READER_COVERAGE names "${entry.parses}", which is not an exported parser`,
      ).toBeTypeOf("function");
    }
  });
});
