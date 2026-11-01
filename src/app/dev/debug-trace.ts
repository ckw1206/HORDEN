/**
 * `app/dev/debug-trace` — the ordered `R-16.5` hash-domain trace, and its use as
 * the dev overlay's **hash-diff view** (`15-roadmap.md` §3.2, §5 M1 T9). L6.
 *
 * The hash itself is opaque: two diverging runs produce two different 64-bit
 * digests and nothing more. `15` §3.2's hash-diff view exists to make a
 * divergence *nameable* — "names the first diverging field between two tapes".
 * This module walks the **same domain, in the same order** `sim/hash/state-hash`
 * folds, and emits one `{ path, value, system }` entry per field, so two traces
 * can be compared field-by-field.
 *
 * **Single owner of the order.** The order is not restated here: this module
 * imports `HASH_STORE_ORDER` and `hashedFieldsFor` from `sim/hash` (the owner,
 * `02` §7.4) and walks *those*. A store added to the manifest appears in the
 * trace with no edit here.
 *
 * **The trace is not a second hash.** It renders values for a human (hex for a
 * 64-bit state, decimal otherwise); it does not fold them. Its only contract is
 * that its *path set and order* match the hash domain.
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
import { HASH_STORE_ORDER, hashedFieldsFor } from "@/sim/hash";
import { RNG_STREAM_NAMES, type RngStreamSet } from "@/core/rng";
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
 * Build the ordered `R-16.5` trace of a world at one tick. The order mirrors
 * `stateHash`: content seed, tick, each store (ascending entity index, each
 * `=hashed` field), the run phase, progression, then the four gameplay streams.
 *
 * The progression is `world.progression` (`02` §2.2), the same row `stateHash`
 * reads — the trace takes no separate progression argument to drift from it.
 */
export function buildHashedFieldTrace(world: World): DebugHashedField[] {
  const trace: DebugHashedField[] = [];
  const push = (path: string, value: unknown, system: string): void => {
    trace.push({ path, value: renderValue(value), system });
  };

  // The content seed (R-16.8) — the hash folds it first; the trace names it so a
  // content-version change is visible as a divergence at the very first field.
  push("contentVersion", world.contentVersion, "hash-seed");

  // 1. the tick counter.
  push("tick", world.tick, "tick");

  // 2. every component store, in 02 §4.4 order, ascending entity index inside.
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
      for (const field of hashedFieldsFor(storeName)) {
        push(
          `store.${storeName}[${index}].${field}`,
          (row as Record<string, unknown>)[field],
          system,
        );
      }
    }
  }

  // 3. the run-state enum (session phase, R-1.14).
  push("run.phase", world.run.phase, "run-state");

  // 4. the run's progression (level, XP, applied-count map).
  push("progression.level", world.progression.level, "progression");
  push("progression.xpTotal", world.progression.xpTotal, "progression");
  for (const entry of world.progression.appliedCounts) {
    push(`progression.appliedCounts.${entry.id}`, entry.count, "progression");
  }

  // 5. the four gameplay stream states (indices 0-3; STREAM_COSMETIC excluded).
  const streams = world.rng as unknown as Pick<RngStreamSet, "peekState">;
  for (const name of RNG_STREAM_NAMES.slice(0, 4)) {
    push(`rng.${name}`, streams.peekState(name), `rng:${name}`);
  }

  return trace;
}
