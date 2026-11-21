/**
 * `ui/hud/loot-toasts` — the loot toast of `08` §9.3 and §16.4: one screen-space line per
 * collected pickup, showing the rarity as a colour swatch and as a word (`08` §12). A gear
 * pickup reads "<Rarity> gear"; the pickup event carries the rarity and not the item's id, so
 * the toast cannot name the item or its slot. Materials arrive already collapsed to one
 * "+n Ember Shards" entry per round by the run tally. Each toast leaves after
 * {@link TOAST_DISMISS_MS}; at most {@link LOOT_TOASTS_SHOWN} show at once. Read-only.
 */

import { useEffect, useRef, useState } from "react";
import {
  fill,
  gearRarityWord,
  gearStrings,
  scheduleDismiss,
  TOAST_DISMISS_MS,
  type Locale,
} from "../root/kit";
import { selectLootFeed, useRunUiSelector, type LootFeedEntry } from "../store";
import { useHudLocale, useHudStrings } from "./hud-context";
import type { HudStrings } from "./hud-strings";

/** The toast concurrency cap (`08` Deferred item 8: "a small fixed toast cap"). */
export const LOOT_TOASTS_SHOWN = 4;

/** The words of one entry. */
export function lootToastText(entry: LootFeedEntry, strings: HudStrings, locale: Locale): string {
  if (entry.lootKind === "gear") {
    return fill(strings.lootGear, { rarity: gearRarityWord(entry.rarity ?? "common", locale) });
  }
  const gear = gearStrings(locale);
  return fill(strings.lootMaterial, {
    amount: entry.amount,
    name: gear[TOAST_NAME[entry.lootKind]],
  });
}

/** The gear-text key naming each non-gear pickup (`R-23.29`, `R-23.31` add the last two). */
const TOAST_NAME = {
  ember_shard: "emberShards",
  aether_core: "aetherCores",
  lodestone: "lodestone",
  mending_sigil: "mendingSigils",
} as const satisfies Record<Exclude<LootFeedEntry["lootKind"], "gear">, string>;

/** The toast list's markup, hook-free. */
export function LootToastsView({ entries }: { readonly entries: readonly LootFeedEntry[] }) {
  const strings = useHudStrings();
  const locale = useHudLocale();
  const shown = entries.slice(-LOOT_TOASTS_SHOWN);
  return (
    <div
      className="hz-loot-toasts"
      role="status"
      aria-live="polite"
      aria-label={strings.lootLabel}
      data-testid="hud-loot-toasts"
    >
      {shown.map((entry) => (
        <div
          key={entry.seq}
          className="hz-loot-toast"
          data-testid="hud-loot-toast"
          data-kind={entry.lootKind}
          data-rarity={entry.rarity ?? "none"}
        >
          {lootToastText(entry, strings, locale)}
        </div>
      ))}
    </div>
  );
}

/** The toast list wired to the run tally's feed; each entry expires on its own timer. */
export function ConnectedLootToasts() {
  const feed = useRunUiSelector(selectLootFeed);
  const [expired, setExpired] = useState<ReadonlySet<number>>(() => new Set());
  const scheduled = useRef<Map<number, () => void>>(new Map());
  useEffect(() => {
    for (const entry of feed) {
      if (scheduled.current.has(entry.seq)) continue;
      scheduled.current.set(
        entry.seq,
        scheduleDismiss(() => setExpired((prev) => new Set(prev).add(entry.seq)), TOAST_DISMISS_MS),
      );
    }
  }, [feed]);
  useEffect(
    () => () => {
      for (const cancel of scheduled.current.values()) cancel();
    },
    [],
  );
  const live = feed.filter((entry) => !expired.has(entry.seq));
  return live.length === 0 ? null : <LootToastsView entries={live} />;
}
