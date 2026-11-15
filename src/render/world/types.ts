/**
 * `render/world/types` — what the world reads from a `RenderSnapshot`. L4, types only.
 *
 * The publisher carries every world field on every frame (`02` §9.1), so a `RenderSnapshot`
 * is a `WorldFrame` with no cast. The names below alias the contract's own blocks; the
 * contract (`core/contracts`) owns their shape.
 */

import type { RenderSnapshot } from "@/core/contracts";

/** The portal: its position and its charge (`R-1.9`, `R-13.4`). */
export type WorldPortal = RenderSnapshot["portal"];

/** The boss intro's clock (`R-12.9`), in ticks; the intro runs while `ticksLeft` is above zero. */
export type WorldBossIntro = RenderSnapshot["bossIntro"];

/** A snapshot as the world reads it. */
export type WorldFrame = Readonly<RenderSnapshot>;
