/**
 * `ui/hub/tree/tree-strings` — the copy of the Tree screen (`08` §16.3) as a keyed catalog
 * per locale. The Allocate reasons are `08` §16.3's lines. The zh-Hant strings are drafts
 * awaiting the owner's ratification.
 */

import type { TreeOutcome } from "@/core/contracts";
import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const TREE_CATALOG = defineCatalog(
  {
    heading: "Skill Tree",
    graphHint: "Arrows move to a linked node · Enter selects",
    refund: "refund",
    points: "Points",
    allocate: "Allocate",
    entries: "Entries",
    effect: "Effect",
    drawback: "Drawback",
    legend: "Legend",
    classKeys: "Switch class",
    allocateKey: "Enter",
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
    graphLabel: "Skill tree graph",
    classes: "Class",
    allocatedToast: "Node allocated",
    resetToast: "Tree reset",
    refusalNotConnected: "That node is not connected to your tree.",
    refusalPointsMax: "All points are spent.",
    refusalInsufficient: "Not enough Essence for that node.",
    refusalNotAllowed: "That node cannot be allocated.",
    refusalRunLive: "The tree cannot change while a run is in progress.",
    refusalWriteFailed: "The change could not be saved. Nothing was spent.",
    refusalNothing: "There is nothing to reset.",
  },
  {
    heading: "技能樹",
    graphHint: "方向鍵移至相連節點 · Enter 選取",
    refund: "退還",
    points: "點數",
    allocate: "配置",
    entries: "效果",
    effect: "特效",
    drawback: "代價",
    legend: "圖例",
    classKeys: "切換職業",
    allocateKey: "Enter",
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
    graphLabel: "技能樹圖",
    classes: "職業",
    allocatedToast: "節點已配置",
    resetToast: "技能樹已重置",
    refusalNotConnected: "該節點未與你的技能樹相連。",
    refusalPointsMax: "點數已用完。",
    refusalInsufficient: "精華不足，無法配置該節點。",
    refusalNotAllowed: "無法配置該節點。",
    refusalRunLive: "冒險進行中無法更改技能樹。",
    refusalWriteFailed: "變更未能儲存，未花費任何精華。",
    refusalNothing: "沒有可重置的內容。",
  },
);

/** The catalog key of the line shown for each refused tree action. */
export const TREE_REFUSAL_KEY: Readonly<
  Record<Extract<TreeOutcome, { ok: false }>["reason"], keyof (typeof TREE_CATALOG)["en-US"]>
> = {
  RUN_LIVE: "refusalRunLive",
  WRITE_FAILED: "refusalWriteFailed",
  NOT_ALLOWED: "refusalNotAllowed",
  NOT_CONNECTED: "refusalNotConnected",
  POINTS_MAX: "refusalPointsMax",
  INSUFFICIENT_ESSENCE: "refusalInsufficient",
  NOTHING_TO_RESET: "refusalNothing",
};

export type TreeStrings = Strings<keyof (typeof TREE_CATALOG)["en-US"]>;

/** The Tree copy in `locale`; a missing key falls back to English. */
export function treeStrings(locale: Locale): TreeStrings {
  return resolveStrings(TREE_CATALOG, locale);
}
