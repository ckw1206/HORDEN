/**
 * `sim/round/effects/registry` — the round-event effect registry (`01` R-19.8, `10`
 * §8 R18).
 *
 * A record keyed by {@link RoundEventEffectKey}: exhaustive over the union at compile
 * time, so a new effect key is a type error here until its effect is registered, and
 * `RoundSystem` dispatches by lookup, never by a `switch` on a key or an event id.
 * Adding an effect is one factory file plus one line below.
 */

import type { RoundEventEffectKey } from "@/content/keys";
import { directorModifierEffect } from "./director-modifier";
import type { RoundEventEffect } from "./effect";
import { hazardRainEffect } from "./hazard-rain";
import { playerBuffEffect } from "./player-buff";
import { spawnFleeingEnemyEffect } from "./spawn-fleeing-enemy";

export const ROUND_EVENT_EFFECTS: Readonly<Record<RoundEventEffectKey, RoundEventEffect>> = {
  player_buff: playerBuffEffect,
  spawn_fleeing_enemy: spawnFleeingEnemyEffect,
  director_modifier: directorModifierEffect,
  hazard_rain: hazardRainEffect,
};
