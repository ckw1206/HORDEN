/**
 * `sim/combat/knockback-store` — the `KnockbackState` store (`02` §4.4): per entity,
 * the tick its `R-3.12` knockback immunity window ends. Index-keyed and folded by
 * the `R-16.5` hash (`02` §7.4.1: `immunityUntilTick` is `=hashed`).
 */

import { SoAStore } from "@/sim/ecs";

/** The `KnockbackState` row fields (`02` §4.4). */
export const KNOCKBACK_STATE_FIELDS = ["immunityUntilTick"] as const;

/** The `KnockbackState` store's row shape. */
export type KnockbackStateRow = Record<(typeof KNOCKBACK_STATE_FIELDS)[number], number>;

/** The `KnockbackState` store (`02` §4.4). One instance per world. */
export class KnockbackStateStore {
  private readonly store = new SoAStore<(typeof KNOCKBACK_STATE_FIELDS)[number]>(
    KNOCKBACK_STATE_FIELDS,
  );

  /** `R-3.12`: whether entity slot `index` ignores a knockback at `nowTick`. */
  isImmune(index: number, nowTick: number): boolean {
    const until = this.store.getField(index, "immunityUntilTick");
    return until !== undefined && nowTick < until;
  }

  /** `R-3.12`: open slot `index`'s immunity window, ending at `untilTick`. */
  startImmunity(index: number, untilTick: number): void {
    this.store.setField(index, "immunityUntilTick", untilTick);
  }

  /** The row for entity slot `index`, or `undefined` if the slot carries none. */
  get(index: number): KnockbackStateRow | undefined {
    return this.store.get(index);
  }

  /** Clear the slot's row (`R-7.7`: a freed slot must not inherit a window). */
  remove(index: number): void {
    this.store.delete(index);
  }

  /** Occupied entity slot indices in ascending order (`R-2.11`, `R-16.4`). */
  slots(): Iterable<number> {
    return this.store.slots();
  }
}
