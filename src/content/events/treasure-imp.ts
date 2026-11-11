/**
 * `treasure_imp` — Gilded Imp (`01` R-19.7). One fleeing treasure imp that pays
 * Essence if it dies before the event ends, through `spawn_fleeing_enemy`.
 */

import { TREASURE_IMP_ESSENCE } from "@/content/balance";
import type { RoundEventDef } from "@/content/keys";
import {
  EVENT_TREASURE_DURATION_S,
  EVENT_TREASURE_MIN_ROUND,
  EVENT_TREASURE_WEIGHT,
} from "./constants";

export const treasureImp: RoundEventDef = {
  id: "treasure_imp",
  displayName: "Gilded Imp",
  description: "A gilded imp bolts across the field: catch it for Essence and XP.",
  nameZhHant: "鎏金小鬼",
  descriptionZhHant: "一隻鎏金小鬼飛奔穿過場地：抓住它可獲得精華與經驗值。",
  weight: EVENT_TREASURE_WEIGHT,
  minRound: EVENT_TREASURE_MIN_ROUND,
  modes: ["classic", "survival"],
  durationS: EVENT_TREASURE_DURATION_S,
  effect: {
    key: "spawn_fleeing_enemy",
    params: { enemyDefId: "treasure_imp", essence: TREASURE_IMP_ESSENCE },
  },
  presentation: { iconId: "icon_imp", tint: "tint_event_imp" },
};
