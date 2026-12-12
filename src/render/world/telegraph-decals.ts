/**
 * `render/world/telegraph-decals` — the ground telegraphs (`R-30`, `09` §8): a circle, a cone, a
 * line or a ring drawn from an attack's own geometry, filling from its origin outward over the
 * wind-up, with a pulsing rim, a bright leading edge, a flash when it appears and an eruption
 * burst when the attack lands. L4, built headless (no GL context needed).
 *
 * One pool of `TELEGRAPH_DECAL_CAP` decals backs all four shapes, drawn as one instanced mesh per
 * shape. A row is matched to its decal by key and owner (R-30.5), so a decal lives past the row
 * that made it: a row that ends with the fill at full plays the burst, one that ends early fades.
 * Progress reads the snapshot's tick, never a clock (`R-30.2`, `09` §8.1). Decals are unlit,
 * alpha-blended, depth-write off and polygon-offset above the ground and the blob shadows
 * (`R-28.1`), below the actors. Nothing here allocates after construction.
 */

import { sampleTerrainInto, type TerrainGrid } from "@/core/math";
import {
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { ATTACK_ROW, ATTACK_ROW_FLOATS, type RenderSnapshot } from "@/core/contracts";
import {
  TELEGRAPH_BURST_TICKS,
  TELEGRAPH_CANCEL_FADE_TICKS,
  TELEGRAPH_COLOURS,
  TELEGRAPH_DECAL_CAP,
  TELEGRAPH_FILL_ALPHA,
  TELEGRAPH_PULSE_DEPTH,
  TELEGRAPH_PULSE_PERIOD_TICKS,
  TELEGRAPH_RIM_ALPHA,
  TELEGRAPH_RIM_WIDTH_M,
  TELEGRAPH_RING_INNER_FRAC,
  TELEGRAPH_SEGMENTS,
  TELEGRAPH_START_FLASH_TICKS,
  type TelegraphSeverity,
} from "./telegraph-config";
import {
  TELEGRAPH_KEYS,
  telegraphIndex,
  telegraphStyleAt,
  type TelegraphShape,
} from "./telegraph-registry";
import { TELEGRAPH_ROW_FLOATS } from "./config";

const DECAL_RENDER_ORDER = 1;
/** Presentation choice (no rule ID): the smallest share of its reach a telegraph keeps when its attacker is shrunk away (`R-28.14`), so a decal is never a zero-size instance. */
const TELEGRAPH_MIN_SCALE = 0.001;
const ENTITY_LANES = 7;
const TWO_PI = Math.PI * 2;

const SHAPES: readonly TelegraphShape[] = ["circle", "cone", "line", "ring"];
const SHAPE_INDEX: Readonly<Record<TelegraphShape, number>> = {
  circle: 0,
  cone: 1,
  line: 2,
  ring: 3,
};
const SEVERITIES: readonly TelegraphSeverity[] = ["ordinary", "heavy", "unavoidable"];

const FREE = 0;
const LIVE = 1;
const BURST = 2;
const FADE = 3;

/** What the telegraph field reads of a snapshot. The attack fields are absent from a producer without them. */
export type TelegraphFrame = Pick<RenderSnapshot, "tick" | "alpha" | "entities" | "entityHandles"> &
  Partial<
    Pick<
      RenderSnapshot,
      | "player"
      | "telegraphs"
      | "telegraphCount"
      | "telegraphKeys"
      | "attackRows"
      | "attackKeys"
      | "attackCount"
    >
  >;

/** The telegraph decals: the object to add to the scene and what it owns. */
export interface TelegraphDecals {
  readonly root: Group;
  /** One instanced mesh per shape, in `circle, cone, line, ring` order. */
  readonly meshes: readonly InstancedMesh[];
  /** Decals drawn this frame (live, bursting or fading). */
  readonly live: number;
  /** Decals evicted at the cap since creation (`R-30.5`). */
  readonly evicted: number;
  /** Draw the frame's telegraphs at `tick + alpha`; `y` is the ground surface for the ground rows. */
  update(
    frame: Readonly<TelegraphFrame>,
    y: number,
    scaleOf?: ((handle: number) => number) | null,
    terrain?: TerrainGrid | null,
  ): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
attribute vec4 aParams;
attribute vec4 aFx;
varying vec2 vP;
varying vec4 vParams;
varying vec4 vFx;
varying vec3 vCol;
void main() {
  vec3 pos = position;
  #if SHAPE == 1
    float a = pos.x * aParams.z;
    pos = vec3(sin(a) * pos.z, 0.0, cos(a) * pos.z);
  #endif
  vP = position.xz;
  vParams = aParams;
  vFx = aFx;
  vCol = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(pos, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec4 vParams;
varying vec4 vFx;
varying vec3 vCol;

void main() {
  float progress = vParams.x;
  float along;
  float edgeM;
  #if SHAPE == 0
    float r = length(vP);
    if (r > 1.0) discard;
    along = r;
    edgeM = (1.0 - r) * vParams.y;
  #elif SHAPE == 3
    float r = length(vP);
    float inner = vParams.z;
    if (r > 1.0 || r < inner) discard;
    along = (r - inner) / (1.0 - inner);
    edgeM = min(1.0 - r, r - inner) * vParams.y;
  #elif SHAPE == 1
    along = vP.y;
    float side = vParams.y * vP.y * sin((1.0 - abs(vP.x)) * vParams.z);
    edgeM = min((1.0 - vP.y) * vParams.y, side);
  #else
    along = vP.y;
    edgeM = min(min((0.5 - abs(vP.x)) * vParams.y, (1.0 - vP.y) * vParams.z), vP.y * vParams.z);
  #endif

  float pulse = vFx.x;
  float flash = vFx.w;
  float burstAge = vFx.y;
  float filled = step(along, progress);
  float lead = smoothstep(progress - 0.14, progress, along) * filled;
  float rim = 1.0 - smoothstep(${TELEGRAPH_RIM_WIDTH_M.toFixed(3)} * 0.6, ${TELEGRAPH_RIM_WIDTH_M.toFixed(3)}, edgeM);
  float fillA = ${TELEGRAPH_FILL_ALPHA.toFixed(3)} * (filled * (0.7 + 0.3 * lead) + (1.0 - filled) * 0.16);
  float rimA = rim * ${TELEGRAPH_RIM_ALPHA.toFixed(3)} * (1.0 - ${TELEGRAPH_PULSE_DEPTH.toFixed(3)} * (1.0 - pulse));
  float a = max(fillA, rimA);
  vec3 col = vCol * (1.0 + 0.25 * lead + 0.2 * rim * pulse + 0.5 * flash * rim);
  if (burstAge >= 0.0) {
    float k = 1.0 - burstAge;
    float wave = 1.0 - smoothstep(0.0, 0.16, abs(along - burstAge));
    a = max(a, ${TELEGRAPH_FILL_ALPHA.toFixed(3)} + 0.45 * k);
    a = max(a, wave * 0.9 * k);
    col = vCol * (1.0 + 0.3 * k + 0.2 * wave);
    a *= (0.25 + 0.75 * k);
  }
  a *= vFx.z;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function discGeometry(): CircleGeometry {
  const g = new CircleGeometry(1, TELEGRAPH_SEGMENTS);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** A cone in `(t, r)` coordinates: `t` in `[-1, 1]` across the arc, `r` in `[0, 1]` out from the apex. */
function coneGeometry(): BufferGeometry {
  const nT = TELEGRAPH_SEGMENTS / 2;
  const nR = 4;
  const positions: number[] = [];
  for (let j = 0; j <= nR; j += 1) {
    for (let i = 0; i <= nT; i += 1) positions.push((i / nT) * 2 - 1, 0, j / nR);
  }
  const indices: number[] = [];
  for (let j = 0; j < nR; j += 1) {
    for (let i = 0; i < nT; i += 1) {
      const a = j * (nT + 1) + i;
      const b = a + 1;
      const c = a + nT + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  return g;
}

/** A line in `(x, z)` coordinates: `x` in `[-0.5, 0.5]` across the width, `z` in `[0, 1]` along the length. */
function lineGeometry(): PlaneGeometry {
  const g = new PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, 0.5);
  return g;
}

function decalMaterial(shape: TelegraphShape): ShaderMaterial {
  return new ShaderMaterial({
    defines: { SHAPE: String(SHAPE_INDEX[shape]) },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Build the telegraph decals: four instanced meshes sharing one pool of `TELEGRAPH_DECAL_CAP`. */
export function createTelegraphDecals(): TelegraphDecals {
  const cap = TELEGRAPH_DECAL_CAP;
  const geometries: BufferGeometry[] = [
    discGeometry(),
    coneGeometry(),
    lineGeometry(),
    discGeometry(),
  ];
  const materials = SHAPES.map(decalMaterial);
  const matrices: Float32Array[] = [];
  const colours: Float32Array[] = [];
  const params: Float32Array[] = [];
  const fxs: Float32Array[] = [];
  const meshes: InstancedMesh[] = [];
  const attrs: InstancedBufferAttribute[] = [];
  const root = new Group();
  for (let s = 0; s < SHAPES.length; s += 1) {
    const geometry = geometries[s]!;
    const mesh = new InstancedMesh(geometry, materials[s]!, cap);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const colour = new Float32Array(cap * 3);
    mesh.instanceColor = new InstancedBufferAttribute(colour, 3).setUsage(DynamicDrawUsage);
    const p = new Float32Array(cap * 4);
    const f = new Float32Array(cap * 4);
    const pAttr = new InstancedBufferAttribute(p, 4).setUsage(DynamicDrawUsage);
    const fAttr = new InstancedBufferAttribute(f, 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute("aParams", pAttr);
    geometry.setAttribute("aFx", fAttr);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = DECAL_RENDER_ORDER;
    root.add(mesh);
    meshes.push(mesh);
    matrices.push(mesh.instanceMatrix.array as Float32Array);
    colours.push(colour);
    params.push(p);
    fxs.push(f);
    attrs.push(mesh.instanceMatrix, mesh.instanceColor, pAttr, fAttr);
  }

  // Linear severity colours, written once.
  const severityRgb = new Float32Array(SEVERITIES.length * 3);
  const scratch = new Color();
  for (let i = 0; i < SEVERITIES.length; i += 1) {
    scratch.set(TELEGRAPH_COLOURS[SEVERITIES[i]!]);
    severityRgb[i * 3] = scratch.r;
    severityRgb[i * 3 + 1] = scratch.g;
    severityRgb[i * 3 + 2] = scratch.b;
  }
  const severityOfKey = new Uint8Array(TELEGRAPH_KEYS.length);
  const shapeOfKey = new Uint8Array(TELEGRAPH_KEYS.length);
  const drawsKey = new Uint8Array(TELEGRAPH_KEYS.length);
  for (let k = 0; k < TELEGRAPH_KEYS.length; k += 1) {
    const style = telegraphStyleAt(k);
    severityOfKey[k] = SEVERITIES.indexOf(style.severity);
    shapeOfKey[k] = SHAPE_INDEX[style.shape];
    drawsKey[k] = style.decal ? 1 : 0;
  }

  // The pool: structure of arrays, one lane per decal.
  const state = new Uint8Array(cap);
  const keyAt = new Int16Array(cap);
  const owner = new Float64Array(cap);
  const startTick = new Float64Array(cap);
  const endTick = new Float64Array(cap);
  const px = new Float32Array(cap);
  const py = new Float32Array(cap);
  const pz = new Float32Array(cap);
  const pyaw = new Float32Array(cap);
  const preach = new Float32Array(cap);
  const pshape = new Float32Array(cap);
  const lastProgress = new Float32Array(cap);
  const firstSeen = new Float64Array(cap);
  const endedAt = new Float64Array(cap);
  const born = new Float64Array(cap);
  const seen = new Uint8Array(cap);
  const counts = new Int32Array(SHAPES.length);
  // Sequence counter and tallies live in a typed array: a number held in a closure is boxed on write.
  const tally = new Float64Array(4);
  const SEQ = 0;
  const LIVE_N = 1;
  const EVICTED = 2;
  const UPLOADED = 3;

  // Doubles cross calls in a typed array, not as arguments: a double passed to a function that is
  // not inlined is boxed, which would allocate once per row per frame.
  const inp = new Float64Array(11);
  const IN_WHO = 0;
  const IN_START = 1;
  const IN_END = 2;
  const IN_X = 3;
  const IN_Y = 4;
  const IN_Z = 5;
  const IN_YAW = 6;
  const IN_REACH = 7;
  const IN_SHAPE = 8;
  const IN_NOW = 9;

  function find(key: number): number {
    const who = inp[IN_WHO]!;
    const start = inp[IN_START]!;
    for (let i = 0; i < cap; i += 1) {
      if (state[i] !== LIVE || keyAt[i] !== key || startTick[i] !== start || owner[i] !== who)
        continue;
      if (
        who === 0 &&
        (Math.abs(px[i]! - inp[IN_X]!) > 0.01 || Math.abs(pz[i]! - inp[IN_Z]!) > 0.01)
      )
        continue;
      return i;
    }
    return -1;
  }

  /** The free slot, or the oldest decal's (R-30.5). */
  function take(): number {
    let oldest = 0;
    for (let i = 0; i < cap; i += 1) {
      if (state[i] === FREE) return i;
      if (born[i]! < born[oldest]!) oldest = i;
    }
    tally[EVICTED] = tally[EVICTED]! + 1;
    return oldest;
  }

  /** Place the row held in `inp` under registry index `key`. */
  function place(key: number): void {
    if (key < 0 || drawsKey[key] === 0) return;
    let i = find(key);
    if (i < 0) {
      i = take();
      state[i] = LIVE;
      keyAt[i] = key;
      owner[i] = inp[IN_WHO]!;
      startTick[i] = inp[IN_START]!;
      firstSeen[i] = inp[IN_NOW]!;
      tally[SEQ] = tally[SEQ]! + 1;
      born[i] = tally[SEQ]!;
    }
    seen[i] = 1;
    endTick[i] = inp[IN_END]!;
    px[i] = inp[IN_X]!;
    py[i] = inp[IN_Y]!;
    pz[i] = inp[IN_Z]!;
    pyaw[i] = inp[IN_YAW]!;
    const style = telegraphStyleAt(key);
    const reachM = inp[IN_REACH]!;
    const shapeValue = inp[IN_SHAPE]!;
    preach[i] = reachM > 0 ? reachM : style.defaultReachM;
    pshape[i] = shapeValue > 0 ? shapeValue : style.defaultShape;
  }

  function emit(i: number): void {
    const now = inp[IN_NOW]!;
    const shape = shapeOfKey[keyAt[i]!]!;
    const n = counts[shape]!;
    if (n >= cap) return;
    counts[shape] = n + 1;
    const reach = preach[i]!;
    const yaw = pyaw[i]!;
    let sx = reach;
    let sz = reach;
    let p1 = reach;
    let p2 = 0;
    if (shape === SHAPE_INDEX.line) {
      sx = pshape[i]!;
      sz = reach;
      p1 = sx;
      p2 = sz;
    } else if (shape === SHAPE_INDEX.cone) {
      const c = Math.min(1, Math.max(-1, pshape[i]!));
      p2 = Math.acos(c);
    } else if (shape === SHAPE_INDEX.ring) {
      p2 = TELEGRAPH_RING_INNER_FRAC;
    }
    const m = matrices[shape]!;
    const o = n * 16;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    m[o] = cy * sx;
    m[o + 1] = 0;
    m[o + 2] = -sy * sx;
    m[o + 3] = 0;
    m[o + 4] = 0;
    m[o + 5] = 1;
    m[o + 6] = 0;
    m[o + 7] = 0;
    m[o + 8] = sy * sz;
    m[o + 9] = 0;
    m[o + 10] = cy * sz;
    m[o + 11] = 0;
    m[o + 12] = px[i]!;
    m[o + 13] = py[i]!;
    m[o + 14] = pz[i]!;
    m[o + 15] = 1;

    const st = state[i]!;
    let progress = lastProgress[i]!;
    let burst = -1;
    let fade = 1;
    if (st === LIVE) {
      const span = endTick[i]! - startTick[i]!;
      progress = span > 0 ? Math.min(1, Math.max(0, (now - startTick[i]!) / span)) : 1;
      lastProgress[i] = progress;
    } else if (st === BURST) {
      progress = 1;
      burst = Math.min(1, (now - endedAt[i]!) / TELEGRAPH_BURST_TICKS);
    } else {
      fade = Math.max(0, 1 - (now - endedAt[i]!) / TELEGRAPH_CANCEL_FADE_TICKS);
    }
    const pulse = 0.5 + 0.5 * Math.sin((TWO_PI * now) / TELEGRAPH_PULSE_PERIOD_TICKS);
    const flash = Math.max(0, 1 - (now - firstSeen[i]!) / TELEGRAPH_START_FLASH_TICKS);
    const q = n * 4;
    const pa = params[shape]!;
    pa[q] = progress;
    pa[q + 1] = p1;
    pa[q + 2] = p2;
    pa[q + 3] = 0;
    const fx = fxs[shape]!;
    fx[q] = pulse;
    fx[q + 1] = burst;
    fx[q + 2] = fade;
    fx[q + 3] = flash;
    const c = colours[shape]!;
    const sev = severityOfKey[keyAt[i]!]! * 3;
    c[n * 3] = severityRgb[sev]!;
    c[n * 3 + 1] = severityRgb[sev + 1]!;
    c[n * 3 + 2] = severityRgb[sev + 2]!;
  }

  return {
    root,
    meshes,
    get live(): number {
      return tally[LIVE_N]!;
    },
    get evicted(): number {
      return tally[EVICTED]!;
    },
    update(frame, y, scaleOf = null, terrain = null): void {
      inp[IN_NOW] = frame.tick + frame.alpha;
      seen.fill(0);

      const ground = frame.telegraphs;
      const groundKeys = frame.telegraphKeys;
      const groundCount =
        ground === undefined
          ? 0
          : Math.min(frame.telegraphCount ?? 0, Math.floor(ground.length / TELEGRAPH_ROW_FLOATS));
      for (let r = 0; r < groundCount; r += 1) {
        const at = r * TELEGRAPH_ROW_FLOATS;
        inp[IN_WHO] = 0;
        inp[IN_START] = ground![at + 3]!;
        inp[IN_END] = ground![at + 4]!;
        inp[IN_X] = ground![at]!;
        if (terrain === null) {
          inp[IN_Y] = y;
        } else {
          sampleTerrainInto(terrain, ground![at]!, ground![at + 1]!, inp, IN_Y);
          inp[IN_Y] = inp[IN_Y]! + y;
        }
        inp[IN_Z] = ground![at + 1]!;
        inp[IN_YAW] = 0;
        inp[IN_REACH] = ground![at + 2]!;
        inp[IN_SHAPE] = 0;
        place(telegraphIndex(groundKeys?.[r] ?? "ground_ring"));
      }

      const rows = frame.attackRows;
      const keys = frame.attackKeys;
      const attackCount =
        rows === undefined || keys === undefined
          ? 0
          : Math.min(frame.attackCount ?? 0, Math.floor(rows.length / ATTACK_ROW_FLOATS));
      for (let r = 0; r < attackCount; r += 1) {
        const at = r * ATTACK_ROW_FLOATS;
        const entityRow = rows![at + ATTACK_ROW.ENTITY_ROW]!;
        const handle = frame.entityHandles[entityRow] ?? 0;
        inp[IN_WHO] = handle === 0 ? -1 : handle;
        inp[IN_START] = rows![at + ATTACK_ROW.START_TICK]!;
        inp[IN_END] = rows![at + ATTACK_ROW.END_TICK]!;
        inp[IN_X] = rows![at + ATTACK_ROW.X]!;
        inp[IN_Y] = (frame.entities[entityRow * ENTITY_LANES + 2] ?? y) + 0.05;
        inp[IN_Z] = rows![at + ATTACK_ROW.Z]!;
        const yaw = rows![at + ATTACK_ROW.YAW]!;
        inp[IN_YAW] = Number.isNaN(yaw)
          ? Math.atan2(
              (frame.player?.x ?? 0) - rows![at + ATTACK_ROW.X]!,
              (frame.player?.z ?? 0) - rows![at + ATTACK_ROW.Z]!,
            )
          : yaw;
        // `R-28.14`: an attacker shrunk away by the run-end clearing takes its decal with it; the
        // reach never reaches zero, which would be a degenerate instance.
        const follow = scaleOf === null || handle === 0 ? 1 : scaleOf(handle);
        inp[IN_REACH] =
          rows![at + ATTACK_ROW.REACH_M]! *
          (follow > TELEGRAPH_MIN_SCALE ? follow : TELEGRAPH_MIN_SCALE);
        inp[IN_SHAPE] = rows![at + ATTACK_ROW.SHAPE]!;
        place(telegraphIndex(keys![r]!));
      }

      counts.fill(0);
      let live = 0;
      for (let i = 0; i < cap; i += 1) {
        const st = state[i]!;
        if (st === FREE) continue;
        if (st === LIVE && seen[i] === 0) {
          // The row ended: an attack that reached its end tick landed, one cut short was cancelled.
          endedAt[i] = inp[IN_NOW]!;
          state[i] = frame.tick >= endTick[i]! - 1 ? BURST : FADE;
        }
        const after = state[i]!;
        const age = inp[IN_NOW]! - endedAt[i]!;
        if (after === BURST && age >= TELEGRAPH_BURST_TICKS) state[i] = FREE;
        else if (after === FADE && age >= TELEGRAPH_CANCEL_FADE_TICKS) state[i] = FREE;
        if (state[i] === FREE) continue;
        emit(i);
        live += 1;
      }
      tally[LIVE_N] = live;
      for (let s = 0; s < SHAPES.length; s += 1) {
        const mesh = meshes[s]!;
        mesh.count = counts[s]!;
        mesh.visible = counts[s]! > 0;
      }
      // Upload only while something is drawn, and once more when the last decal goes.
      if (live > 0 || tally[UPLOADED] === 1) {
        for (let a = 0; a < attrs.length; a += 1) attrs[a]!.needsUpdate = true;
      }
      tally[UPLOADED] = live > 0 ? 1 : 0;
    },
    dispose(): void {
      for (let s = 0; s < SHAPES.length; s += 1) {
        meshes[s]!.dispose();
        geometries[s]!.dispose();
        materials[s]!.dispose();
      }
    },
  };
}
