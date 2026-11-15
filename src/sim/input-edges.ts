/**
 * `sim/input-edges` — the scratch companion that consumes an `InputFrame`'s
 * rising edges exactly once (`01` R-18.2, R-14.6, `08` §10.6).
 *
 * The input service latches one frame per rendered frame and the fixed-timestep
 * loop reads it on every tick of that frame, so a raw `pressed` bit would be
 * consumed by each of them. A system that reads `input.pressed` either goes
 * through {@link takeEdgesForTick} with a scratch record of its own, or owns a
 * dedupe pinned by a hashed field — the kinematics controller does, whose
 * last-read `seq` is packed into `controllerState`, the state the `02` §4.4
 * store table keeps in the Player row and `R-16.5` hashes. There is no third
 * mechanism.
 */

import type { InputFrame } from "@/core/input";

/** Scratch companion of {@link takeEdgesForTick} (`SystemScratch.inputEdges`). */
export interface InputEdgeScratch {
  lastSeqKey: number;
}

/**
 * The edges of `input` this scratch has not taken yet: the frame's `pressed`
 * bits are returned to the first tick that reads them and are `0` for every
 * later tick reading the same frame ("A `pressed` bit is consumed by exactly
 * one tick", `01` R-18.2). The key is `seq + 1` so the first real frame
 * (`seq` 0) is distinct from the `0` sentinel of a scratch that has read
 * nothing; inside the u32 `seq` range (R-14.6) the key never repeats.
 */
export function takeEdgesForTick(scratch: InputEdgeScratch, input: InputFrame): number {
  const seqKey = input.seq + 1;
  const edges = scratch.lastSeqKey === seqKey ? 0 : input.pressed;
  scratch.lastSeqKey = seqKey;
  return edges;
}
