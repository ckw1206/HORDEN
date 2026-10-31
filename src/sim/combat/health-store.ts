/**
 * `sim/combat/health-store` — the per-world collection of `HealthRecord`s keyed
 * by entity (task 22, `R-7.1`). It lives in `sim/combat/**` so the
 * `HealthSystem`/`CleanupSystem` (`sim/systems/**`) stay thin SystemDefs,
 * matching the `10` §2.3 L2 split ("logic in `sim/combat/`, one registered-system
 * file per system in `sim/systems/`").
 *
 * **Determinism (`AGENTS.md` §4, R-16.4).** Records are held in a plain array
 * kept in **ascending entity index order**, never a `Map`/`Set` iterated for an
 * outcome. `forEachAscending` walks that array, so two runs of the same seed
 * visit entities in the same order (`R-2.11`): the hot path iterates ascending
 * entity-index order.
 *
 * No allocation on the hot path: `forEachAscending` passes the existing record
 * through; the only allocation is at first insert.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { createHealth, type HealthRecord } from "./health";

/** One occupied entity slot and its health record. */
interface HealthEntry {
  readonly index: number;
  readonly handle: EntityHandle;
  readonly record: HealthRecord;
}

/**
 * The `Health` store row as `02` §4.4 declares it: the five scalars the design
 * names for the store (`health, maxHealth, shield, shieldMax, regen`) plus the
 * two tick fields the `HealthRecord` carries and which decide a **future** tick
 * — `invulnerableUntilTick` (`R-7.5`'s i-frame window) and `dyingUntilTick`
 * (`R-7.6`'s despawn clock). `02` §7.4.1 marks `Health` "Yes — all fields", and
 * both tick fields are read by `isDying`/`deathWindowElapsed` each tick, so the
 * row exposes them by name for the `R-16.5` fold (review finding 91-2: a death
 * or i-frame timing divergence was invisible to the hash).
 */
export interface HealthRow {
  readonly health: number;
  readonly maxHealth: number;
  readonly shield: number;
  readonly shieldMax: number;
  readonly regen: number;
  readonly invulnerableUntilTick: number;
  readonly dyingUntilTick: number;
}

/**
 * The per-world health records (`R-7.1`). One instance per world; the health
 * systems own it.
 */
export class HealthStore {
  private entries: HealthEntry[] = [];

  /** The record for `handle`, creating it on first use (unique by index). */
  recordFor(handle: EntityHandle): HealthRecord {
    const index = idx(handle);
    const existing = this.findIndex(index);
    if (existing >= 0) return this.entries[existing]!.record;
    const record = createHealth();
    const entry: HealthEntry = { index, handle, record };
    // Insert keeping ascending entity-index order (deterministic traversal, R-16.4).
    let at = 0;
    while (at < this.entries.length && this.entries[at]!.index < index) at += 1;
    this.entries.splice(at, 0, entry);
    return record;
  }

  /** The record for `handle`, or `undefined` if the entity carries none. */
  peek(handle: EntityHandle): HealthRecord | undefined {
    const at = this.findIndex(idx(handle));
    return at >= 0 ? this.entries[at]!.record : undefined;
  }

  /** The record for entity slot `index`, or `undefined` if unoccupied. */
  recordAt(index: number): HealthRecord | undefined {
    const at = this.findIndex(index);
    return at >= 0 ? this.entries[at]!.record : undefined;
  }

  /** Whether entity slot `index` carries a health record. */
  has(index: number): boolean {
    return this.findIndex(index) >= 0;
  }

  /**
   * Occupied entity slot indices in ascending order (`R-2.11`, R-16.4). This is
   * the `{ slots(), get() }` shape the `R-16.5` fold reads (`sim/hash/state-hash`
   * `asHashableStore`), so the health the systems write is the health the hash
   * folds — one store, no split.
   */
  *slots(): Iterable<number> {
    for (let i = 0; i < this.entries.length; i += 1) yield this.entries[i]!.index;
  }

  /**
   * The `02` §4.4 `Health` row for entity slot `index`, or `undefined` if the
   * slot is unoccupied. The row carries the design's declared field names
   * (`regen` for the record's `healthRegenPerSecond`), and the two tick fields
   * that decide a future tick, so `R-16.5`'s fold reads the store by the names
   * `02` §7.4.1 declares `=hashed`.
   */
  get(index: number): HealthRow | undefined {
    const record = this.recordAt(index);
    if (record === undefined) return undefined;
    return {
      health: record.health,
      maxHealth: record.maxHealth,
      shield: record.shield,
      shieldMax: record.shieldMax,
      regen: record.healthRegenPerSecond,
      invulnerableUntilTick: record.invulnerableUntilTick,
      dyingUntilTick: record.dyingUntilTick,
    };
  }

  /** Remove an entity's record entirely (after despawn). */
  remove(handle: EntityHandle): void {
    const at = this.findIndex(idx(handle));
    if (at >= 0) this.entries.splice(at, 1);
  }

  /** Number of entities with a health record. */
  get size(): number {
    return this.entries.length;
  }

  /**
   * Visit every entity's health record in ascending entity-index order
   * (`R-2.11`, R-16.4). `fn` receives the handle and its record.
   */
  forEachAscending(fn: (handle: EntityHandle, record: HealthRecord) => void): void {
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      fn(entry.handle, entry.record);
    }
  }

  private findIndex(index: number): number {
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.index === index) return i;
    }
    return -1;
  }
}
