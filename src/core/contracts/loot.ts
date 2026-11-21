/**
 * `core/contracts/loot` — the run loot ledger vocabulary shared across layers
 * (`R-23.14`, `20-equipment.md` §8). Declared here, in the lowest layer that produces it:
 * `sim` fills it, `services/save` credits it at the settle, `ui` lists it on the results
 * screen. Types only.
 */

/** One collected item as the run holds it: no uid yet (`12` §16 assigns it at settle). */
export interface LootItemDrop {
  /** `content/gear` base item id (`R-23.11`). */
  readonly baseId: string;
  /** `R-23.2` — `common`, `rare`, `epic` or `ultimate`. */
  readonly rarity: "common" | "rare" | "epic" | "ultimate";
  /** `R-23.5` — the rolled affixes; fixed at drop. */
  readonly affixes: readonly { readonly affixId: string; readonly q: number }[];
}

/**
 * `R-23.14` — the run loot ledger: what the run collected, in collection order. Credited to
 * the profile once, in the settle transaction, on every outcome.
 */
export interface RunLootLedger {
  readonly items: readonly LootItemDrop[];
  /** `R-23.6` — Ember Shards collected. */
  readonly emberShards: number;
  /** `R-23.6` — Aether Cores collected. */
  readonly aetherCores: number;
  /** `R-23.17` — gold collected (before the balance cap). */
  readonly gold: number;
  /** `R-23.31` — Mending Sigils collected. */
  readonly mendingSigils: number;
}

/** A ledger with nothing in it. */
export const EMPTY_LOOT_LEDGER: RunLootLedger = Object.freeze({
  items: Object.freeze([]) as readonly LootItemDrop[],
  emberShards: 0,
  aetherCores: 0,
  gold: 0,
  mendingSigils: 0,
});
