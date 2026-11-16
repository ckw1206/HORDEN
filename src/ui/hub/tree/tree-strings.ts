/**
 * `ui/hub/tree/tree-strings` — the copy of the Tree screen (`08` §16.3) as a keyed catalog
 * per locale. The Allocate reasons are `08` §16.3's lines. The zh-Hant strings are drafts
 * awaiting the owner's ratification.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const TREE_CATALOG = defineCatalog(
  {
    heading: "Skill Tree",
    caption: "Permanent · Hub only",
    points: "Points",
    allocate: "Allocate",
    allocated: "Allocated",
    price: "Price",
    kindStart: "Start",
    kindBud: "Bud",
    kindBloom: "Bloom",
    kindHeartwood: "Heartwood",
    reasonNotLinked: "Not connected",
    reasonNeedPrefix: "Need",
    reasonNeedSuffix: "Essence",
    reasonPointsMax: "All points spent",
    reasonStart: "Always allocated",
    stateAllocated: "allocated",
    stateAllocatable: "available",
    stateLocked: "locked",
    projectiles: "projectiles per basic attack",
    statusDuration: "status duration",
    respec: "Reset tree",
    respecTitle: "Reset tree",
    respecMessage: "Clears every node but the start node and refunds",
    respecKeep: "Keep tree",
    respecConfirm: "Reset and refund",
    respecNothing: "Nothing to reset",
    purchased: "Node allocated",
    refusalWriteFailed: "The change could not be saved. Nothing was spent.",
    graphLabel: "Skill tree graph",
  },
  {
    heading: "技能樹",
    caption: "永久 · 僅限營地",
    points: "點數",
    allocate: "配置",
    allocated: "已配置",
    price: "價格",
    kindStart: "起點",
    kindBud: "芽點",
    kindBloom: "綻放",
    kindHeartwood: "心材",
    reasonNotLinked: "未相連",
    reasonNeedPrefix: "需要",
    reasonNeedSuffix: "精華",
    reasonPointsMax: "點數已用完",
    reasonStart: "永遠已配置",
    stateAllocated: "已配置",
    stateAllocatable: "可配置",
    stateLocked: "鎖定",
    projectiles: "每次普攻的投射物",
    statusDuration: "狀態持續時間",
    respec: "重置技能樹",
    respecTitle: "重置技能樹",
    respecMessage: "清除起點以外的所有節點，並退還",
    respecKeep: "保留技能樹",
    respecConfirm: "重置並退還",
    respecNothing: "沒有可重置的節點",
    purchased: "節點已配置",
    refusalWriteFailed: "變更未能儲存，未花費任何精華。",
    graphLabel: "技能樹圖",
  },
);

export type TreeStrings = Strings<keyof (typeof TREE_CATALOG)["en-US"]>;

/** The Tree copy in `locale`; a missing key falls back to English. */
export function treeStrings(locale: Locale): TreeStrings {
  return resolveStrings(TREE_CATALOG, locale);
}
