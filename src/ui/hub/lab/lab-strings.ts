/**
 * `ui/hub/lab/lab-strings` — the copy of `UpgradeLaboratory` (`08` §4.3). The refusal lines
 * are the `PurchaseOutcome` reasons of `08` §4.6 in words; "Max level" and the
 * "Insufficient Essence — need N" prefix are the strings of `05` §9.4's ordered check.
 */

import type { PurchaseOutcome } from "@/core/contracts";

type Refusal = Extract<PurchaseOutcome, { ok: false }>["reason"];

export const LAB_STRINGS = {
  heading: "Laboratory",
  essence: "Essence",
  level: "Level",
  next: "Next level",
  price: "Price",
  buy: "Buy",
  max: "Max level",
  needPrefix: "Insufficient Essence — need",
  capped: "Effect capped",
  noNextLevel: "No further levels",
  purchased: "Upgrade purchased.",
  back: "Back",
} as const;

/** The text shown for each refused purchase (`08` §4.6); the row's level never changes. */
export const REFUSAL_TEXT: Readonly<Record<Refusal, string>> = {
  MAX_LEVEL: "That upgrade is at its maximum level.",
  INSUFFICIENT_ESSENCE: "Not enough Essence for that upgrade.",
  RUN_LIVE: "Upgrades cannot be bought while a run is in progress.",
  WRITE_FAILED: "The purchase could not be saved. Nothing was spent.",
};
