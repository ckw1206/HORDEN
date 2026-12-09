/**
 * `render/effects/status-layers` — the looping layers a status draws over its body tint and sprite
 * (`R-30.10`, `09` §6): Burn's rising embers and ground glow, Poison's bubbles and drip, the ice
 * crystals around a frozen body, and short arcs between shocked bodies. L4, headless: it appends
 * parts to the skill effects' instance buffers, so it adds no mesh and no texture (`R-25.9`).
 *
 * The parts share `STATUS_FX_LIVE_MAX` with the status sprites: the sprites are laid first and the
 * layers fill what is left, a status's parts all or none. Only entities within `STATUS_FX_RANGE_M`
 * of the player are drawn, the player first. Under reduced motion (`R-25.6`) nothing moves or
 * flickers. Presentation only; nothing here allocates after construction.
 */

import { SHOCK_ARC_RANGE_M } from "@/sim";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import type { StatusKind } from "@/core/content-enums";
import { RING_INNER, VFX_COLOURS, type VfxColourToken } from "./constants";
import type { StatusFrame } from "./status-fx";
import {
  STATUS_FX_LIVE_MAX,
  STATUS_FX_PER_ENTITY_MAX,
  STATUS_FX_RANGE_M,
  STATUS_KINDS,
  STATUS_LOOKS,
} from "./status-looks";
import { putPart } from "./layout";
import { VFX_PRIMS, VFX_SPRITES } from "./shapes";

const ENTITY_LANES = 7;
/** Presentation choice: a body shrunk below this share of whole (`R-28.14`) draws no layer. */
const MIN_SCALE = 0.02;
const TWO_PI = Math.PI * 2;

const GLOW = VFX_PRIMS.indexOf("glow");
const RING = VFX_PRIMS.indexOf("ring");
const ORB = VFX_PRIMS.indexOf("orb");
const BOLT = VFX_PRIMS.indexOf("bolt");
const CRYSTAL = VFX_PRIMS.indexOf("crystal");
const SPRITE = VFX_PRIMS.indexOf("sprite");
const BUBBLE_CELL = VFX_SPRITES.indexOf("ring");

const rgbOf = (token: VfxColourToken, part: "primary" | "accent"): readonly number[] => {
  const hex = VFX_COLOURS[token][part];
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
};
const FIRE = rgbOf("fire", "primary");
const FIRE_ACCENT = rgbOf("fire", "accent");
const ICE = rgbOf("water", "primary");
const ICE_ACCENT = rgbOf("water", "accent");
const POISON = rgbOf("poison", "primary");
const POISON_DEEP = rgbOf("poison", "accent");
const ARC = rgbOf("lightning", "primary");
const ARC_ACCENT = rgbOf("lightning", "accent");

/** `R-30.10`: the parts one body draws for each status with a looping layer. */
export const STATUS_LAYER_PARTS: Readonly<Partial<Record<StatusKind, number>>> = {
  Burn: 4,
  Poison: 3,
  Freeze: 4,
  Shock: 1,
};

/** Where the parts go: the skill effects' per-primitive buffers. */
export interface StatusLayerBuffers {
  readonly mats: readonly Float32Array[];
  readonly cols: readonly Float32Array[];
  readonly fxs: readonly Float32Array[];
  readonly counts: Int32Array;
}

/** What the layers read of the status tracker. */
export interface StatusLayerSource {
  maskOf(handle: number): number;
  /** Status sprites drawn this frame; they take their share of `STATUS_FX_LIVE_MAX` first. */
  readonly live: number;
}

export interface StatusLayers {
  /** Append the frame's parts; returns how many it drew. */
  layout(
    frame: Readonly<StatusFrame>,
    clockS: number,
    out: StatusLayerBuffers,
    reducedMotion: boolean,
    scaleOf?: ((handle: number) => number) | null,
  ): number;
}

export function createStatusLayers(
  source: StatusLayerSource,
  heightOf: (meshKind: number) => number,
): StatusLayers {
  const bits = STATUS_KINDS.map((_, k) => 1 << k);
  /** Kind indices by descending priority, as the sprites choose them (`R-30.7`). */
  const byPriority = STATUS_KINDS.map((_, k) => k).sort(
    (a, b) => STATUS_LOOKS[STATUS_KINDS[b]!].priority - STATUS_LOOKS[STATUS_KINDS[a]!].priority,
  );
  // The shocked bodies of the frame, for the arcs.
  const shockX = new Float32Array(STATUS_FX_LIVE_MAX);
  const shockY = new Float32Array(STATUS_FX_LIVE_MAX);
  const shockZ = new Float32Array(STATUS_FX_LIVE_MAX);
  let shocked = 0;
  let drawn = 0;
  let budget = 0;
  let out: StatusLayerBuffers;
  let clock = 0;
  let still = false;

  /** The life fraction of part `k` of `n` on a loop of `periodS`; fixed under reduced motion. */
  const phaseOf = (k: number, n: number, periodS: number, seed: number): number => {
    if (still) return (k + 0.5) / n;
    const x = clock / periodS + k / n + seed * 0.37;
    return x - Math.floor(x);
  };

  const put = (
    prim: number,
    x: number,
    y: number,
    z: number,
    ang: number,
    pitch: number,
    sx: number,
    sy: number,
    sw: number,
    rgb: readonly number[],
    alpha: number,
    seed: number,
    w: number,
  ): void => {
    const age = still ? 0 : clock;
    putPart(
      out.mats,
      out.cols,
      out.fxs,
      out.counts,
      prim,
      x,
      y,
      z,
      ang,
      pitch,
      sx,
      sy,
      sw,
      rgb,
      alpha,
      age,
      seed,
      w,
    );
    drawn += 1;
  };

  function burn(x: number, y: number, z: number, h: number, f: number, seed: number): void {
    const r = 0.75 * f;
    const pulse = still ? 1 : 1 + 0.08 * Math.sin(clock * 9 + seed);
    put(RING, x, y + 0.05, z, 0, 0, r * pulse, 1, r * pulse, FIRE, 0.32, seed, RING_INNER);
    for (let k = 0; k < 3; k += 1) {
      const t = phaseOf(k, 3, 0.9, seed);
      const a = seed * 2.4 + k * 2.1 + t * 1.4;
      const size = 0.26 * (1 - 0.6 * t) * f;
      put(
        GLOW,
        x + Math.sin(a) * 0.35 * f,
        y + (0.25 + 1.1 * t) * h * f,
        z + Math.cos(a) * 0.35 * f,
        0,
        0,
        size,
        size,
        size,
        k === 1 ? FIRE : FIRE_ACCENT,
        0.95 * (1 - t * t),
        k,
        0,
      );
    }
  }

  function poison(x: number, y: number, z: number, h: number, f: number, seed: number): void {
    for (let k = 0; k < 2; k += 1) {
      const t = phaseOf(k, 2, 1.1, seed);
      const a = seed * 1.7 + k * 3.1;
      const size = (0.16 + 0.18 * t) * f;
      put(
        SPRITE,
        x + Math.sin(a) * 0.32 * f,
        y + (0.45 + 0.55 * t) * h * f,
        z + Math.cos(a) * 0.32 * f,
        0,
        0,
        size,
        size,
        size,
        POISON,
        t < 0.85 ? 0.95 : 0.4,
        0,
        BUBBLE_CELL,
      );
    }
    const t = phaseOf(0, 1, 0.8, seed + 0.5);
    const size = 0.09 * f;
    put(
      ORB,
      x + Math.sin(seed * 5.3) * 0.28 * f,
      y + Math.max(0.05, 0.65 * h * (1 - t * t)) * f,
      z + Math.cos(seed * 5.3) * 0.28 * f,
      0,
      0,
      size,
      size * 1.8,
      size,
      POISON_DEEP,
      0.9,
      seed,
      0,
    );
  }

  /** The stand-in ice shell: crystals standing round the body, leaning out. Static. */
  function freeze(x: number, y: number, z: number, h: number, f: number, seed: number): void {
    for (let k = 0; k < 4; k += 1) {
      const a = seed + k * (TWO_PI / 4);
      const wide = (k % 2 === 0 ? 0.3 : 0.24) * f;
      const tall = (k % 2 === 0 ? 0.8 : 0.55) * h * f;
      put(
        CRYSTAL,
        x + Math.sin(a) * 0.38 * f,
        y,
        z + Math.cos(a) * 0.38 * f,
        a,
        0.22,
        wide,
        tall,
        wide,
        k % 2 === 0 ? ICE : ICE_ACCENT,
        0.55,
        k,
        0,
      );
    }
  }

  /** One arc from `i` to `j` of the shocked list. */
  function arc(i: number, j: number): void {
    const dx = shockX[j]! - shockX[i]!;
    const dy = shockY[j]! - shockY[i]!;
    const dz = shockZ[j]! - shockZ[i]!;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(len > 0.01)) return;
    // The ribbon runs from its head back along its length axis, so it is placed at the far end.
    put(
      BOLT,
      shockX[j]!,
      shockY[j]!,
      shockZ[j]!,
      Math.atan2(dx, dz),
      -Math.asin(dy / len),
      0.07,
      0.07,
      len,
      i % 2 === 0 ? ARC : ARC_ACCENT,
      still ? 0.6 : 0.95,
      i * 1.9,
      still ? 0 : 1,
    );
  }

  return {
    layout(frame, clockS, buffers, reducedMotion, scaleOf = null): number {
      out = buffers;
      clock = clockS;
      still = reducedMotion;
      drawn = 0;
      shocked = 0;
      budget = STATUS_FX_LIVE_MAX - source.live;
      if (budget <= 0) return 0;
      const handles = frame.entityHandles;
      const lanes = frame.entities;
      const px = frame.player.x;
      const pz = frame.player.z;
      const rangeSq = STATUS_FX_RANGE_M * STATUS_FX_RANGE_M;
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < handles.length; i += 1) {
          const handle = handles[i]!;
          const self = handle === frame.player.handle;
          if (self !== (pass === 0)) continue;
          const mask = source.maskOf(handle);
          if (mask === 0) continue;
          const base = i * ENTITY_LANES;
          const x = lanes[base + 1]!;
          const y = lanes[base + 2]!;
          const z = lanes[base + 3]!;
          if (!self && (x - px) * (x - px) + (z - pz) * (z - pz) > rangeSq) continue;
          const f = scaleOf === null ? 1 : scaleOf(handle);
          if (!(f > MIN_SCALE)) continue;
          const h = self ? PLAYER_CAPSULE_HEIGHT_M : heightOf(lanes[base + 5]!);
          // A stable per-body offset, so neighbours do not loop together.
          const seed = (handle % 997) * 0.113;
          let chosen = 0;
          for (let p = 0; p < byPriority.length && chosen < STATUS_FX_PER_ENTITY_MAX; p += 1) {
            const k = byPriority[p]!;
            if ((mask & bits[k]!) === 0) continue;
            chosen += 1;
            const kind = STATUS_KINDS[k]!;
            const parts = STATUS_LAYER_PARTS[kind];
            if (parts === undefined) continue;
            if (kind === "Shock") {
              if (shocked < STATUS_FX_LIVE_MAX) {
                shockX[shocked] = x;
                shockY[shocked] = y + 0.65 * h * f;
                shockZ[shocked] = z;
                shocked += 1;
              }
              continue;
            }
            if (drawn + parts > budget) continue;
            if (kind === "Burn") burn(x, y, z, h, f, seed);
            else if (kind === "Poison") poison(x, y, z, h, f, seed);
            else freeze(x, y, z, h, f, seed);
          }
        }
      }
      // Each shocked body arcs to the nearest one after it within the sim's own arc reach.
      const reachSq = SHOCK_ARC_RANGE_M * SHOCK_ARC_RANGE_M;
      for (let i = 0; i < shocked && drawn < budget; i += 1) {
        let best = -1;
        let bestSq = reachSq;
        for (let j = i + 1; j < shocked; j += 1) {
          const dx = shockX[j]! - shockX[i]!;
          const dz = shockZ[j]! - shockZ[i]!;
          const d = dx * dx + dz * dz;
          if (d <= bestSq) {
            bestSq = d;
            best = j;
          }
        }
        if (best >= 0) arc(i, best);
      }
      return drawn;
    },
  };
}
