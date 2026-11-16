/**
 * `sim/combat/status-store` — the per-world map from an entity handle to its
 * `StatusContainer` (`R-8.1`). It lives in `sim/combat/**` so the
 * `StatusEffectSystem` (`sim/systems/**`) stays a thin SystemDef, matching the
 * layout of `10` §3.1 (logic in `sim/combat/`, one registered-system file per
 * system in `sim/systems/`).
 *
 * **Determinism (`AGENTS.md` §4, R-16.4).** The store holds its containers in a
 * plain array kept in **ascending entity index order**, never a `Map`/`Set`
 * iterated for an outcome. `forEachAscending` walks that array, so two runs of
 * the same seed visit entities in the same order. Insertion keeps the order by
 * index, so the array is a deterministic projection of the handle set, not of
 * insertion time.
 *
 * No allocation on the hot path: `forEachAscending` reuses no scratch and passes
 * the existing container through; the only allocation is at first insert.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { StatusContainer, type StatusInstance } from "./status";

/**
 * The per-instance fields `StatusStore.get` folds, in this order (`R-8.1`). The
 * container's own bookkeeping (`id`, the creation ordinal) is ordering only and is
 * represented by the array's order. A `null` `sourceHandle` folds as `-1`.
 */
export const STATUS_INSTANCE_FOLD_FIELDS = [
  "kind",
  "stacks",
  "remainingTicks",
  "nextTickAt",
  "magnitude",
  "sourceDamage",
  "element",
  "sourceHandle",
  "contagion",
] as const satisfies readonly (keyof StatusInstance)[];

/** The hashed `StatusEffects` row (`02` §7.4.1). */
export interface StatusEffectsRow {
  /** Every live instance's {@link STATUS_INSTANCE_FOLD_FIELDS}, flattened in creation order. */
  readonly instances: (string | number)[];
  count: number;
  /** `R-8.9`: the tick the stun ends; `-1` when never stunned. */
  stunUntilTick: number;
  /** `R-8.6`: the tick Freeze Immunity clears; `-1` when never immune. */
  freezeImmunityUntil: number;
}

/** One occupied entity slot and its container. */
interface StatusEntry {
  readonly index: number;
  readonly handle: EntityHandle;
  readonly container: StatusContainer;
}

/**
 * The per-world status containers (`R-8.1`). One instance per world; the
 * `StatusEffectSystem` owns it.
 */
export class StatusStore {
  private entries: StatusEntry[] = [];

  /** The container for `handle`, creating it on first use (unequal by index). */
  containerFor(handle: EntityHandle): StatusContainer {
    const index = idx(handle);
    const existing = this.findIndex(index);
    if (existing >= 0) return this.entries[existing]!.container;
    const container = new StatusContainer(handle);
    const entry: StatusEntry = { index, handle, container };
    // Insert keeping ascending index order (deterministic traversal, R-16.4).
    let at = 0;
    while (at < this.entries.length && this.entries[at]!.index < index) at += 1;
    this.entries.splice(at, 0, entry);
    return container;
  }

  /** The container for `handle`, or `undefined` if the entity carries none. */
  peek(handle: EntityHandle): StatusContainer | undefined {
    const at = this.findIndex(idx(handle));
    return at >= 0 ? this.entries[at]!.container : undefined;
  }

  /**
   * Release an entity's container entirely, so a recycled slot starts clean
   * (`R-7.7`, `R-8.1`): otherwise one entity's Burn/Poison/Slow survives
   * despawn and is inherited by the next entity in its slot. A no-op when the
   * entity carries no container. Called from the same place the health record is
   * unlinked — `CleanupSystem.finalizeDying` — so every per-entity store releases
   * on the same despawn boundary.
   */
  remove(handle: EntityHandle): void {
    const at = this.findIndex(idx(handle));
    if (at >= 0) this.entries.splice(at, 1);
  }

  /** `R-8.9`/`R-8.3`: whether `handle` is stunned or frozen at `nowTick`. */
  isActionLocked(handle: EntityHandle, nowTick: number): boolean {
    const container = this.peek(handle);
    return container !== undefined && container.isActionLocked(nowTick);
  }

  /** The number of entities that carry a container. */
  get size(): number {
    return this.entries.length;
  }

  /**
   * Visit every occupied entity's container in ascending entity-index order
   * (`R-2.11`, R-16.4). `fn` receives the handle and its container.
   */
  forEachAscending(fn: (handle: EntityHandle, container: StatusContainer) => void): void {
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      fn(entry.handle, entry.container);
    }
  }

  /**
   * `R-16.5` — the occupied entity indices, ascending (the store's own order). With
   * {@link get} this is the `{ slots(), get() }` surface the state-hash fold reads.
   */
  *slots(): Iterable<number> {
    for (let i = 0; i < this.entries.length; i += 1) yield this.entries[i]!.index;
  }

  /**
   * `R-16.5` — the hashed row for entity `index`, or `undefined`. One reused row:
   * `instances` flattens each live instance in creation order (`R-8.1`) as
   * {@link STATUS_INSTANCE_FOLD_FIELDS}; `count` is the live instance count; and
   * the two timers the container holds outside its instances, the stun end tick
   * (`R-8.9`) and the Freeze-Immunity end tick (`R-8.6`), each decide a future
   * tick. The row is valid until the next call.
   */
  get(index: number): StatusEffectsRow | undefined {
    const at = this.findIndex(index);
    if (at < 0) return undefined;
    const container = this.entries[at]!.container;
    const row = this.row;
    const flat = row.instances;
    flat.length = 0;
    for (let i = 0; i < container.instances.length; i += 1) {
      const inst = container.instances[i]!;
      for (let f = 0; f < STATUS_INSTANCE_FOLD_FIELDS.length; f += 1) {
        const value = inst[STATUS_INSTANCE_FOLD_FIELDS[f]!];
        flat.push(
          value === null
            ? -1
            : typeof value === "boolean"
              ? value
                ? 1
                : 0
              : (value as string | number),
        );
      }
    }
    row.count = container.instances.length;
    row.stunUntilTick = container.stunEndTick;
    row.freezeImmunityUntil = container.freezeImmunityEndTick;
    return row;
  }

  private readonly row: StatusEffectsRow = {
    instances: [],
    count: 0,
    stunUntilTick: -1,
    freezeImmunityUntil: -1,
  };

  private findIndex(index: number): number {
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.index === index) return i;
    }
    return -1;
  }
}
