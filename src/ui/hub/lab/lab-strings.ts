/**
 * `ui/hub/lab/lab-strings` — the copy of `UpgradeLaboratory` (`08` §4.3), as a keyed catalog
 * per locale (UI v2 F9). "Max level" and the "Insufficient Essence — need N" prefix are the
 * strings of `05` §9.4's ordered check; the refusal lines are the `PurchaseOutcome` reasons of
 * `08` §4.6 in words. The zh-Hant-TW strings are drafts awaiting the owner's ratification.
 */

import type { PurchaseOutcome } from "@/core/contracts";
import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

type Refusal = Extract<PurchaseOutcome, { ok: false }>["reason"];

export const LAB_CATALOG = defineCatalog(
  {
    heading: "Upgrade Laboratory",
    caption: "Permanent · Hub only",
    level: "Level",
    levelShort: "Lv",
    next: "Next",
    price: "Price",
    buy: "Purchase",
    max: "Max level",
    needPrefix: "Insufficient Essence — need",
    capped: "Effect capped",
    noNextLevel: "No further levels",
    noEffectFor: "No effect for the {class}",
    purchased: "Upgrade purchased",
    back: "Back",
    refusalMaxLevel: "That upgrade is at its maximum level.",
    refusalInsufficient: "Not enough Essence for that upgrade.",
    refusalRunLive: "Upgrades cannot be bought while a run is in progress.",
    refusalWriteFailed: "The purchase could not be saved. Nothing was spent.",
  },
  {
    heading: "升級實驗室",
    caption: "永久 · 僅限營地",
    level: "等級",
    levelShort: "Lv",
    next: "下一級",
    price: "價格",
    buy: "購買",
    max: "已達最高等級",
    needPrefix: "精華不足 — 需要",
    capped: "效果已達上限",
    noNextLevel: "沒有更高等級",
    noEffectFor: "對{class}無效果",
    purchased: "升級已購買",
    back: "返回",
    refusalMaxLevel: "此升級已達最高等級。",
    refusalInsufficient: "精華不足，無法購買此升級。",
    refusalRunLive: "冒險進行中無法購買升級。",
    refusalWriteFailed: "購買未能儲存，未花費任何精華。",
  },
);

export type LabStrings = Strings<keyof (typeof LAB_CATALOG)["en-US"]>;

/** The laboratory copy in `locale`; a missing key falls back to English. */
export function labStrings(locale: Locale): LabStrings {
  return resolveStrings(LAB_CATALOG, locale);
}

/** The catalog key of the text shown for each refused purchase (`08` §4.6). */
export const REFUSAL_KEY: Readonly<Record<Refusal, keyof LabStrings>> = {
  MAX_LEVEL: "refusalMaxLevel",
  INSUFFICIENT_ESSENCE: "refusalInsufficient",
  RUN_LIVE: "refusalRunLive",
  WRITE_FAILED: "refusalWriteFailed",
};
