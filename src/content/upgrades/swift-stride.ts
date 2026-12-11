/**
 * `swift_stride` — the mobility passive (`04` §7.6). One of the five MVP
 * passives (`R-10.15`). Move speed feeds the R-3.4 movement path; dash recharge
 * (`R-3.16`) and dash distance (`R-3.18`) are movement stats too.
 */

import {
  SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL,
  SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL,
} from "./constants";
import type { UpgradeDef } from "./types";

export const swiftStride: UpgradeDef = {
  id: "swift_stride" as UpgradeDef["id"],
  name: "Swift Stride",
  description: "Per level: +6% move speed, dash recharges 6% faster and dashes go 6% farther.",
  nameZhHant: "迅捷步伐",
  descriptionZhHant: "每級：移動速度 +6%，衝刺充能加快 6%，衝刺距離增加 6%。",
  iconId: "ico_swift_stride",
  category: "Passive",
  rarity: "Common",
  maxLevel: 8,
  compatibleTags: ["any"],
  synergyTags: ["mobility"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [
    { kind: "statModifier", stat: "moveSpeedPct", mode: "pct", value: 0.06 },
    {
      kind: "statModifier",
      stat: "dashRechargePct",
      mode: "pct",
      value: SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL,
    },
    {
      kind: "statModifier",
      stat: "dashDistancePct",
      mode: "pct",
      value: SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL,
    },
  ],
  fallback: false,
};
