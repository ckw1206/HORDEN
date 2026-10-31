/**
 * `render/harness/lab-frame` — the pure frame builder for the §11.3 feel-check
 * harness (`15` §11.3.1/§11.3.2, `09` §7.2/§7.3). L4, headless: it maps a
 * `02` §9.1 `RenderSnapshot` plus the tick's `DamageDealt` events into plain draw
 * rows, with **no DOM and no WebGL**, so the harness's mapping is unit-testable
 * (`AGENTS.md` §4). The WebGL2 uploader consumes these rows; this module never
 * touches a canvas.
 *
 * **It is not a second renderer (`15` §11.3.2 point 1).** It produces geometry
 * rows and the two sanctioned feedback channels — damage numbers and hit flashes
 * (`09` §7.2/§7.3). It has no particles, post-processing, audio, shake or LOD.
 * **It is not a gameplay path (point 2).** It reads the snapshot the sim
 * published; it never mutates sim state and adds no rule. **It is not a place to
 * put a number (point 3).** Every value it draws — an entity's position, tint and
 * the damage magnitude — comes from the snapshot or the event payload; the only
 * value it owns is the render-side flash *duration*, which is `09` §7.3's
 * presentation tunable and is passed in, not declared here.
 */

import type { RenderSnapshot } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import { idx } from "@/core/ecs";

/**
 * Narrow an event to `DamageDealt` so its payload fields type-check. The check is
 * **structural**, not a comparison on `.kind`: `10-modules.md` §9's NS-1 forbids
 * branching on a discriminator outside the registry that owns it, and the
 * sanctioned way to obtain one specific event kind is the `EventSource`
 * subscription (`core/contracts`), which this lab's drained buffer stands in for.
 * `DamageDealt` carries `amount` and `wasCrit`, which no other event does
 * (`02` §8.2).
 */
export function isDamageDealt(event: GameEvent): event is GameEvent<"DamageDealt"> {
  return "wasCrit" in event && "amount" in event;
}

/** `09` §7.3: `PRES_HIT_FLASH_S = 0.08` s — the hit-flash decay window (new). */
export const HIT_FLASH_S = 0.08;

/** `09` §7.2: a damage number ages out on its own lifetime; the lab shows it for this long. */
export const DAMAGE_NUMBER_LIFETIME_S = 0.6;

/** One flat placeholder quad: a packed entity row to draw (`16` §5.3 point 5). */
export interface LabQuad {
  /** The entity slot index (the packed handle's low half). */
  readonly index: number;
  readonly x: number;
  readonly z: number;
  /** The placeholder tint lane from the snapshot (`RenderReference.tint`). */
  readonly tint: number;
  /** Hit-flash discharge in `[0, 1]`: `1` at the hit, decaying to `0` (`09` §7.3). */
  readonly flash: number;
}

/** One world-space damage number (`09` §7.2), anchored at its target's position. */
export interface LabDamageNumber {
  readonly x: number;
  readonly z: number;
  readonly amount: number;
  readonly crit: boolean;
}

/** The per-tick feedback state the harness keeps between frames. */
export interface LabFeedback {
  /**
   * Flash time remaining per **target slot index**, in seconds (`09` §7.3). Keyed
   * by slot index because at M2 the snapshot's packed entity lane carries the slot
   * index (no generation store exists yet); the driver keys it with `idx(handle)`.
   */
  readonly flashUntil: ReadonlyMap<number, number>;
}

/** The draw rows for one frame. */
export interface LabFrame {
  /** One quad per packed entity, ascending slot index (`R-2.11`). */
  readonly quads: readonly LabQuad[];
  /** One damage number per `DamageDealt` whose target is in this snapshot. */
  readonly numbers: readonly LabDamageNumber[];
}

/** The number of lanes in a packed `02` §9.1 entity row. */
const LANES = 7;

/**
 * Build one frame's draw rows from the snapshot and the tick's events. Pure: the
 * input snapshot and events are not mutated. Entity rows are read in the packed
 * ascending order `publishRenderSnapshot` wrote them (`R-2.11`), so a recycled
 * handle's row is never matched to another entity's number.
 */
export function buildDamageLabFrame(
  snapshot: Readonly<RenderSnapshot>,
  events: readonly GameEvent[],
  feedback: LabFeedback,
  flashWindowS: number,
): LabFrame {
  const rowCount = snapshot.entities.length / LANES;
  const positionByIndex = new Map<number, { x: number; z: number }>();
  const quads: LabQuad[] = new Array(rowCount);

  for (let i = 0; i < rowCount; i += 1) {
    const base = i * LANES;
    const index = snapshot.entities[base + 0]!;
    const x = snapshot.entities[base + 1]!;
    const z = snapshot.entities[base + 3]!;
    const tint = snapshot.entities[base + 6]!;
    positionByIndex.set(index, { x, z });
    const remaining = feedback.flashUntil.get(index) ?? 0;
    quads[i] = {
      index,
      x,
      z,
      tint,
      flash: flashWindowS <= 0 ? 0 : clamp01(remaining / flashWindowS),
    };
  }

  const numbers: LabDamageNumber[] = [];
  for (const event of events) {
    if (!isDamageDealt(event)) continue;
    const index = idx(event.targetHandle);
    const position = positionByIndex.get(index);
    // A target the snapshot does not carry has no known position; the lab drops
    // the number rather than inventing one (`AGENTS.md` §5).
    if (position === undefined) continue;
    numbers.push({
      x: position.x,
      z: position.z,
      amount: event.amount,
      crit: event.wasCrit,
    });
  }

  return { quads, numbers };
}

/** Clamp to `[0, 1]` without a transcendental (`AGENTS.md` §4). */
function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}
