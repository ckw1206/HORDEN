/**
 * `treasure_imp` — Gilded Imp (`01` R-19.7). One fleeing treasure imp that pays
 * Essence and one boon (R-19.14) if it dies before the event ends, through `spawn_fleeing_enemy`.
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
  description:
    "A gilded imp bolts across the field: catch it for Essence, XP and a boon: more damage, more speed or a Lodestone.",
  nameZhHant: "鎏金小鬼",
  descriptionZhHant:
    "一隻鎏金小鬼飛奔穿過場地：抓住它可獲得精華、經驗值與一項加持：增傷、加速或磁石。",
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
