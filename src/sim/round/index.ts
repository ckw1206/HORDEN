/**
 * `sim/round` — the round loop module barrel (`10` §4.1). Re-exports by name only.
 *
 * `RoundSystem` itself lives in `sim/systems/round-system` (the scheduler's file);
 * this module owns the round state, the index, the draw, the lifecycle step and the
 * effect registry it calls.
 */

export { createRoundState } from "./types";
export type { RoundState } from "./types";
export { classicRoundIndex, survivalRoundIndex } from "./round-index";
export { drawRoundEvent } from "./event-draw";
export { roundChoiceDue, stepRound } from "./round-loop";
export { ROUND_EVENT_EFFECTS } from "./effects/registry";
export { createRoundScratch } from "./effects/scratch";
export type { RoundScratch } from "./effects/scratch";
export type { RoundEffectContext, RoundEventEffect } from "./effects/effect";
