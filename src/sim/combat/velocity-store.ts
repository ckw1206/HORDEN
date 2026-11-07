/**
 * `sim/combat/velocity-store` — the `Velocity` component store (`02` §4.4's
 * `Velocity` row, SoA: `(vx, vy, vz, grounded)` — *"Fixed small vector, swept by
 * movement/gravity for all movers"*).
 *
 * `02` §7.4.1 marks it **`=hashed`** ("Integrated into `Transform` on the next
 * tick"): an enemy carries its velocity across ticks, so two worlds with equal
 * positions and different carried velocity diverge on the next tick. All four
 * columns are folded (`HASHED_FIELDS.Velocity`), so no exclusion table is needed.
 *
 * **Writer.** `sim/ai/enemy-movement-system` writes `vx`/`vz` every tick through
 * {@link VelocityStore.setXZ} (`R-11.8`'s `moveTowards` integration reads the
 * previous tick's value from here). `sim/spawn/spawn-drain` creates the row at
 * realisation so a freshly spawned enemy starts at rest. The player's carried
 * velocity stays on `RunProgression.playerVelX/Z`; the player has no row here.
 *
 * **Determinism (`AGENTS.md` §4).** `slots()` yields ascending slot indices; no
 * clock, no RNG, no `Map`/`Set` iteration.
 */

import { SoAStore } from "@/sim/ecs";

/** `02` §4.4 — the `Velocity` store's column names. */
export const VELOCITY_STORE_FIELDS = ["vx", "vy", "vz", "grounded"] as const;

/** The `Velocity` store's row shape. */
export type VelocityRow = Record<(typeof VELOCITY_STORE_FIELDS)[number], number>;

/**
 * The `Velocity` store (`02` §4.4). One instance per world, built into
 * `world.stores.byName` by `createM2ComponentStores`. Entity-index keyed, so a
 * freed slot must release it (`R-7.7`): a recycled slot must not inherit the dead
 * entity's carried velocity.
 */
export class VelocityStore {
  private readonly store = new SoAStore<(typeof VELOCITY_STORE_FIELDS)[number]>(
    VELOCITY_STORE_FIELDS,
  );

  /** Write a full row for entity slot `index`. */
  set(index: number, row: VelocityRow): void {
    this.store.set(index, row);
  }

  /**
   * Write the ground-plane components, leaving `vy`/`grounded` alone. Writes two
   * columns and builds no row object (`AGENTS.md` §4: per enemy per tick). A slot
   * with no row is left without one.
   */
  setXZ(index: number, vx: number, vz: number): void {
    if (!this.store.has(index)) return;
    this.store.setField(index, "vx", vx);
    this.store.setField(index, "vz", vz);
  }

  /** `vx` of slot `index`, or `0` when the slot carries no row. Allocation-free. */
  vxOf(index: number): number {
    return this.store.getField(index, "vx") ?? 0;
  }

  /** `vz` of slot `index`, or `0` when the slot carries no row. Allocation-free. */
  vzOf(index: number): number {
    return this.store.getField(index, "vz") ?? 0;
  }

  /** The row for entity slot `index`, or `undefined` if the slot carries none. */
  get(index: number): VelocityRow | undefined {
    return this.store.get(index);
  }

  /** Whether entity slot `index` carries a `Velocity` row. */
  has(index: number): boolean {
    return this.store.has(index);
  }

  /** Clear the slot's row (`R-7.7`). */
  remove(index: number): void {
    this.store.delete(index);
  }

  /** Occupied slot indices in **ascending** order (`R-2.11`, `R-16.4`). */
  slots(): Iterable<number> {
    return this.store.slots();
  }
}
