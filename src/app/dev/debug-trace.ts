/**
 * `app/dev/debug-trace` — the ordered `R-16.5` hash-domain trace, and its use as
 * the dev overlay's **hash-diff view** (`15-roadmap.md` §3.2, §5 M1 T9). L6.
 *
 * The hash itself is opaque: two diverging runs produce two different 64-bit
 * digests and nothing more. `15` §3.2's hash-diff view exists to make a
 * divergence *nameable* — "names the first diverging field between two tapes".
 * This module walks the **same domain** `sim/hash/state-hash` folds, and emits
 * one `{ path, value, system }` entry per field, so two traces can be compared
 * field-by-field. Its order is the fold's own manifest order (the one nuance in
 * the seed position is noted below).
 *
 * **Single owner of the order.** The order and domain are not restated here:
 * this module imports `HASH_STORE_ORDER`/`hashedFieldsFor` (per-store), and
 * `WORLD_FIELD_FOLD_ORDER`/`WORLD_FIELD_PLACEMENT` with
 * `RUN_PROGRESSION_FOLD_ORDER`/`RUN_PROGRESSION_PLACEMENT` and
 * `ABILITY_SLOTS_FOLD_ORDER`/`ABILITY_SLOTS_PLACEMENT` from `sim/hash` (the owner,
 * `02` §7.4) and walks *those*. A field a manifest gains appears in the trace with
 * no edit here; `tests/unit/sim/hash/debug-trace.test.ts` pins the trace's path set
 * to the manifests', so a regression to a hand-written list fails the suite.
 *
 * **The trace is not a second hash.** It renders values for a human (hex for a
 * 64-bit state, decimal otherwise); it does not fold them. Its only contract is
 * that its *path set and order* match the hash domain.
 *
 * **What is not mirrored.** The trace covers the fold's field-wise inputs, but it
 * does not reproduce the fold's *order* exactly in one nuance: `stateHash` folds
 * the content version as the seed **before** the tick, while the trace walks the
 * `World` members in `WORLD_FIELD_FOLD_ORDER` (whose first entry is `tick`), so
 * `contentVersion` is emitted where the manifest declares it. Both are in the
 * domain; the diff view compares path sets and per-path values, not the seed
 * offset. This is stated rather than left implied (task 57).
 *
 * **System attribution at M1 granularity.** M1 registers no gameplay systems
 * (`sim/systems/registry`'s `REGISTRY` is empty — the world holds a player
 * capsule), so no field can be attributed to a named system yet. The
 * attribution is therefore by **hash-domain bucket** (`store:Health`,
 * `rng:STREAM_COMBAT`, `tick`, …), which is the granularity M1 has. A later
 * milestone that registers systems with a store→system map refines this; the
 * field is named `system` for that forward compatibility and documented here
 * rather than left ambiguous.
 */

import type { World } from "@/sim";
import type { AbilityInstance } from "@/sim/abilities";
import {
  ABILITY_INSTANCE_FOLD,
  ABILITY_SLOTS_FOLD_ORDER,
  ABILITY_SLOTS_PLACEMENT,
  hashedFieldsFor,
  HASH_STORE_ORDER,
  RUN_PROGRESSION_FOLD_ORDER,
  RUN_PROGRESSION_PLACEMENT,
  WORLD_FIELD_FOLD_ORDER,
  WORLD_FIELD_PLACEMENT,
  type ClassifiedWorldField,
  type WorldFieldPath,
} from "@/sim/hash";
import type { DebugHashedField } from "@/ui/debug";

/** A store the trace can read: ascending-index iteration plus an index lookup. */
interface TraceableStore {
  slots(): Iterable<number>;
  get(index: number): unknown;
}

/** Narrow `unknown` to a {@link TraceableStore}. */
function asTraceableStore(value: unknown): TraceableStore | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = value as Partial<TraceableStore>;
  if (typeof candidate.slots !== "function" || typeof candidate.get !== "function") {
    return undefined;
  }
  return candidate as TraceableStore;
}

/** Render a field value as a string. A 64-bit state is hex; everything else is `String`. */
function renderValue(value: unknown): string {
  if (typeof value === "bigint") {
    return `0x${(value & 0xffffffffffffffffn).toString(16).padStart(16, "0")}`;
  }
  if (value === null || value === undefined) return "—";
  return String(value);
}

/**
 * Walk an absolute world path (`["run", "runTimeS"]`) to its leaf. Mirrors
 * `state-hash`'s own path walk: the trace names no field of its own, so it cannot
 * drift from the manifest it walks.
 */
function readWorldPath(world: World, path: WorldFieldPath): unknown {
  let value: unknown = world;
  for (const key of path) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/**
 * Build the ordered `R-16.5` trace of a world at one tick. The domain is the
 * same as `stateHash`'s: every `World` member the manifest folds (tick, the run
 * state, the budget, the content version, the RNG streams), each store at
 * ascending entity index with its `=hashed` fields, the progression row, then the
 * ability slots. The order is the manifest's own (`WORLD_FIELD_FOLD_ORDER` for the
 * `World` members, then stores, progression, slots), so `contentVersion` — which
 * `stateHash` folds as the *seed*, before the tick — is emitted where the manifest
 * declares it; the diff view compares path sets and per-path values, not the seed
 * offset.
 *
 * **The domain is the fold's own manifests, walked — not a hand-written list
 * here** (task 57, Fix 3). Before task 57 this function hand-listed the paths it
 * emitted and had gone stale: it omitted `run.runTimeS`/`outcome`/`regionIndex`,
 * `budget.budget`, the ability slots, and every progression field tasks 51/54/56
 * added (`modifiers`, `appliedSelections`, `nextModifierId`, `levelUpState`,
 * `graceTicksElapsed`, `pendingLevelCount`, `pendingLevelUpSelection`,
 * `banished`, `rerollsRemaining`, `banishesRemaining`, `essenceEarned`, `orbs`,
 * `playerX/Y/Z`), while claiming to walk the same domain. It now iterates
 * `WORLD_FIELD_FOLD_ORDER`, `RUN_PROGRESSION_FOLD_ORDER` and
 * `ABILITY_SLOTS_FOLD_ORDER` and reads the same manifests the fold reads, so a
 * field the fold gains appears here with no edit — and a test
 * (`tests/unit/sim/hash/debug-trace.test.ts`) pins the two path sets together.
 *
 * The progression reader produces the same projected value the fold folds
 * (a flat array for the record arrays), rendered for a human.
 */
export function buildHashedFieldTrace(world: World): DebugHashedField[] {
  const trace: DebugHashedField[] = [];
  const push = (path: string, value: unknown, system: string): void => {
    trace.push({ path, value: renderValue(value), system });
  };

  // Every `World` member the manifest folds, in WORLD_FIELD_FOLD_ORDER, except
  // the three whose sub-fields need their own walk (`stores`, `progression`,
  // `slots`) — those are handled below exactly as `stateHash` handles them.
  for (const field of WORLD_FIELD_FOLD_ORDER as readonly ClassifiedWorldField[]) {
    if (field === "stores" || field === "progression" || field === "slots") continue;
    const placement = WORLD_FIELD_PLACEMENT[field];
    if (!placement.hashed) continue;
    for (const path of placement.paths) {
      const reader = (placement as { reader?: (w: World, p: WorldFieldPath) => unknown }).reader;
      const value = reader ? reader(world, path) : readWorldPath(world, path);
      const system =
        field === "run"
          ? "run-state"
          : field === "rng"
            ? `rng:${path[0]!}`
            : field === "contentVersion"
              ? "hash-seed"
              : field;
      // The RNG member's path is a bare stream name (`["STREAM_COMBAT"]`); prefix
      // it so the trace reads `rng.STREAM_COMBAT`, matching the view-model's
      // documented dotted-path shape.
      const pathString = field === "rng" ? `rng.${path.join(".")}` : path.join(".");
      push(pathString, value, system);
    }
  }

  // 2. every component store, in the manifest's order, ascending entity index.
  for (const storeName of HASH_STORE_ORDER) {
    const store = asTraceableStore(world.stores.byName.get(storeName));
    if (store === undefined) continue;
    const system = `store:${storeName}`;
    for (const index of store.slots()) {
      const row = store.get(index);
      if (row === null || typeof row !== "object") {
        push(`store.${storeName}[${index}]`, "—", system);
        continue;
      }
      for (const fieldName of hashedFieldsFor(storeName)) {
        push(
          `store.${storeName}[${index}].${fieldName}`,
          (row as Record<string, unknown>)[fieldName],
          system,
        );
      }
    }
  }

  // 4. the run's progression row, walked by its own manifest (the fold's step 4).
  for (const field of RUN_PROGRESSION_FOLD_ORDER) {
    const placement = RUN_PROGRESSION_PLACEMENT[field];
    if (!placement.hashed) continue;
    push(`progression.${field}`, placement.reader(world.progression), "progression");
  }

  // 4b. the run's ability slots (the fold's step-4 tail), walked by their manifest.
  const slots = world.slots;
  if (slots === null) {
    push("slots", "—", "abilities");
  } else {
    for (const field of ABILITY_SLOTS_FOLD_ORDER) {
      const placement = ABILITY_SLOTS_PLACEMENT[field];
      if (!placement.hashed) continue;
      if (placement.fold === "slot-array") {
        const array = slots[field] as readonly (AbilityInstance | null)[];
        push(`slots.${field}.length`, array.length, "abilities");
        for (let i = 0; i < array.length; i += 1) {
          pushSlotTrace(push, `slots.${field}[${i}]`, array[i]!, "abilities");
        }
      } else {
        pushSlotTrace(push, `slots.${field}`, slots[field] as AbilityInstance | null, "abilities");
      }
    }
  }

  return trace;
}

/** Emit one ability slot's folded fields (`ABILITY_INSTANCE_FOLD`'s hashed set). */
function pushSlotTrace(
  push: (path: string, value: unknown, system: string) => void,
  prefix: string,
  instance: AbilityInstance | null,
  system: string,
): void {
  if (instance === null) {
    push(prefix, "—", system);
    return;
  }
  for (const field of ABILITY_INSTANCE_FOLD.order) {
    const placement = ABILITY_INSTANCE_FOLD.fields[field];
    if (!placement.hashed) continue;
    push(`${prefix}.${field}`, placement.read(instance), system);
  }
}
