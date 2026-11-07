/**
 * `ui/overlays/level-up/level-up-actions` — the handlers the overlay wires to clicks and
 * keys. Each one forwards to the {@link RunUiBridge} (`08` §3.4, §7.3).
 *
 * Select and skip resolve the offer. The sim applies a selection on its next tick and the
 * projection still reads `LEVEL_UP` until then, so a held `Enter` or a second click would
 * otherwise send a second command; the first resolving command wins and later ones are
 * dropped until the offer changes (a new actions object is created per {@link offerKey}).
 * Reroll and banish are not latched: the sim owns their budgets (`R-9.10`, `R-18.20`).
 */

import type { RunUiBridge } from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";
import type { LevelUpView } from "./level-up-view";

/** What a click or a key on the overlay does. */
export interface LevelUpActions {
  /** Pick a card. Ignored for an id that is not on this offer. */
  select(upgradeDefId: UpgradeDefId): void;
  /** Decline the offer (`R-9.10`; always available). */
  skip(): void;
  /** Redraw the offer. Ignored when the offer reports no rerolls. */
  reroll(): void;
  /** Remove a card from the pool. Ignored when the offer reports no banishes. */
  banish(upgradeDefId: UpgradeDefId): void;
}

/** Build the handlers for one offer. */
export function createLevelUpActions(bridge: RunUiBridge, view: LevelUpView): LevelUpActions {
  let resolved = false;
  const offered = (id: UpgradeDefId): boolean => view.cards.some((c) => c.upgradeDefId === id);
  return {
    select(id) {
      if (resolved || !offered(id)) return;
      resolved = true;
      bridge.selectUpgrade(id);
    },
    skip() {
      if (resolved) return;
      resolved = true;
      bridge.skipLevelUp();
    },
    reroll() {
      if (view.rerolls <= 0) return;
      bridge.reroll();
    },
    banish(id) {
      if (view.banishes <= 0 || !offered(id)) return;
      bridge.banish(id);
    },
  };
}
