/**
 * `render/effects/status-layers` — the looping layers a status draws over its body tint and sprite
 * (`R-30.10`, `09` §6): Burn's flames, embers and ground glow, Poison's puddle, cloud, bubble and drip,
 * the ice shell and crystals of a frozen body, and short forked arcs between shocked bodies. L4,
 * headless: it appends parts to the skill effects' instance buffers (`R-25.9`) and hands each ice
 * shell to a sink (`status-shell`). The flames are frames of the flipbook atlas (`R-32.1`).
 *
 * The parts share `STATUS_FX_LIVE_MAX` with the status sprites: the sprites are laid first and the
 * layers fill what is left, a status's parts all or none. Only entities within `STATUS_FX_RANGE_M`
 * of the player are drawn, the player first, then the near ones. Under reduced motion (`R-25.6`) nothing moves or
 * flickers. Presentation only; nothing here allocates after construction.
 */

import { SHOCK_ARC_RANGE_M } from "@/sim";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import type { StatusKind } from "@/core/content-enums";
import { RING_INNER, VFX_COLOURS, type VfxColourToken } from "./constants";
import { FLIP, FLIP_FRAMES } from "./layer";
import { STATUS_EYE_PULL_M, type StatusFrame } from "./status-fx";
import type { ShellSink } from "./status-shell";
import {
  STATUS_FX_LIVE_MAX,
  STATUS_FX_PER_ENTITY_MAX,
  STATUS_FX_RANGE_M,
  STATUS_KINDS,
  STATUS_LOOKS,
} from "./status-looks";
import { putPart } from "./layout";
import { VFX_PRIMS } from "./shapes";

const ENTITY_LANES = 7;
/** Presentation choice: a body shrunk below this share of whole (`R-28.14`) draws no layer. */
const MIN_SCALE = 0.02;
const TWO_PI = Math.PI * 2;
/** Presentation choice: bodies this close to the player take their share of the cap first. */
const NEAR_M = 10;
/** Flame playback, frames per second, and its sprite word (`R-32.1`). */
const FLAME_FPS = 12;
const FLAME_CODE = FLIP.flame + 64 * FLIP_FRAMES + 1024 * FLAME_FPS;
const CLOUD_FPS = 6;
const CLOUD_CODE = FLIP.smoke + 64 * FLIP_FRAMES + 1024 * CLOUD_FPS;

const GLOW = VFX_PRIMS.indexOf("glow");
const RING = VFX_PRIMS.indexOf("ring");
const ORB = VFX_PRIMS.indexOf("orb");
const BOLT = VFX_PRIMS.indexOf("bolt");
const CRYSTAL = VFX_PRIMS.indexOf("crystal");
const SPRITE = VFX_PRIMS.indexOf("sprite");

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
  Burn: 5,
  Poison: 5,
  Freeze: 4,
  Shock: 2,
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
    shells?: ShellSink | null,
    /** The camera, so a billboard clears its body; without one it sits where it is put. */
    eye?: Readonly<{ x: number; y: number; z: number }> | null,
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
  let shellSink: ShellSink | null = null;
  let eyeAt: Readonly<{ x: number; y: number; z: number }> | null = null;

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
    age: number = still ? 0 : clock,
  ): void => {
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

  /**
   * A camera-facing part, moved toward the eye by `STATUS_EYE_PULL_M` and shrunk to match, so it
   * keeps its place and size on screen and its body does not hide it.
   */
  const billboard = (
    prim: number,
    x: number,
    y: number,
    z: number,
    wide: number,
    tall: number,
    rgb: readonly number[],
    alpha: number,
    seed: number,
    w: number,
    age?: number,
  ): void => {
    let k = 0;
    if (eyeAt !== null) {
      const dx = eyeAt.x - x;
      const dy = eyeAt.y - y;
      const dz = eyeAt.z - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > STATUS_EYE_PULL_M * 2) k = STATUS_EYE_PULL_M / d;
    }
    const px = eyeAt === null ? x : x + (eyeAt.x - x) * k;
    const py = eyeAt === null ? y : y + (eyeAt.y - y) * k;
    const pz = eyeAt === null ? z : z + (eyeAt.z - z) * k;
    const sx = wide * (1 - k);
    put(prim, px, py, pz, 0, 0, sx, tall * (1 - k), sx, rgb, alpha, seed, w, age);
  };

  /** Ground glow, two flames from the flipbook standing on the body and two embers rising. */
  function burn(x: number, y: number, z: number, h: number, f: number, seed: number): void {
    const r = 0.85 * f;
    const pulse = still ? 1 : 1 + 0.08 * Math.sin(clock * 9 + seed);
    put(RING, x, y + 0.05, z, 0, 0, r * pulse, 1, r * pulse, FIRE, 0.55, seed, RING_INNER);
    for (let k = 0; k < 2; k += 1) {
      const t = phaseOf(k, 2, FLIP_FRAMES / FLAME_FPS, seed);
      const side = k === 0 ? -0.22 : 0.22;
      const wide = (k === 0 ? 0.95 : 0.75) * f;
      const alpha = still ? 0.8 : Math.min(1, Math.sin(Math.PI * t) * 2);
      billboard(
        SPRITE,
        x + side * f,
        y + (k === 0 ? 0.65 : 1) * h * f,
        z,
        wide,
        wide * 1.35,
        k === 0 ? FIRE : FIRE_ACCENT,
        alpha,
        0,
        FLAME_CODE,
        (t * FLIP_FRAMES) / FLAME_FPS,
      );
    }
    for (let k = 0; k < 2; k += 1) {
      const t = phaseOf(k, 2, 0.9, seed);
      const a = seed * 2.4 + k * 3.1 + t * 1.4;
      const size = 0.34 * (1 - 0.6 * t) * f;
      billboard(
        GLOW,
        x + Math.sin(a) * 0.45 * f,
        y + (0.5 + 1.1 * t) * h * f,
        z + Math.cos(a) * 0.45 * f,
        size,
        size,
        FIRE_ACCENT,
        1 - t * t,
        k,
        0,
      );
    }
  }

  /** A puddle ring, a toxic cloud over the head, two dark bubbles rising and a drip falling. */
  function poison(x: number, y: number, z: number, h: number, f: number, seed: number): void {
    const r = 0.85 * f;
    put(RING, x, y + 0.05, z, 0, 0, r, 1, r, POISON, 1, seed, RING_INNER);
    const c = phaseOf(0, 1, FLIP_FRAMES / CLOUD_FPS, seed);
    billboard(
      SPRITE,
      x,
      y + 1.15 * h * f,
      z,
      1.5 * f,
      1.2 * f,
      POISON,
      still ? 0.85 : Math.min(1, Math.sin(Math.PI * c) * 2),
      0,
      CLOUD_CODE,
      (c * FLIP_FRAMES) / CLOUD_FPS,
    );
    // Dark solid blobs rising: they read against the light green of the ground and the body.
    for (let k = 0; k < 2; k += 1) {
      const b = phaseOf(k, 2, 1.1, seed + 0.25);
      const big = (0.2 + 0.16 * b) * f;
      const a = seed * 1.7 + k * 3.1;
      put(
        ORB,
        x + Math.sin(a) * 0.45 * f,
        y + (0.55 + 0.9 * b) * h * f,
        z + Math.cos(a) * 0.45 * f,
        0,
        0,
        big,
        big,
        big,
        POISON_DEEP,
        b < 0.85 ? 1 : 0.45,
        k,
        0,
      );
    }
    const t = phaseOf(0, 1, 0.8, seed + 0.5);
    const size = 0.2 * f;
    put(
      ORB,
      x + Math.sin(seed * 5.3) * 0.4 * f,
      y + Math.max(0.05, 0.75 * h * (1 - t * t)) * f,
      z + Math.cos(seed * 5.3) * 0.4 * f,
      0,
      0,
      size,
      size * 1.8,
      size,
      POISON_DEEP,
      0.95,
      seed,
      0,
    );
  }

  /** The ice shell round the body and three crystals standing at its foot. Static. */
  function freeze(x: number, y: number, z: number, h: number, f: number, seed: number): void {
    shellSink?.add(x, y, z, 1.15 * f, 1.12 * h * f, seed);
    drawn += 1;
    for (let k = 0; k < 3; k += 1) {
      const a = seed + k * (TWO_PI / 3);
      const wide = (k === 0 ? 0.34 : 0.27) * f;
      const tall = (k === 0 ? 0.85 : 0.6) * h * f;
      put(
        CRYSTAL,
        x + Math.sin(a) * 0.55 * f,
        y,
        z + Math.cos(a) * 0.55 * f,
        a,
        0.35,
        wide,
        tall,
        wide,
        k === 0 ? ICE_ACCENT : ICE,
        0.85,
        k,
        0,
      );
    }
  }

  /** A bolt ribbon from `(ax, ay, az)` to `(bx, by, bz)`. */
  function bolt(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    width: number,
    rgb: readonly number[],
    seed: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(len > 0.01)) return;
    // The ribbon runs from its head back along its length axis, so it is placed at the far end.
    put(
      BOLT,
      bx,
      by,
      bz,
      Math.atan2(dx, dz),
      -Math.asin(dy / len),
      width,
      width,
      len,
      rgb,
      still ? 0.7 : 1,
      seed,
      still ? 0 : 1,
    );
  }

  /** One arc from `i` to `j` of the shocked list, with a fork off its middle. */
  function arc(i: number, j: number): void {
    const ax = shockX[i]!;
    const ay = shockY[i]!;
    const az = shockZ[i]!;
    const bx = shockX[j]!;
    const by = shockY[j]!;
    const bz = shockZ[j]!;
    bolt(ax, ay, az, bx, by, bz, 0.09, i % 2 === 0 ? ARC : ARC_ACCENT, i * 1.9);
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    // The fork leaves the middle sideways and up, a third of the arc long.
    bolt(
      mx,
      (ay + by) / 2,
      mz,
      mx - (bz - az) * 0.3,
      (ay + by) / 2 + 0.5,
      mz + (bx - ax) * 0.3,
      0.05,
      ARC_ACCENT,
      i * 1.9 + 3,
    );
  }

  return {
    layout(
      frame,
      clockS,
      buffers,
      reducedMotion,
      scaleOf = null,
      shells = null,
      eye = null,
    ): number {
      out = buffers;
      shellSink = shells;
      eyeAt = eye;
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
      const nearSq = NEAR_M * NEAR_M;
      // The player, then the near bodies, then the rest.
      for (let pass = 0; pass < 3; pass += 1) {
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
          const distSq = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (!self && (distSq > rangeSq || distSq <= nearSq !== (pass === 1))) continue;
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
      for (let i = 0; i < shocked && drawn + 2 <= budget; i += 1) {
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
