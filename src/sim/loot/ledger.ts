/** `sim/loot/ledger` — the frozen copy of the run ledger the run result carries (`R-23.14`). */

import type { RunLootLedger } from "@/core/contracts";
import type { LootState } from "./types";

/** Copy the run's collected loot into an immutable {@link RunLootLedger}. */
export function lootLedgerSnapshot(loot: LootState): RunLootLedger {
  const items = loot.ledger.items.map((item) =>
    Object.freeze({
      baseId: item.baseId,
      rarity: item.rarity,
      affixes: Object.freeze(
        item.affixes.map((a) => Object.freeze({ affixId: a.affixId, q: a.q })),
      ),
    }),
  );
  return Object.freeze({
    items: Object.freeze(items),
    emberShards: loot.ledger.emberShards,
    aetherCores: loot.ledger.aetherCores,
    gold: loot.ledger.gold,
    mendingSigils: loot.ledger.mendingSigils,
  });
}
