/**
 * `sim/round/effects/scratch` — the buffers the effects reuse so the tick path
 * allocates nothing (`AGENTS.md` §4).
 *
 * Every field is overwritten before it is read within the step that uses it, so
 * sharing one scratch between two sims in a process cannot carry state from one to
 * the other. `roundScratchFor` builds one per sim
 * on its first tick and passes it down; there is no module-level instance.
 */

import { ARENA_CENTER_M, ARENA_EXTENT_MAIN_M } from "@/content/hazards";
import type { RoundEventDef } from "@/content/keys";
import type { Sim } from "../../bootstrap";
import { createCandidateBuffer, type CandidateBuffer } from "../../spatial";
import type { PlacementResult, PlacementSurface } from "../../spawn";

/** Reusable buffers for the effects. */
export interface RoundScratch {
  /** The ring-placement result the treasure imp's spawn fills (R-11.15). */
  readonly placement: PlacementResult;
  /** The arena the imp and the stars are placed in (R-2.3). */
  readonly surface: PlacementSurface;
  /** The spatial query buffer a star impact fills. */
  readonly candidates: CandidateBuffer;
  /** The point a star is being placed at, written by each attempt. */
  readonly star: { x: number; z: number };
  /**
   * The context an effect step receives. `sim` and `def` are set before every call, so
   * the tick path builds no object; `scratch` points back at this record.
   */
  readonly context: { sim: Sim; def: RoundEventDef; scratch: RoundScratch };
}

/** Build a fresh scratch. */
export function createRoundScratch(): RoundScratch {
  const half = ARENA_EXTENT_MAIN_M / 2;
  const scratch: RoundScratch = {
    placement: { pos: { x: 0, y: 0, z: 0 }, ok: false, tries: 0, usedAnchor: false },
    surface: {
      bounds: {
        minX: ARENA_CENTER_M - half,
        maxX: ARENA_CENTER_M + half,
        minZ: ARENA_CENTER_M - half,
        maxZ: ARENA_CENTER_M + half,
      },
      obstacles: [],
      anchors: [],
    },
    candidates: createCandidateBuffer(),
    star: { x: 0, z: 0 },
    // `sim` and `def` are placeholders until the first call fills them.
    context: {
      sim: null as unknown as Sim,
      def: null as unknown as RoundEventDef,
      scratch: null as unknown as RoundScratch,
    },
  };
  scratch.context.scratch = scratch;
  return scratch;
}
