/**
 * `sim/systems/round-system` — the registered `RoundSystem` (`02` §5.3, `01` R-19.2,
 * `07` §8.4).
 *
 * Order 1375: `ORDER_GAP / 4` above `StageSystem` (1350) and below `RewardSystem`
 * (1400), so it reads the wave the stage machine entered or completed on this tick.
 * It runs in `RUN_ACTIVE` only (R-14.3), which is what pauses an event's ticks across
 * a pause or an open choice (R-19.6).
 *
 * The body is `sim/round`'s `stepRound`; this file builds the descriptor over an event
 * registry and checks that registry at construction (`AGENTS.md` §4: validate at load,
 * then trust): every effect key resolves in the effect registry (R-19.8) and the
 * definitions are in ascending event id, the order the R-19.5 draw walks them.
 * `createRoundSystem` takes the registry so a test can run the loop with a different
 * one; `RoundSystem` is the production descriptor over `ROUND_EVENT_DEFS`.
 */

import { ROUND_EVENT_DEFS } from "@/content/events";
import type { RoundEventDef } from "@/content/keys";
import { ROUND_EVENT_EFFECTS, createRoundScratch, stepRound, type RoundScratch } from "../round";
import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef } from "./system-def";

/** Build a `RoundSystem` descriptor over `defs`. Throws when `defs` is malformed. */
export function createRoundSystem(defs: readonly RoundEventDef[]): SystemDef {
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i] as RoundEventDef;
    if (ROUND_EVENT_EFFECTS[def.effect.key] === undefined) {
      throw new Error(
        `RoundSystem: event "${def.id}" names effect key "${def.effect.key}", which is not registered (R-19.8).`,
      );
    }
    if (i > 0 && (defs[i - 1] as RoundEventDef).id >= def.id) {
      throw new Error(
        `RoundSystem: events must be listed in ascending id; "${def.id}" follows "${(defs[i - 1] as RoundEventDef).id}" (R-19.5).`,
      );
    }
  }
  return {
    id: "RoundSystem",
    order: 1375,
    phaseMask: phaseMask("RUN_ACTIVE"),
    needsRender: false,
    run(sim: Sim): void {
      // D-682: Vigil of Solenne runs its own rounds; the timed round events stay off.
      if (sim.defense !== undefined) return;
      stepRound(sim, defs, roundScratchFor(sim));
    },
  };
}

/**
 * The round effects' scratch, one per sim. A descriptor is a module-level value
 * shared by every sim in the process, so a scratch built with the descriptor
 * would be shared too, and its `context.sim` would keep the last sim stepped
 * reachable from the descriptor (`02` §2.3: two sims share nothing). Keyed weakly
 * by the sim, so a finished run's scratch goes with it. Built on first use, then
 * reused every tick (`AGENTS.md` §4).
 */
const scratchBySim = new WeakMap<Sim, RoundScratch>();

/** The round scratch of `sim`, built on its first tick. */
export function roundScratchFor(sim: Sim): RoundScratch {
  let scratch = scratchBySim.get(sim);
  if (scratch === undefined) {
    scratch = createRoundScratch();
    scratchBySim.set(sim, scratch);
  }
  return scratch;
}

/** The production `RoundSystem`, over the content registry. */
export const RoundSystem: SystemDef = createRoundSystem(ROUND_EVENT_DEFS);
