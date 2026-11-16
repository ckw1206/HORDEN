/**
 * `render/scene/loot-actors` — the render-only motion and light of the loot pickups
 * (`09` §15.3, `R-24.7`, `R-24.9`). L4, headless: it reads the bridge's instance pools and
 * writes only its own pools and those pools' matrices, never sim state.
 *
 * After the bridge fills the loot lanes' pools, {@link LootActors.update} rewrites each live
 * instance with its spin, bob, tier scale and pulse, and fills three pooled sets:
 *
 * - `beams` — the rarity's additive light beam (`R-24.7`; none for Common, materials, gold);
 * - `rings` — the Ultimate's ground ring;
 * - `sparkles` — the gold heap's sparkle (`R-24.9`).
 *
 * Motion runs off a cosmetic clock summed from the frame times; under reduced motion a
 * pickup sits still and the pulse and sparkle blink are off, while the beam, ring and tier
 * shapes stay, so the tier never depends on motion.
 */

import { MESH_KIND } from "@/core/contracts";
import {
  DROP_BEAM_EPIC_M,
  DROP_BEAM_RARE_M,
  DROP_BEAM_ULTIMATE_M,
  GOLD_PICKUP_SCALE,
} from "@/content/balance";
import { GOLD_PICKUP_LIVE_MAX, LOOT_PICKUP_LIVE_MAX } from "@/content/gear";
import { PALETTE_LINEAR, hash01, type PaletteToken } from "@/render/models";
import {
  COLOR_FLOATS,
  MATRIX_FLOATS,
  createInstancePool,
  type InstancePool,
} from "./instance-pool";
import { TWO_PI } from "./scene-config";
import { composeInstanceMatrix } from "./snapshot-bridge";
import { VISUALS } from "./visuals";

/** Presentation choice (no rule ID): the pickups' spin, radians per second ("slow spin", `09` §15.3). */
export const LOOT_SPIN_RAD_S = 1.2;
/** Presentation choice (no rule ID): the bob's height either side of rest, metres. */
export const LOOT_BOB_AMP_M = 0.08;
/** Presentation choice (no rule ID): the bob rate, hertz. */
export const LOOT_BOB_HZ = 0.6;
/** Presentation choice (no rule ID): Epic's slow pulse, hertz. */
export const LOOT_PULSE_SLOW_HZ = 0.8;
/** Presentation choice (no rule ID): Ultimate's fast pulse, hertz. */
export const LOOT_PULSE_FAST_HZ = 3.0;
/** Presentation choice (no rule ID): the pulse's size swing either side of 1, a fraction. */
export const LOOT_PULSE_AMP = 0.15;
/** Presentation choice (no rule ID): the beam's radius, metres. */
export const LOOT_BEAM_RADIUS_M = 0.12;
/** Presentation choice (no rule ID): the Ultimate ground ring's outer radius, metres. */
export const LOOT_RING_RADIUS_M = 0.9;
/** Presentation choice (no rule ID): the ring's height above the ground, against z-fighting, metres. */
export const LOOT_RING_LIFT_M = 0.03;
/** Presentation choice (no rule ID): the heap sparkle's rate, hertz. */
export const LOOT_SPARKLE_HZ = 2.0;
/** Presentation choice (no rule ID): the heap sparkle's height above the pickup's centre, metres. */
export const LOOT_SPARKLE_LIFT_M = 0.45;

/** How one loot lane moves and lights. */
export interface LootLaneSpec {
  readonly lane: number;
  /** The drawn size against the recipe's: `R-24.9`'s scale for gold, 1 otherwise. */
  readonly scale: number;
  /** The beam's height in metres; `0` for no beam (`R-24.7`). */
  readonly beamM: number;
  readonly beamToken: PaletteToken | null;
  /** The pulse's rate in hertz; `0` for no pulse (`R-24.7`: Epic slow, Ultimate fast). */
  readonly pulseHz: number;
  readonly ring: boolean;
  readonly sparkle: boolean;
}

function spec(
  lane: number,
  scale: number,
  beamM: number,
  beamToken: PaletteToken | null,
  pulseHz: number,
  ring = false,
  sparkle = false,
): LootLaneSpec {
  return { lane, scale, beamM, beamToken, pulseHz, ring, sparkle };
}

/** Every loot lane's behaviour (`R-24.7`, `R-24.9`), in lane order. */
export const LOOT_LANES: readonly LootLaneSpec[] = [
  spec(MESH_KIND.LOOT_GEAR_COMMON, 1, 0, null, 0),
  spec(MESH_KIND.LOOT_GEAR_RARE, 1, DROP_BEAM_RARE_M, "drop.rare", 0),
  spec(MESH_KIND.LOOT_GEAR_EPIC, 1, DROP_BEAM_EPIC_M, "drop.epic", LOOT_PULSE_SLOW_HZ),
  spec(
    MESH_KIND.LOOT_GEAR_ULTIMATE,
    1,
    DROP_BEAM_ULTIMATE_M,
    "drop.ultimate",
    LOOT_PULSE_FAST_HZ,
    true,
  ),
  spec(MESH_KIND.LOOT_EMBER_SHARD, 1, 0, null, 0),
  spec(MESH_KIND.LOOT_AETHER_CORE, 1, 0, null, 0),
  spec(MESH_KIND.GOLD_COIN, GOLD_PICKUP_SCALE[0]!, 0, null, 0),
  spec(MESH_KIND.GOLD_POUCH, GOLD_PICKUP_SCALE[1]!, 0, null, 0),
  spec(MESH_KIND.GOLD_HEAP, GOLD_PICKUP_SCALE[2]!, 0, null, 0, false, true),
];

/** The pooled effect sets and the per-frame pass over the loot lanes. */
export interface LootActors {
  readonly beams: InstancePool;
  readonly rings: InstancePool;
  readonly sparkles: InstancePool;
  /**
   * Advance the cosmetic clock by `dtSeconds`, then move and light every live instance of the
   * loot lanes in `pools` (the bridge's pools, indexed by lane). Allocates nothing.
   */
  update(pools: readonly InstancePool[], dtSeconds: number, reducedMotion: boolean): void;
}

function writeToken(out: Float32Array, offset: number, token: PaletteToken): void {
  const rgb = PALETTE_LINEAR[token];
  out[offset] = rgb[0];
  out[offset + 1] = rgb[1];
  out[offset + 2] = rgb[2];
}

/** Build the effect pools, sized from `R-23.12` and `R-23.19`'s live caps. */
export function createLootActors(): LootActors {
  const beams = createInstancePool(LOOT_PICKUP_LIVE_MAX);
  const rings = createInstancePool(LOOT_PICKUP_LIVE_MAX);
  const sparkles = createInstancePool(GOLD_PICKUP_LIVE_MAX);
  // A double held in a closure is boxed again on every write; a typed array is not.
  const clock = new Float64Array(1);

  return {
    beams,
    rings,
    sparkles,

    update(pools, dtSeconds, reducedMotion): void {
      if (dtSeconds > 0 && Number.isFinite(dtSeconds)) clock[0] = clock[0]! + dtSeconds;
      const t = clock[0]!;
      beams.releaseAll();
      rings.releaseAll();
      sparkles.releaseAll();

      for (let k = 0; k < LOOT_LANES.length; k += 1) {
        const s = LOOT_LANES[k]!;
        const pool = pools[s.lane]!;
        const lift = VISUALS[s.lane]!.liftM;
        const m = pool.matrices;
        for (let slot = 0; slot < pool.live; slot += 1) {
          const o = slot * MATRIX_FLOATS;
          const x = m[o + 12]!;
          const y = m[o + 13]!;
          const z = m[o + 14]!;
          // The spawn pop and any lane scale already sit in the matrix's column lengths.
          const sx = Math.sqrt(m[o]! * m[o]! + m[o + 1]! * m[o + 1]! + m[o + 2]! * m[o + 2]!);
          const sy = Math.sqrt(
            m[o + 4]! * m[o + 4]! + m[o + 5]! * m[o + 5]! + m[o + 6]! * m[o + 6]!,
          );
          const sz = Math.sqrt(
            m[o + 8]! * m[o + 8]! + m[o + 9]! * m[o + 9]! + m[o + 10]! * m[o + 10]!,
          );
          const phase = hash01(s.lane * 128 + slot) * TWO_PI;
          const moving = !reducedMotion;
          const spin = moving ? t * LOOT_SPIN_RAD_S + phase : 0;
          const bob = moving ? LOOT_BOB_AMP_M * Math.sin(TWO_PI * LOOT_BOB_HZ * t + phase) : 0;
          const pulse =
            moving && s.pulseHz > 0 ? 1 + LOOT_PULSE_AMP * Math.sin(TWO_PI * s.pulseHz * t) : 1;
          const size = s.scale * pulse;
          composeInstanceMatrix(m, o, x, y + bob, z, spin, sx * size, sy * size, sz * size);

          const groundY = y - lift;
          if (s.beamM > 0 && s.beamToken !== null) {
            const b = beams.acquire();
            if (b >= 0) {
              composeInstanceMatrix(
                beams.matrices,
                b * MATRIX_FLOATS,
                x,
                groundY + s.beamM / 2,
                z,
                0,
                pulse,
                s.beamM,
                pulse,
              );
              writeToken(beams.colors, b * COLOR_FLOATS, s.beamToken);
            }
          }
          if (s.ring && s.beamToken !== null) {
            const r = rings.acquire();
            if (r >= 0) {
              composeInstanceMatrix(
                rings.matrices,
                r * MATRIX_FLOATS,
                x,
                groundY + LOOT_RING_LIFT_M,
                z,
                0,
                pulse,
                1,
                pulse,
              );
              writeToken(rings.colors, r * COLOR_FLOATS, s.beamToken);
            }
          }
          if (s.sparkle) {
            const p = sparkles.acquire();
            if (p >= 0) {
              const blink = moving ? 0.5 + 0.5 * Math.sin(TWO_PI * LOOT_SPARKLE_HZ * t + phase) : 1;
              composeInstanceMatrix(
                sparkles.matrices,
                p * MATRIX_FLOATS,
                x,
                y + LOOT_SPARKLE_LIFT_M * s.scale,
                z,
                spin,
                blink,
                blink,
                blink,
              );
              writeToken(sparkles.colors, p * COLOR_FLOATS, "gold.large");
            }
          }
        }
      }
    },
  };
}
