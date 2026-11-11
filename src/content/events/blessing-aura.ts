/**
 * `blessing_aura` — Dawn Blessing (`01` R-19.7). A damage and regeneration buff for
 * the event's duration, through the `player_buff` effect.
 */

import type { RoundEventDef } from "@/content/keys";
import {
  BLESSING_DAMAGE_PCT,
  BLESSING_REGEN_PER_S,
  EVENT_BLESSING_DURATION_S,
  EVENT_BLESSING_MIN_ROUND,
  EVENT_BLESSING_WEIGHT,
} from "./constants";

export const blessingAura: RoundEventDef = {
  id: "blessing_aura",
  displayName: "Dawn Blessing",
  description: "A warm light: more damage and steady healing.",
  nameZhHant: "黎明祝福",
  descriptionZhHant: "一道溫暖的光：傷害提升，並持續恢復生命。",
  weight: EVENT_BLESSING_WEIGHT,
  minRound: EVENT_BLESSING_MIN_ROUND,
  modes: ["classic", "survival"],
  durationS: EVENT_BLESSING_DURATION_S,
  effect: {
    key: "player_buff",
    params: { damagePct: BLESSING_DAMAGE_PCT, regenPerS: BLESSING_REGEN_PER_S },
  },
  presentation: { iconId: "icon_blessing", tint: "tint_event_blessing" },
};
