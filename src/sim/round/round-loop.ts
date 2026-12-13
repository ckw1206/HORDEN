/**
 * `sim/round/round-loop` — one tick of the round lifecycle (`01` R-19.2, `07` §8.4).
 *
 * `RoundSystem` observes the stage machine (Classic) or the run clock (Survival) and
 * acts on two edges:
 *
 * - **Round clear.** Classic: the stage machine entered `WAVE_COMPLETE` this tick (its
 *   inter-wave pause is still whole). Survival: the next multiple of `WAVE_DURATION_S`
 *   was crossed. The active event ends, `RoundCleared` is emitted and
 *   `pendingRoundChoice` is set (R-19.2 step 2, R-19.10).
 * - **Round start.** Classic: the stage machine is in `WAVE_ACTIVE` for a round index
 *   not yet started. Survival: the same boundary as the clear, the clear first
 *   (R-19.2 step 3). `RoundStarted` is emitted, the R-11.24 burst is applied, then the event is drawn and started.
 *
 * Otherwise an active event ticks, and ends when its ticks run out (R-19.6). The event
 * counts down only on ticks this system runs, which is `RUN_ACTIVE` only (R-14.3).
 *
 * Every field it writes is in `world.round`; the only stream it draws is
 * `STREAM_EVENT` (R-19.4).
 */

import { ROUND_CHOICE_EVERY_N_ROUNDS } from "@/content/balance";
import type { RoundEventDef } from "@/content/keys";
import { applyRoundBurst } from "../spawn";
import { LIVE_TUNING } from "@/content/tuning";
import type { Sim } from "../bootstrap";
import { collectAllLoot, dropRoundClearLoot } from "../loot";
import { drawRoundEvent } from "./event-draw";
import { ROUND_EVENT_EFFECTS } from "./effects/registry";
import type { RoundScratch } from "./effects/scratch";
import { eventDurationTicks, type RoundEffectContext } from "./effects/effect";
import { classicRoundIndex, survivalRoundIndex } from "./round-index";

/** The record of the active event, or `undefined` when none is active. */
function activeDef(defs: readonly RoundEventDef[], id: string | null): RoundEventDef | undefined {
  if (id === null) return undefined;
  for (let i = 0; i < defs.length; i += 1) {
    if ((defs[i] as RoundEventDef).id === id) return defs[i];
  }
  return undefined;
}

/** The scratch's reusable context, filled for `def`: effect steps are called without allocating. */
function contextFor(sim: Sim, def: RoundEventDef, scratch: RoundScratch): RoundEffectContext {
  const context = scratch.context;
  context.sim = sim;
  context.def = def;
  return context;
}

/** End the active event, if any: run the effect's `end`, clear the slot, emit. */
function endEvent(sim: Sim, defs: readonly RoundEventDef[], scratch: RoundScratch): void {
  const { round } = sim.world;
  const def = activeDef(defs, round.eventId);
  if (def === undefined) return;
  ROUND_EVENT_EFFECTS[def.effect.key].end(contextFor(sim, def, scratch));
  round.eventId = null;
  round.eventTicksRemaining = 0;
  sim.events.emit({ kind: "RoundEventEnded", tick: sim.world.tick, eventId: def.id });
}

/**
 * R-19.9 — whether clearing round `roundIndex` offers a choice: `roundIndex` is a
 * multiple of `every` (`ROUND_CHOICE_EVERY_N_ROUNDS`).
 */
export function roundChoiceDue(
  roundIndex: number,
  every: number = ROUND_CHOICE_EVERY_N_ROUNDS,
): boolean {
  return roundIndex % every === 0;
}

/** Clear a round: end the event, emit `RoundCleared`, request the round-end choice when due. */
function clearRound(sim: Sim, defs: readonly RoundEventDef[], scratch: RoundScratch): void {
  const { world } = sim;
  endEvent(sim, defs, scratch);
  sim.events.emit({ kind: "RoundCleared", tick: world.tick, roundIndex: world.round.roundIndex });
  // R-23.12: every live pickup is collected first, then the clear's own loot spawns (R-23.9).
  // R-23.30: a Lodestone among them marks the orbs before the clear's own loot spawns.
  collectAllLoot(world.loot, world.progression.orbs, world.tick, sim.events);
  dropRoundClearLoot(world, sim.events);
  if (roundChoiceDue(world.round.roundIndex)) world.round.pendingRoundChoice = true;
}

/** Whether `def`'s effect can take effect now; an effect with no `canStart` always can. */
function eventCanStart(sim: Sim, def: RoundEventDef, scratch: RoundScratch): boolean {
  const effect = ROUND_EVENT_EFFECTS[def.effect.key];
  return effect.canStart === undefined || effect.canStart(contextFor(sim, def, scratch));
}

/** Start round `roundIndex`: emit `RoundStarted`, then draw and start its event. */
function startRound(
  sim: Sim,
  defs: readonly RoundEventDef[],
  scratch: RoundScratch,
  roundIndex: number,
): void {
  const { world } = sim;
  const { round } = world;
  round.roundIndex = roundIndex;
  sim.events.emit({ kind: "RoundStarted", tick: world.tick, roundIndex });
  // R-11.24 / R-19.2 step 1: the round's spawn burst lands right after `RoundStarted`.
  applyRoundBurst(world.budget, roundIndex);

  // R-19.5: exactly one draw. An event that cannot take effect (the imp at the
  // R-11.14 cap) is taken out of the draw set before it, so the draw never lands on it.
  const def = drawRoundEvent(
    defs,
    roundIndex,
    world.stage.mode === "defense" ? "survival" : world.stage.mode,
    round.previousEventId,
    world.rng.STREAM_EVENT,
    (candidate) => eventCanStart(sim, candidate, scratch),
  );
  round.previousEventId = def === null ? null : def.id;
  if (def === null) return;

  round.eventId = def.id;
  round.eventTicksRemaining = eventDurationTicks(def);
  ROUND_EVENT_EFFECTS[def.effect.key].start(contextFor(sim, def, scratch));
  sim.events.emit({
    kind: "RoundEventStarted",
    tick: world.tick,
    eventId: def.id,
    roundIndex,
    durationS: def.durationS,
  });
}

/** Tick the active event and end it when its ticks run out. */
function tickEvent(sim: Sim, defs: readonly RoundEventDef[], scratch: RoundScratch): void {
  const { round } = sim.world;
  const def = activeDef(defs, round.eventId);
  if (def === undefined) return;
  ROUND_EVENT_EFFECTS[def.effect.key].tick(contextFor(sim, def, scratch));
  round.eventTicksRemaining -= 1;
  if (round.eventTicksRemaining <= 0) endEvent(sim, defs, scratch);
}

/** Run one tick of the round loop. */
export function stepRound(sim: Sim, defs: readonly RoundEventDef[], scratch: RoundScratch): void {
  const { world } = sim;
  const { round, stage } = world;

  let cleared = false;
  let startIndex = 0;
  if (stage.mode === "survival") {
    const index = survivalRoundIndex(world.run.runTimeS);
    if (index > round.roundIndex) {
      cleared = round.roundIndex >= 1;
      startIndex = index;
    }
  } else {
    const index = classicRoundIndex(stage);
    cleared =
      stage.state === "WAVE_COMPLETE" &&
      stage.interWavePauseTicks === LIVE_TUNING.interWavePauseTicks &&
      round.roundIndex === index;
    if (stage.state === "WAVE_ACTIVE" && index !== round.roundIndex) startIndex = index;
  }

  if (cleared) clearRound(sim, defs, scratch);
  if (startIndex > 0) {
    startRound(sim, defs, scratch, startIndex);
  } else {
    tickEvent(sim, defs, scratch);
  }
}
