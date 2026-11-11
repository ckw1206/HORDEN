/**
 * `swift_stride` — the mobility passive (`04` §7.6). One of the five MVP
 * passives (`R-10.15`). Move speed feeds the R-3.4 movement path; dash recharge
 * is expressed as a movement stat for the MVP surface.
 */

import { SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL } from "./constants";
import type { UpgradeDef } from "./types";

export const swiftStride: UpgradeDef = {
  id: "swift_stride" as UpgradeDef["id"],
  name: "Swift Stride",
  description: "You move faster and your dashes come back sooner.",
  nameZhHant: "迅捷步伐",
  descriptionZhHant: "移動更快，衝刺冷卻更短。",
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
  ],
  fallback: false,
};
