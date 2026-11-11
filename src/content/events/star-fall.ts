/**
 * `star_fall` — Star Fall (`01` R-19.7). Telegraphed stars fall around the player
 * every interval, through `hazard_rain`.
 */

import type { RoundEventDef } from "@/content/keys";
import {
  EVENT_STAR_DURATION_S,
  EVENT_STAR_MIN_ROUND,
  EVENT_STAR_WEIGHT,
  STAR_FALL_INTERVAL_S,
  STAR_FALL_RADIUS_M,
  STAR_HEAL_GLOBE_CHANCE,
  STAR_IMPACT_DAMAGE,
  STAR_IMPACT_RADIUS_M,
  STAR_SHARD_ORB_COUNT,
  STAR_TELEGRAPH_S,
} from "./constants";

export const starFall: RoundEventDef = {
  id: "star_fall",
  displayName: "Star Fall",
  description: "Stars crash down around you: dodge them, collect the shards.",
  nameZhHant: "隕星墜落",
  descriptionZhHant: "隕星在你周圍墜落：閃避它們，並收集碎片。",
  weight: EVENT_STAR_WEIGHT,
  minRound: EVENT_STAR_MIN_ROUND,
  modes: ["classic", "survival"],
  durationS: EVENT_STAR_DURATION_S,
  effect: {
    key: "hazard_rain",
    params: {
      intervalS: STAR_FALL_INTERVAL_S,
      placeRadiusM: STAR_FALL_RADIUS_M,
      telegraphS: STAR_TELEGRAPH_S,
      impactRadiusM: STAR_IMPACT_RADIUS_M,
      impactDamage: STAR_IMPACT_DAMAGE,
      shardOrbCount: STAR_SHARD_ORB_COUNT,
      healGlobeChance: STAR_HEAL_GLOBE_CHANCE,
    },
  },
  presentation: { iconId: "icon_star", tint: "tint_event_star" },
};
