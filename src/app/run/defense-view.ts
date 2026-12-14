/**
 * `app/run/defense-view` — builds the goddess defense view the HUD and altar read (D-682) from
 * `Sim.defense`, and tells the driver when it changed. Pure reads; nothing is written to the sim.
 */

import { BRANCHES, DEFENSE, TIER_COSTS } from "@/content/defense";
import { roundPlan } from "@/content/defense";
import type { DefenseUiView } from "@/core/contracts";
import type { Sim } from "@/sim";
import {
  buyRefusal,
  kindlingCost,
  kindlingRefusal,
  prepSecondsLeft,
  brazierLit,
  reviveCost,
  reviveRefusal,
} from "@/sim/defense";
import { isPlayerDown } from "@/sim/player";
import { enemiesAlive } from "@/sim/spawn";

export function buildDefenseView(sim: Sim): DefenseUiView | null {
  const s = sim.defense;
  if (s === undefined) return null;
  const plan = roundPlan(s.round, s.players);
  const tick = sim.world.tick;
  let lanes = 0;
  for (const l of plan.lanes) lanes |= 1 << l;
  // A batch the round loop releases is written as spawn requests at the end of a tick and becomes
  // enemies at the start of the next, so between ticks it is in neither `planned - released` nor
  // `enemiesAlive`. Counting the queued requests keeps the number from dipping and coming back on
  // every batch: it starts at the round's total and falls only as monsters die.
  const queued = sim.spawnScratch.requests.count;
  const remaining =
    s.phase === "ASSAULT"
      ? Math.max(0, s.planned - s.released) + queued + enemiesAlive(sim.world)
      : 0;
  return {
    phase: s.phase,
    round: s.round,
    rounds: DEFENSE.rounds,
    prepSeconds: prepSecondsLeft(s),
    remaining,
    hp: s.goddessHp,
    hpMax: s.goddessMaxHp,
    ward: s.ward,
    devotion: Math.floor(s.devotion),
    tiers: s.tiers.slice(),
    costs: BRANCHES.map((_, i) => TIER_COSTS[s.tiers[i] ?? 0] ?? -1),
    canBuy: BRANCHES.map((b) => buyRefusal(s, b) === null),
    kindlingCost: kindlingCost(s),
    canKindle: kindlingRefusal(s) === null,
    vowOffer: s.vowOffer.slice(),
    vow: s.vowActive,
    omen: s.omen,
    elite: plan.elite,
    boss: plan.boss,
    watching: watchedPlayer(sim),
    fallen: s.down - s.revivePending,
    reviveCost: reviveCost(s),
    canRevive: reviveRefusal(s) === null,
    lanesMask: lanes,
    kindle: s.phase === "KINDLE",
    roundsCleared: s.roundsCleared,
    devotionEarned: Math.floor(s.devotionEarned),
    carried: Math.floor(s.carried),
    anchorsLeft: s.anchorsLeft,
    braziersLit: [0, 1, 2, 3].filter((lane) => brazierLit(s, lane, tick)).length,
    live: sim.world.run.phase === "RUN_ACTIVE",
  };
}

/** The player number (from 1) a fallen local hero watches: the first teammate up; 0 when up. */
function watchedPlayer(sim: Sim): number {
  const run = sim.world.progression;
  if (!isPlayerDown(run, 0)) return 0;
  for (let k = 1; k < run.coDown.length; k += 1) if (!isPlayerDown(run, k)) return k + 1;
  return 0;
}

/** A string that changes exactly when something the view shows does; cheap to compare per frame. */
export function defenseViewKey(v: DefenseUiView | null): string {
  if (v === null) return "";
  return [
    v.phase,
    v.round,
    v.prepSeconds,
    v.remaining,
    Math.ceil(v.hp),
    v.hpMax,
    Math.ceil(v.ward),
    v.devotion,
    v.tiers.join(""),
    v.canBuy.map((b) => (b ? 1 : 0)).join(""),
    v.canKindle ? 1 : 0,
    v.kindlingCost,
    v.vowOffer.join(","),
    v.vow,
    v.omen,
    v.watching,
    v.fallen,
    v.reviveCost,
    v.canRevive ? 1 : 0,
    v.carried,
    v.anchorsLeft,
    v.braziersLit,
    v.live ? 1 : 0,
  ].join("|");
}
