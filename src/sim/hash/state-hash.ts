/**
 * `sim/hash/state-hash` — the `R-16.5` replay state hash. This module owns the
 * *domain* and its *order*; `sim/hash/fnv1a64` owns the fold primitive and
 * `sim/hash/hashed-fields` owns both the per-store `=hashed` manifest and the
 * per-`World`-member manifest, `WORLD_FIELD_PLACEMENT`.
 *
 * **The fold consumes `WORLD_FIELD_PLACEMENT`.** `stateHash` names no `World`
 * member: it walks the manifest in `WORLD_FOLD_STEP_ORDER`, and for every member
 * classified `hashed` folds the paths that member declares. This module is the
 * fold's *step order* and the reading of declared paths; whether a member reaches
 * the hash is the manifest's decision, not this file's. It is therefore
 * structurally impossible to classify a `World` member `hashed` and have it
 * unfolded (`AGENTS.md` §3: the check is construction, not verification).
 *
 * `R-16.5`'s order, folded via the manifest:
 *
 * 1. the tick counter (`WORLD_FIELD_PLACEMENT.tick`, path `["tick"]`);
 * 2. every component store, in `02` §4.4 order and ascending entity-index order
 *    inside each store, hashing **only** fields declared `=hashed`;
 * 2b. `world.budget.budget` — the spawn accumulator (`R-11.12`), world state
 *    feeding the next tick's spawn cadence, so it folds immediately after the
 *    store block (`WORLD_FIELD_PLACEMENT.budget.step === "after-stores"`); then
 *    `world.spawnRequests`, the funded requests the drain realises next tick, and
 *    `world.enemyAi`, the per-enemy AI records in ascending slot order — both
 *    per-tick-carried state that is not a `02` §4.4 store, at the same step;
 * 3. the run state: the session phase enum (`R-1.14`) followed by `runTimeS`
 *    (`R-1.15`), `outcome` (`R-1.11`) and `regionIndex` (`R-13`) — the four
 *    `run` paths the manifest declares at `"step3-run"`, then the stage machine
 *    and the round state (`world.round`, `R-19.3`, `02` §7.4 step 3c), which fold
 *    at the same step in that order;
 * 4. the run's progression (`world.progression`, `02` §7.4 step 4): the player
 *    level (`R-9.6`), the banked XP (`R-9.7`), the `R-10.11` per-run
 *    applied-count map, the `R-10.7`/`R-16.4` modifier list and its next-id, the
 *    `R-9.10` banished set and budgets, the `R-9.8` level-up FSM state, and the
 *    `R-9.2` orb list — every field the row does not classify excluded-with-a-reason
 *    in `RUN_PROGRESSION_PLACEMENT` (`04` §12 groups the row with step 4);
 * 4b. the run's ability slot arrays (`world.slots`, `04` §12), folded at the
 *    step-4 tail: `04` §12 groups the slot arrays with the applied-count map;
 *    every `AbilitySlots` field is folded, driven by `ABILITY_SLOTS_PLACEMENT`;
 *    then the ability-zone pool (`sim/hash/zone-fold`), live records in
 *    ascending pool-slot order;
 * 5. the gameplay RNG stream states (`STREAM_SIM`, `STREAM_COMBAT`,
 *    `STREAM_LOOT`, `STREAM_CHOICE`, `STREAM_EVENT`, `STREAM_GEAR`, `STREAM_FIND`:
 *    indices 0–3 and 5–7).
 *    `STREAM_COSMETIC` (index 4) is excluded (`R-16.1`).
 *
 * The content version is folded in as the *seed* first, per `R-16.8`, so a
 * content change invalidates old replay hashes deliberately rather than
 * silently.
 *
 * Determinism (`AGENTS.md` §4): no wall-clock or unseeded-randomness source
 * (R-16.3), no `Array.sort`, and no order-sensitive iteration of object keys,
 * `Map`s or `Set`s. Every fold order is an **explicit literal array** —
 * `HASH_STORE_ORDER`, `WORLD_FOLD_STEP_ORDER`, `WORLD_FIELD_FOLD_ORDER`,
 * `RUN_PROGRESSION_FOLD_ORDER`, `ABILITY_SLOTS_FOLD_ORDER` — never
 * `Object.keys(manifest)` (iterating a manifest's own key order would be stable
 * only because the literals happen to be written in order). Entity order is the stores' own ascending-index iterators (R-2.11,
 * R-16.4).
 */

import type { World } from "@/sim/bootstrap";
import type { AbilityInstance } from "@/sim/abilities/instance";
import { FNV1A64_OFFSET_BASIS, fnv1a64Number, fnv1a64String, fnv1a64U64 } from "./fnv1a64";
import { ABILITY_INSTANCE_FOLD } from "./record-folds";
import { foldAbilityZones } from "./zone-fold";
import {
  HASH_STORE_ORDER,
  ABILITY_SLOTS_PLACEMENT,
  ABILITY_SLOTS_FOLD_ORDER,
  RUN_PROGRESSION_PLACEMENT,
  RUN_PROGRESSION_FOLD_ORDER,
  WORLD_FIELD_PLACEMENT,
  WORLD_FIELD_FOLD_ORDER,
  WORLD_FOLD_STEP_ORDER,
  foldFieldNamesFor,
  type ClassifiedWorldField,
  type WorldFieldPath,
  type WorldFoldStep,
} from "./hashed-fields";
import { STORE_STATUS } from "./store-construction";

/**
 * The player progression view `R-16.5` step 4 hashes, and the shape the lab
 * recording serialises. It is the **projection** of `world.progression` (the
 * `RunProgression` row, `02` §2.2): the hash reads the row off the world, so
 * there is no argument a caller can forget. This type remains for the
 * recording's JSON, which stores the level/XP pair it hashed under.
 */
export interface Progression {
  /** The player's current level (R-9.6, `RunProgression.level`). */
  readonly level: number;
  /** The player's accumulated XP (R-9.7, `RunProgression.xpTotal`). */
  readonly xp: number;
}

/**
 * A store the hash can read: ascending-index iteration plus an index lookup.
 * Both `SoAStore` and `AoSStore` (`sim/ecs/stores`) satisfy this structurally,
 * so `stateHash` needs no `instanceof` branch on the storage side.
 */
interface HashableStore {
  slots(): Iterable<number>;
  get(index: number): unknown;
}

/** Narrow an `unknown` to a `HashableStore`, else `undefined`. */
function asHashableStore(value: unknown): HashableStore | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = value as Partial<HashableStore>;
  if (typeof candidate.slots !== "function" || typeof candidate.get !== "function") {
    return undefined;
  }
  return candidate as HashableStore;
}

/**
 * Say *why* a declared store is missing, so the failure above is actionable: an
 * absent entry and a present-but-unhashable one are different bugs with different
 * fixes, and a message that named only the first would send a reader looking in
 * the wrong place.
 */
function describeMissing(storeName: string, raw: unknown): string {
  if (raw === undefined) return `"${storeName}" is not in world.stores.byName`;
  if (raw === null) return `"${storeName}" is null, not a store`;
  return `"${storeName}" is present but exposes no { slots(), get() } pair`;
}

/**
 * Fold one field value into the hash. Numbers fold through their IEEE-754 byte
 * image (so any bit-level divergence shows), `bigint` handles fold as u64,
 * strings fold their code units, booleans fold a single byte, and an array (a
 * `StatusEffects` instance list) folds its length then each element
 * recursively. A value of any other shape is a defect: it would silently
 * contribute nothing, so it throws rather than hashing a constant.
 */
function foldValue(hash: bigint, value: unknown): bigint {
  if (typeof value === "number") return fnv1a64Number(hash, value);
  if (typeof value === "bigint") return fnv1a64U64(hash, value);
  if (typeof value === "boolean") return fnv1a64U64(hash, value ? 1n : 0n);
  if (typeof value === "string") return fnv1a64String(hash, value);
  if (value === null || value === undefined) return fnv1a64U64(hash, 0n);
  if (Array.isArray(value)) {
    let h = fnv1a64U64(hash, BigInt(value.length));
    for (const element of value) h = foldValue(h, element);
    return h;
  }
  // A nested non-array object would need its keys folded in an order, and plain
  // object key order is banned for an order-sensitive result (AGENTS.md §4). No
  // hashed field is a nested record today, so this is a loud failure rather than
  // a reflection over unordered keys: a store that needs one declares the
  // sub-fields in its manifest instead.
  throw new TypeError(
    "stateHash: cannot hash a nested object field — declare its sub-fields in the manifest",
  );
}

/**
 * Fold one store into the hash: for each occupied entity index in ascending
 * order, for each `=hashed` field of that store, fold the field's value. A
 * `number`-keyed SoA row is a record; an AoS row is an object. A field absent
 * from a row throws, so a manifest field that the code never writes is a loud
 * failure rather than a silent zero.
 */
function foldStore(hash: bigint, store: HashableStore, fields: readonly string[]): bigint {
  let h = hash;
  for (const index of store.slots()) {
    const row = store.get(index);
    h = fnv1a64U64(h, BigInt(index));
    if (row === null || typeof row !== "object") {
      throw new TypeError(`stateHash: store row at index ${index} is not an object`);
    }
    for (const field of fields) {
      if (!Object.prototype.hasOwnProperty.call(row, field)) {
        throw new TypeError(`stateHash: store row at index ${index} is missing field "${field}"`);
      }
      h = fnv1a64String(h, field);
      h = foldValue(h, (row as Record<string, unknown>)[field]);
    }
  }
  return h;
}

/**
 * Walk an absolute world path (`["run", "runTimeS"]`) to its leaf value. The
 * walk is a property lookup per segment; a missing segment is a loud failure
 * (the manifest names a path that is not there), never a silent zero.
 */
function readPath(world: World, path: WorldFieldPath): unknown {
  let value: unknown = world;
  for (const key of path) {
    if (typeof value !== "object" || value === null) {
      throw new TypeError(`stateHash: path "${path.join(".")}" descends through a non-object`);
    }
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      throw new TypeError(`stateHash: path "${path.join(".")}" is missing key "${key}"`);
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/**
 * Fold every `World` member the manifest classifies `hashed` for one
 * `R-16.5` step, in the manifest's declared order. `stateHash` names no
 * `World` member: it walks `WORLD_FIELD_PLACEMENT`, so a member classified
 * `hashed` **cannot** be unfolded — the fold is the classification.
 *
 * `stateHash` calls this only for the non-`stores` steps: the `stores` entry is
 * declared in the manifest but folded by `stateHash`'s own store block
 * (`HASH_STORE_ORDER` plus `hashedFieldsFor`), so it carries no paths.
 */
function foldWorldStep(hash: bigint, world: World, step: WorldFoldStep): bigint {
  let h = hash;
  for (const field of WORLD_FIELD_FOLD_ORDER as readonly ClassifiedWorldField[]) {
    const placement = WORLD_FIELD_PLACEMENT[field];
    if (!placement.hashed || placement.step !== step) continue;
    for (const path of placement.paths) {
      const reader = (placement as { reader?: (w: World, p: WorldFieldPath) => unknown }).reader;
      const value = reader ? reader(world, path) : readPath(world, path);
      h = fnv1a64String(h, `${field}.${path.join(".")}`);
      h = foldValue(h, value);
    }
  }
  return h;
}

/**
 * Fold one ability slot's instance into the hash (`04` §12): the `AbilityDef`
 * id, the slot index, the level (`R-10.8`), the evolved flag (`R-10.12`) and the
 * persisted cooldown (`R-5.17`) — each is state a future tick can depend on, and
 * an empty slot folds a `0` marker so its presence/absence is visible. Fields are
 * folded in a fixed order, never key order. `#`-private cooldown/level/evolved are
 * read through their public getters; this allocates nothing.
 *
 * **The projection is `ABILITY_INSTANCE_FOLD`**: the field list is the
 * manifest's `order`, keyed by the `AbilityInstance` class, so a field added to
 * the class is a compile error until it is classified — before this the field
 * list was hand-written here and a new class field was silently unfolded. The
 * per-field fold primitive is unchanged (string → `fnv1a64String`; boolean →
 * `fnv1a64U64` 1/0; number → `fnv1a64U64` of `BigInt(value)`), so the fold's
 * contribution for existing state is byte-identical.
 */
function foldSlot(hash: bigint, instance: AbilityInstance | null): bigint {
  if (instance === null) return fnv1a64U64(hash, 0n);
  let h = fnv1a64U64(hash, 1n);
  for (const field of ABILITY_INSTANCE_FOLD.order) {
    const placement = ABILITY_INSTANCE_FOLD.fields[field];
    if (!placement.hashed) continue;
    const value = placement.read(instance);
    if (typeof value === "string") h = fnv1a64String(h, value);
    else if (typeof value === "boolean") h = fnv1a64U64(h, value ? 1n : 0n);
    else h = fnv1a64U64(h, BigInt(value as number));
  }
  return h;
}

/**
 * Fold a slot array (active or passive) into the hash in ascending array index —
 * the layout's own addressing order (`R-5.5`), never `Array.sort` and never any
 * key order. No allocation.
 */
function foldSlotArray(hash: bigint, array: readonly (AbilityInstance | null)[]): bigint {
  let h = fnv1a64U64(hash, BigInt(array.length));
  for (let i = 0; i < array.length; i += 1) {
    h = fnv1a64U64(h, BigInt(i));
    h = foldSlot(h, array[i]!);
  }
  return h;
}

/**
 * The `R-16.5` state hash of a world. Pure: the same world hashes identically,
 * and nothing is mutated. **It takes no progression argument** — the run's
 * progression is `world.progression` (`02` §2.2), read here, so a caller cannot
 * hash a run without its progression by forgetting to pass one (a hash that took one could be
 * handed a stale or hardcoded value, and a run could level up without the hash
 * moving). The run's ability layout is
 * likewise read from `world.slots` (a `WeakMap` would be invisible to the hash,
 * leaving the build's ability state out of the replay hash).
 *
 * The fold is driven by `WORLD_FIELD_PLACEMENT` (`hashed-fields`): `stateHash`
 * iterates the `R-16.5` steps in order and, for each, folds every `World` member
 * the manifest classifies `hashed`. A member classified `hashed` is therefore
 * unfolded only if the manifest omits it, which `HASHED_FIELDS`/
 * `WORLD_FIELD_PLACEMENT`'s `satisfies` typing turns into a compile error.
 *
 * @throws TypeError if a declared path is missing from the world, or a store
 * row is not an object or lacks a field the manifest declares `=hashed` — a
 * hash that quietly skipped an expected field would be a constant, the vacuity
 * `14` §6's mutation test exists to catch.
 */
export function stateHash(world: World): bigint {
  // R-16.8: the content version is folded into the hash *seed* first.
  let hash = FNV1A64_OFFSET_BASIS;

  // 1. the tick counter, 2.5/3 the non-store World members, 5 the streams — all
  // driven by the manifest, in WORLD_FOLD_STEP_ORDER. The store block ("stores")
  // is folded inside the loop below so the two are interleaved in R-16.5 order.
  for (const step of WORLD_FOLD_STEP_ORDER) {
    if (step === "stores") {
      // 2. every component store, in 02 §4.4 order, ascending entity index
      // inside, hashing only fields the per-store manifest declares =hashed.
      //
      // **The loop distinguishes a REQUIRED store from an OWED one.**
      // A bare `if (store === undefined) continue;` would be a defect: `02` §7.4.1
      // declares 21 of 21 stores and marks 19 `=hashed`, so a silent skip would let
      // the fold quietly cover only part of its declared domain.
      //
      // `STORE_STATUS` (`sim/hash/store-construction`) classifies every
      // `HASH_STORE_ORDER` entry as `"built"` or `"owed"`, and its
      // `satisfies Record<StoreName, …>` makes a new store a compile error until
      // it is classified — so the set cannot widen unnoticed:
      //
      // - **`"built"`** — the world must construct it. An absent or malformed
      //   store **throws**. This closes the silent-omission class loudly: a store
      //   declared hashed and expected to exist can no longer vanish in silence.
      // - **`"owed"`** — declared `=hashed` by `02` §7.4.1 but not yet built,
      //   because the system that would populate it is a later milestone's. The
      //   skip is **deliberate and visible**, and `OWED_STORES` names the
      //   milestone that owes it — `02` §7.4.1's own requirement that the gap be
      //   *"named, checked"* rather than silent.
      //
      // `STORE_STATUS` decides only what a **missing** store means. A store that
      // is present and foldable is always folded, whatever its classification:
      // `"built"` says the world must have it, `"owed"` says the world need not
      // (yet) have it — neither says "do not fold it if it is there". That
      // distinction matters for the D-H1 coverage gate
      // (`tests/unit/sim/hash/hashed-coverage.test.ts`), which installs a
      // synthetic store for every `=hashed` manifest field — including fields
      // whose real store is still owed — to prove the manifest and the fold
      // agree. Skipping a *present* owed store would make that gate unsatisfiable
      // and would also mean a milestone that built the store early got no hash
      // coverage for it.
      for (const storeName of HASH_STORE_ORDER) {
        const raw = world.stores.byName.get(storeName);
        const store = asHashableStore(raw);
        if (store === undefined) {
          if (STORE_STATUS[storeName] === "owed") continue; // declared gap, see OWED_STORES
          throw new TypeError(
            `stateHash: store "${storeName}" is classified "built" in STORE_STATUS ` +
              `(sim/hash/store-construction) and declared =hashed in HASHED_FIELDS ` +
              `(02 §7.4.1), but the world has no such store — the fold would ` +
              `silently skip it (${describeMissing(storeName, raw)}). ` +
              `Build it in createM2ComponentStores, or — if the system that would ` +
              `populate it is a later milestone's — classify it "owed" in ` +
              `STORE_STATUS and name the owning milestone in OWED_STORES, so the ` +
              `gap is declared rather than silent.`,
          );
        }
        hash = fnv1a64String(hash, storeName);
        hash = foldStore(hash, store, foldFieldNamesFor(storeName));
      }
      continue;
    }
    if (step === "step4-progression") {
      // 4. the run's progression, read off the world (R-16.5 step 4), folded by
      // walking RUN_PROGRESSION_PLACEMENT — the row's own classification map, so
      // a field classified `hashed` there cannot be unfolded. Level and XP
      // (R-9.6/R-9.7), the R-10.11 applied-count map and
      // `modifiers`/`appliedSelections`/`nextModifierId` are all folded. Each field's `reader` produces a foldable value
      // (a projection for the record arrays), folded after the field's name; the
      // map's own declaration order is the fixed fold order.
      const run = world.progression;
      for (const field of RUN_PROGRESSION_FOLD_ORDER) {
        const placement = RUN_PROGRESSION_PLACEMENT[field];
        if (!placement.hashed) continue;
        const foldWhen = (placement as { foldWhen?: (r: typeof run) => boolean }).foldWhen;
        if (foldWhen !== undefined && !foldWhen(run)) continue;
        hash = fnv1a64String(hash, field);
        hash = foldValue(hash, placement.reader(run));
      }
      continue;
    }
    if (step === "step4-abilities") {
      // 4 (tail). the run's ability slot arrays (`world.slots`, 04 §13). R-16.5
      // names no ability-slot step; 04 §13 groups the slot arrays with the
      // per-run applied-count map, which is part of step 4's progression, so they
      // fold immediately after it. Folded by walking ABILITY_SLOTS_PLACEMENT, so a
      // field classified `hashed` there cannot be unfolded. Fold in the layout's
      // own addressing order — active, passive, ultimate — which is total by
      // construction: the active array's position IS the slot index (`R-5.5`), and
      // the passive/ultimate regions are singletons whose `slotIndex` is a
      // constant, so a sort on `slotIndex` alone would not be a total order.
      // `null` slots (and a `null` layout before run start) fold a 0 marker so an
      // added/removed ability moves the digest. No allocation; no `Array.sort`; no
      // key order.
      const slots = world.slots;
      if (slots === null) {
        hash = fnv1a64U64(hash, 0n);
      } else {
        hash = fnv1a64U64(hash, 1n);
        for (const field of ABILITY_SLOTS_FOLD_ORDER) {
          const placement = ABILITY_SLOTS_PLACEMENT[field];
          if (!placement.hashed) continue;
          if (placement.fold === "slot-array") {
            // `field` is `keyof AbilitySlots`; the placement's `fold` selects the
            // array field, which TS cannot correlate across the union, so the read
            // is narrowed here (the manifest is the source of that correlation).
            const array = slots[field] as readonly (AbilityInstance | null)[];
            hash = foldSlotArray(hash, array);
          } else {
            hash = foldSlot(hash, slots[field] as AbilityInstance | null);
          }
        }
      }
      // 4 (tail, after the slots). The ability-zone pool (sim/hash/zone-fold).
      hash = foldAbilityZones(hash, world);
      continue;
    }
    hash = foldWorldStep(hash, world, step);
  }

  return hash;
}
