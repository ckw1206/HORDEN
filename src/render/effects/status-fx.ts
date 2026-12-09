/**
 * `render/effects/status-fx` — statuses made visible (`R-30.7`, `09` §6). L4, browser (three.js).
 *
 * `StatusApplied` and `StatusExpired` keep a small per-slot record: which of the `R-8.3` statuses
 * an entity carries. The record sets a colour multiplier on the entity's drawn instance through
 * the animator (the mean of its statuses' multipliers, Freeze overriding the rest), holds the
 * pose of a frozen one and, within
 * range of the player, draws up to `STATUS_FX_PER_ENTITY_MAX` looping sprites on it, at most
 * `STATUS_FX_LIVE_MAX` in all, the player's first. Sprites loop on the render clock. A missed
 * expiry (the entity died, the event dropped) is caught by a timeout of twice the status's base
 * duration, and a slot taken by another entity starts empty. Presentation only: nothing here
 * reads or feeds sim state. Nothing allocates after construction.
 */

import { loadSpriteAtlas } from "./atlas";
import {
  BufferGeometry,
  CustomBlending,
  AddEquation,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import type { StatusKind } from "@/core/content-enums";
import type { RenderSnapshot } from "@/core/contracts";
import {
  STATUS_FX_LIVE_MAX,
  STATUS_FX_PER_ENTITY_MAX,
  STATUS_FX_RANGE_M,
  STATUS_KINDS,
  STATUS_LOOKS,
} from "./status-looks";
import { VFX_SPRITES } from "./shapes";
import { stunPulsePeriod } from "./stun-look";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import { PALETTE_HEX, type PaletteToken } from "@/render/models";

const SLOTS = 4096;
/** Presentation choice (no rule ID): a body shrunk below this share of whole (`R-28.14`) draws no status sprite. */
const STATUS_FX_MIN_SCALE = 0.02;
const TWO_POW_32 = 4294967296;
const ENTITY_LANES = 7;
const KINDS = STATUS_KINDS.length;
const FREEZE_BIT = STATUS_KINDS.indexOf("Freeze");
const ATLAS_URL = new URL("./assets/kenney/atlas.png", import.meta.url).href;

/** Presentation choice: how far toward the eye a status drawing is brought, to clear its body. */
export const STATUS_EYE_PULL_M = 0.9;

/** What the sprite pass reads of a snapshot. */
export type StatusFrame = Pick<RenderSnapshot, "entities" | "entityHandles" | "player">;

/** What the tracker needs of the animator. */
export interface StatusTintTarget {
  setStatusTint(handle: number, r: number, g: number, b: number, pulse: number): void;
  clearStatusTint(handle: number): void;
  setPoseHold(handle: number, held: boolean): void;
}

/** A glow for a model that has no instance colour (the class model of the player). */
export interface StatusGlow {
  r: number;
  g: number;
  b: number;
  amount: number;
}

/** The mounted status effects. */
export interface StatusFx {
  readonly root: Group;
  /** A `StatusApplied`: `kind` is now on `handle`. `true` when it did not carry it before. */
  applied(handle: number, kind: StatusKind): boolean;
  /** A `StatusExpired`: `kind` is gone from `handle`. */
  expired(handle: number, kind: StatusKind): void;
  /** Forget every status (a new run). */
  reset(): void;
  /**
   * Lay out and upload the sprites of the frame. Allocation-free. `scaleOf` is the drawn size of an
   * entity's body as a share of whole (`R-28.14`: a body shrunk away by the run-end clearing); a
   * sprite follows it, and none is drawn for a body shrunk to nothing.
   */
  update(
    frame: Readonly<StatusFrame>,
    clockS: number,
    scaleOf?: ((handle: number) => number) | null,
    reducedMotion?: boolean,
  ): void;
  /** The statuses `handle` carries, as a bit set over `STATUS_KINDS`; `0` when none. */
  maskOf(handle: number): number;
  /** Write the glow of `handle`'s statuses into `out`; `false` when it carries none. */
  glowOf(handle: number, out: StatusGlow): boolean;
  /** Sprites drawn this frame. */
  readonly live: number;
  dispose(): void;
}

const VERTEX = /* glsl */ `
#define STATUS_EYE_PULL_M ${STATUS_EYE_PULL_M.toFixed(2)}
attribute vec4 aFx;
varying vec3 vCol;
vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
varying vec4 vFx;
varying vec2 vUv;
void main() {
  vCol = srgbToLinear(instanceColor);
  vFx = aFx;
  vUv = uv;
  vec3 c = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float rc = cos(aFx.z);
  float rs = sin(aFx.z);
  vec2 q = vec2(position.x * rc - position.y * rs, position.x * rs + position.y * rc);
  q *= length(instanceMatrix[0].xyz);
  // aFx.y marks a sprite laid on the ground (R-30.7: the Slow ring).
  vec3 at = aFx.y > 0.5 ? c + vec3(q.x, 0.0, q.y) : c + right * q.x + up * q.y;
  vec4 mv = viewMatrix * vec4(at, 1.0);
  // A sprite sits on its body's axis, so it is drawn at the depth of a point nearer the eye: the
  // body does not hide it, and scaling about the eye keeps its place and size on screen.
  if (aFx.y <= 0.5) mv.xyz *= max(1.0 - STATUS_EYE_PULL_M / max(-mv.z, 0.001), 0.5);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vCol;
varying vec4 vFx;
varying vec2 vUv;
uniform sampler2DArray uAtlas;
void main() {
  float cell = floor(vFx.w + 0.5);
  float cov = texture(uAtlas, vec3(vUv, cell)).r;
  float k = cov * vFx.x;
  gl_FragColor = vec4(vCol * k * 1.25, k * 0.8);
}
`;

/** A palette token's sRGB hex as three floats; the shader converts them to linear like the skill effects' (R-29.4), and stays under the bloom threshold. */
function rgbOf(token: PaletteToken): [number, number, number] {
  const hex = Number.parseInt(PALETTE_HEX[token].slice(1), 16);
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
}

/** Build the status effects; `heightOf(meshKind)` is a lane's body height in metres. */
export function createStatusFx(
  tint: StatusTintTarget,
  heightOf: (meshKind: number) => number,
): StatusFx {
  const root = new Group();
  const atlas = loadSpriteAtlas(ATLAS_URL);
  const geometry: BufferGeometry = new PlaneGeometry(1, 1);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uAtlas: { value: atlas } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new InstancedMesh(geometry, material, STATUS_FX_LIVE_MAX);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const colour = new Float32Array(STATUS_FX_LIVE_MAX * 3);
  mesh.instanceColor = new InstancedBufferAttribute(colour, 3).setUsage(DynamicDrawUsage);
  const fx = new Float32Array(STATUS_FX_LIVE_MAX * 4);
  const fxAttr = new InstancedBufferAttribute(fx, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("aFx", fxAttr);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  root.add(mesh);
  const matrices = mesh.instanceMatrix.array as Float32Array;

  // The looks, flattened into typed lanes in `STATUS_KINDS` order.
  const lookTint = new Float32Array(KINDS * 3);
  const lookPulse = new Float32Array(KINDS);
  const lookCell = new Float32Array(KINDS);
  const lookRgb = new Float32Array(KINDS * 3);
  const lookSize = new Float32Array(KINDS);
  const lookHeight = new Float32Array(KINDS);
  const lookRise = new Float32Array(KINDS);
  const lookLoop = new Float32Array(KINDS);
  const lookLife = new Float32Array(KINDS);
  const lookFlat = new Float32Array(KINDS);
  /** Kind indices by descending priority. */
  const byPriority = new Int8Array(KINDS);
  for (let k = 0; k < KINDS; k += 1) {
    const look = STATUS_LOOKS[STATUS_KINDS[k]!];
    lookTint.set(look.tint, k * 3);
    lookPulse[k] = look.pulse;
    lookCell[k] = VFX_SPRITES.indexOf(look.sprite);
    lookRgb.set(rgbOf(look.colour), k * 3);
    lookSize[k] = look.sizeM;
    lookHeight[k] = look.heightFrac;
    lookRise[k] = look.riseM;
    lookLoop[k] = look.loopS;
    lookLife[k] = look.baseDurationS * 2;
    lookFlat[k] = look.flat === true ? 1 : 0;
    byPriority[k] = k;
  }
  for (let i = 1; i < KINDS; i += 1) {
    const v = byPriority[i]!;
    let j = i - 1;
    while (
      j >= 0 &&
      STATUS_LOOKS[STATUS_KINDS[byPriority[j]!]!].priority < STATUS_LOOKS[STATUS_KINDS[v]!].priority
    ) {
      byPriority[j + 1] = byPriority[j]!;
      j -= 1;
    }
    byPriority[j + 1] = v;
  }

  // Per-slot records: the entity, the statuses it carries and when each is no longer believed.
  const slotHandle = new Float64Array(SLOTS);
  const mask = new Uint8Array(SLOTS);
  const until = new Float64Array(SLOTS * KINDS);
  const stunLook = STATUS_LOOKS.Stun;
  const stunRgb = rgbOf(stunLook.colour);
  const stunCell = VFX_SPRITES.indexOf(stunLook.sprite);
  const clockNow = new Float64Array(1);
  const liveCount = new Int32Array(1);
  // R-25.6: under reduced motion the sprite loops and the tint's flicker stand still.
  let still = false;

  const slotOf = (handle: number): number => (handle % TWO_POW_32) & (SLOTS - 1);

  /** The slot of `handle`, cleared first if another entity held it. */
  function claim(handle: number): number {
    const slot = slotOf(handle);
    if (slotHandle[slot] !== handle) {
      slotHandle[slot] = handle;
      mask[slot] = 0;
    }
    return slot;
  }

  /** Push the slot's standing multiplier to the animator. */
  function refresh(slot: number, handle: number): void {
    const bits = mask[slot]!;
    tint.setPoseHold(handle, (bits & (1 << FREEZE_BIT)) !== 0);
    if (bits === 0) {
      tint.clearStatusTint(handle);
      return;
    }
    let r = 0;
    let g = 0;
    let b = 0;
    let pulse = 0;
    let n = 0;
    for (let k = 0; k < KINDS; k += 1) {
      if ((bits & (1 << k)) === 0) continue;
      // A frozen body reads as one flat icy colour, whatever else it carries.
      if ((bits & (1 << FREEZE_BIT)) !== 0 && k !== FREEZE_BIT) continue;
      r += lookTint[k * 3]!;
      g += lookTint[k * 3 + 1]!;
      b += lookTint[k * 3 + 2]!;
      pulse += lookPulse[k]!;
      n += 1;
    }
    tint.setStatusTint(handle, r / n, g / n, b / n, still ? 0 : pulse / n);
  }

  return {
    root,
    get live(): number {
      return liveCount[0]!;
    },
    applied(handle, kind): boolean {
      const k = STATUS_KINDS.indexOf(kind);
      if (k < 0) return false;
      const slot = claim(handle);
      const fresh = (mask[slot]! & (1 << k)) === 0;
      mask[slot] = mask[slot]! | (1 << k);
      until[slot * KINDS + k] = clockNow[0]! + lookLife[k]!;
      refresh(slot, handle);
      return fresh;
    },
    expired(handle, kind): void {
      const k = STATUS_KINDS.indexOf(kind);
      if (k < 0 || slotHandle[slotOf(handle)] !== handle) return;
      const slot = slotOf(handle);
      mask[slot] = mask[slot]! & ~(1 << k);
      refresh(slot, handle);
    },
    reset(): void {
      slotHandle.fill(0);
      mask.fill(0);
      until.fill(0);
    },
    maskOf(handle): number {
      const slot = slotOf(handle);
      return slotHandle[slot] === handle ? mask[slot]! : 0;
    },
    glowOf(handle, out): boolean {
      const slot = slotOf(handle);
      if (slotHandle[slot] !== handle || mask[slot] === 0) return false;
      const bits = mask[slot]!;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let k = 0; k < KINDS; k += 1) {
        if ((bits & (1 << k)) === 0) continue;
        if ((bits & (1 << FREEZE_BIT)) !== 0 && k !== FREEZE_BIT) continue;
        r += lookRgb[k * 3]!;
        g += lookRgb[k * 3 + 1]!;
        b += lookRgb[k * 3 + 2]!;
        n += 1;
      }
      out.r = r / n;
      out.g = g / n;
      out.b = b / n;
      out.amount = GLOW_AMOUNT;
      return true;
    },
    update(frame, clockS, scaleOf = null, reducedMotion = false): void {
      clockNow[0] = clockS;
      if (reducedMotion !== still) {
        still = reducedMotion;
        for (let slot = 0; slot < SLOTS; slot += 1) {
          if (mask[slot] !== 0) refresh(slot, slotHandle[slot]!);
        }
      }
      let n = 0;
      // R-30.8: a stunned player's icon comes first, above the head. A body shrunk away by the
      // run-end clearing draws none; under reduceMotion it stays put and steady.
      if (frame.player.stunned) {
        const follow = scaleOf === null ? 1 : scaleOf(frame.player.handle);
        if (follow > STATUS_FX_MIN_SCALE) {
          const size = stunLook.sizeM * follow;
          const period = stunPulsePeriod(reducedMotion);
          const spin = period === 0 ? 0 : clockS * 3;
          matrices.fill(0, 0, 16);
          matrices[0] = size;
          matrices[5] = size;
          matrices[10] = 1;
          matrices[12] = frame.player.x;
          matrices[13] = frame.player.y + PLAYER_CAPSULE_HEIGHT_M * stunLook.heightFrac * follow;
          matrices[14] = frame.player.z;
          matrices[15] = 1;
          colour[0] = stunRgb[0]!;
          colour[1] = stunRgb[1]!;
          colour[2] = stunRgb[2]!;
          fx[0] = 1;
          fx[1] = 0;
          fx[2] = spin;
          fx[3] = stunCell;
          n = 1;
        }
      }
      const handles = frame.entityHandles;
      const lanes = frame.entities;
      const px = frame.player.x;
      const pz = frame.player.z;
      const rangeSq = STATUS_FX_RANGE_M * STATUS_FX_RANGE_M;
      // Two passes keep the player's sprites first when the cap bites.
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < handles.length && n < STATUS_FX_LIVE_MAX; i += 1) {
          const handle = handles[i]!;
          if ((handle === frame.player.handle) !== (pass === 0)) continue;
          const slot = slotOf(handle);
          if (slotHandle[slot] !== handle || mask[slot] === 0) continue;
          const base = i * ENTITY_LANES;
          const x = lanes[base + 1]!;
          const z = lanes[base + 3]!;
          const dx = x - px;
          const dz = z - pz;
          if (pass === 1 && dx * dx + dz * dz > rangeSq) continue;
          // A status the sim never expired (a missed event) is dropped after twice its duration.
          let bits = mask[slot]!;
          for (let k = 0; k < KINDS; k += 1) {
            if ((bits & (1 << k)) !== 0 && clockS > until[slot * KINDS + k]!) bits &= ~(1 << k);
          }
          if (bits !== mask[slot]) {
            mask[slot] = bits;
            refresh(slot, handle);
          }
          const follow = scaleOf === null ? 1 : scaleOf(handle);
          if (!(follow > STATUS_FX_MIN_SCALE)) continue;
          const height = heightOf(lanes[base + 5]!);
          let drawn = 0;
          for (
            let p = 0;
            p < KINDS && drawn < STATUS_FX_PER_ENTITY_MAX && n < STATUS_FX_LIVE_MAX;
            p += 1
          ) {
            const k = byPriority[p]!;
            if ((bits & (1 << k)) === 0) continue;
            const phase = still ? 0.5 : (clockS / lookLoop[k]! + slot * 0.37 + k * 0.21) % 1;
            const size = lookSize[k]! * follow;
            const o = n * 16;
            matrices[o] = size;
            matrices[o + 1] = 0;
            matrices[o + 2] = 0;
            matrices[o + 3] = 0;
            matrices[o + 4] = 0;
            matrices[o + 5] = size;
            matrices[o + 6] = 0;
            matrices[o + 7] = 0;
            matrices[o + 8] = 0;
            matrices[o + 9] = 0;
            matrices[o + 10] = 1;
            matrices[o + 11] = 0;
            matrices[o + 12] = x;
            matrices[o + 13] =
              lanes[base + 2]! + (height * lookHeight[k]! + lookRise[k]! * phase) * follow;
            matrices[o + 14] = z;
            matrices[o + 15] = 1;
            colour[n * 3] = lookRgb[k * 3]!;
            colour[n * 3 + 1] = lookRgb[k * 3 + 1]!;
            colour[n * 3 + 2] = lookRgb[k * 3 + 2]!;
            // Alpha rises and falls over the loop; a flickering status jumps instead.
            const wave = Math.sin(Math.PI * phase);
            fx[n * 4] = lookPulse[k]! >= 1 ? (phase < 0.5 ? 1 : 0.55) : 0.45 + 0.55 * wave;
            fx[n * 4 + 1] = lookFlat[k]!;
            fx[n * 4 + 2] = lookRise[k]! === 0 ? phase * 6.2832 * (k === 1 ? 1 : 0.12) : 0;
            fx[n * 4 + 3] = lookCell[k]!;
            n += 1;
            drawn += 1;
          }
        }
      }
      liveCount[0] = n;
      mesh.count = n;
      mesh.visible = n > 0;
      if (n > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        fxAttr.needsUpdate = true;
      }
    },
    dispose(): void {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
}

/** How much of a status's colour a rigged body (the player's class model) glows with; a presentation choice, no rule ID. */
const GLOW_AMOUNT = 0.2;
