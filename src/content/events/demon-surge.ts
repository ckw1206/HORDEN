/**
 * `demon_surge` — Demon Surge (`01` R-19.7). A spawn-rate and XP-orb multiplier for
 * the event's duration, through `director_modifier`.
 */

import type { RoundEventDef } from "@/content/keys";
import {
  EVENT_SURGE_DURATION_S,
  EVENT_SURGE_MIN_ROUND,
  EVENT_SURGE_WEIGHT,
  SURGE_SPAWN_MULT,
  SURGE_XP_MULT,
} from "./constants";

export const demonSurge: RoundEventDef = {
  id: "demon_surge",
  displayName: "Demon Surge",
  description: "More demons, double XP.",
  nameZhHant: "惡魔浪潮",
  descriptionZhHant: "更多惡魔，經驗值雙倍。",
  weight: EVENT_SURGE_WEIGHT,
  minRound: EVENT_SURGE_MIN_ROUND,
  modes: ["classic", "survival"],
  durationS: EVENT_SURGE_DURATION_S,
  effect: {
    key: "director_modifier",
    params: { spawnMult: SURGE_SPAWN_MULT, xpMult: SURGE_XP_MULT },
  },
  presentation: { iconId: "icon_surge", tint: "tint_event_surge" },
};
