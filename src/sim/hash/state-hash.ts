/**
 * `sim/hash/state-hash` — the `R-16.5` replay state hash. This module owns the
 * *domain* and its *order*; `sim/hash/fnv1a64` owns the fold primitive and
 * `sim/hash/hashed-fields` owns the per-store `=hashed` manifest.
 *
 * `R-16.5`'s order, folded literally:
 *
 * 1. the tick counter (`world.tick`);
 * 2. every component store, in `02` §4.4 order and ascending entity-index order
 *    inside each store, hashing **only** fields declared `=hashed`;
 * 2.5. `world.budget.budget` — the spawn accumulator (`R-11.12`), world state
 *    feeding the next tick's spawn cadence, so it folds immediately after the
 *    store block (`WORLD_FIELD_PLACEMENT.budget === "after-stores"`);
 * 3. the run state: the session phase enum (`R-1.14`) followed by `runTimeS`
 *    (`R-1.15`), `outcome` (`R-1.11`) and `regionIndex` (`R-13`) — the fields
 *    `02` §7.4 lists beside the enum;
 * 4. the player level and XP;
 * 5. the four gameplay RNG stream states (`STREAM_SIM`, `STREAM_COMBAT`,
 *    `STREAM_LOOT`, `STREAM_CHOICE`, indices 0–3). `STREAM_COSMETIC` (index 4)
 *    is excluded (`R-16.1`).
 *
 * The content version is folded in as the *seed* first, per `R-16.8`, so a
 * content change invalidates old replay hashes deliberately rather than
 * silently.
 *
 * Determinism (`AGENTS.md` §4): no wall-clock or unseeded-randomness source
 * (R-16.3), no `Array.sort`, and no order-sensitive iteration of object keys,
 * `Map`s or `Set`s. Store order is the literal `HASH_STORE_ORDER` array; entity
 * order is the stores' own ascending-index iterators (R-2.11, R-16.4).
 */

import type { World } from "@/sim/bootstrap";
import { RNG_STREAM_NAMES, type RngStreamSet } from "@/core/rng";
import { FNV1A64_OFFSET_BASIS, fnv1a64Number, fnv1a64String, fnv1a64U64 } from "./fnv1a64";
import { HASH_STORE_ORDER, hashedFieldsFor } from "./hashed-fields";

/**
 * The player progression `R-16.5` step 4 hashes. `World` has no progression row
 * yet (`02` §2.2's world table has none, and M1's world is a player capsule with
 * no progression systems), so the level and XP reach the hash as an explicit
 * argument — the smallest reversible option (`AGENTS.md` §8) that keeps the hash
 * a pure function of its named domain.
 */
export interface Progression {
  /** The player's current level (R-9.5). */
  readonly level: number;
  /** The player's accumulated XP within the level (R-9.5). */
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
 * The `R-16.5` state hash of a world. Pure: the same world and progression hash
 * identically, and nothing is mutated.
 *
 * @throws TypeError if a store row is not an object or is missing a field the
 * manifest declares `=hashed` — a hash that quietly skipped an expected field
 * would be a constant, which is the vacuity `14` §6's mutation test exists to
 * catch.
 */
export function stateHash(world: World, progression: Progression): bigint {
  // R-16.8: the content version is folded into the hash *seed* first.
  let hash = fnv1a64String(FNV1A64_OFFSET_BASIS, world.contentVersion);

  // 1. the tick counter.
  hash = fnv1a64U64(hash, BigInt(world.tick));

  // 2. every component store, in 02 §4.4 order, ascending entity index inside.
  for (const storeName of HASH_STORE_ORDER) {
    const store = asHashableStore(world.stores.byName.get(storeName));
    if (store === undefined) continue;
    hash = fnv1a64String(hash, storeName);
    hash = foldStore(hash, store, hashedFieldsFor(storeName));
  }

  // 2.5. the spawn budget accumulator (R-11.12): world state that feeds the
  // next tick's spawn cadence, folded immediately after the store block.
  // `WORLD_FIELD_PLACEMENT.budget === "after-stores"` pins this placement.
  hash = fnv1a64Number(hash, world.budget.budget);

  // 3. the run state: the enum (R-1.14) then the rest of the run FSM's state —
  // `runTimeS` (R-1.15), `outcome` (R-1.11) and `regionIndex` (R-13) — the
  // fields `02` §7.4 lists beside the enum. `runSeed` (R-1.2) is an input, not
  // state, and reaches the hash through the stream states it seeds, so it is
  // not folded here.
  hash = fnv1a64String(hash, world.run.phase);
  hash = fnv1a64Number(hash, world.run.runTimeS);
  hash = fnv1a64String(hash, world.run.outcome ?? "unresolved");
  hash = fnv1a64U64(hash, BigInt(world.run.regionIndex));

  // 4. the player level and XP.
  hash = fnv1a64U64(hash, BigInt(progression.level));
  hash = fnv1a64Number(hash, progression.xp);

  // 5. the four gameplay stream states, indices 0-3. RNG_STREAM_NAMES is the
  // R-16.1 ordered list; slice(0, 4) drops STREAM_COSMETIC, which is excluded.
  // `peekState` is the R-16.5 state surface Task 5 added to the stream set.
  const streams = world.rng as unknown as Pick<RngStreamSet, "peekState">;
  for (const name of RNG_STREAM_NAMES.slice(0, 4)) {
    hash = fnv1a64U64(hash, streams.peekState(name));
  }

  return hash;
}
