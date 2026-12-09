/**
 * Status layers and moments (`R-30.10`, `R-30.11`): each status draws its own parts, sprites and
 * parts together stay within `STATUS_FX_LIVE_MAX`, nothing is drawn past `STATUS_FX_RANGE_M`, arcs
 * join only shocked bodies within the sim's arc reach, and reduced motion (`R-25.6`) stills every
 * loop, the sprites' included.
 */
import { describe, expect, it } from "vitest";
import type { StatusKind } from "@/core/content-enums";
import { allocHandle } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import {
  STATUS_FX_LIVE_MAX,
  STATUS_FX_RANGE_M,
  STATUS_LAYER_PARTS,
  STATUS_MOMENT,
  STATUS_MOMENT_SET,
  VFX_INSTANCES_PER_SET_MAX,
  VFX_PRIMS,
  createEffectPool,
  createStatusFx,
  createStatusLayers,
  playStatusMoment,
  type StatusFrame,
  type StatusLayerBuffers,
} from "@/render/effects";
import { SHOCK_ARC_RANGE_M } from "@/sim";
import { minAllocatedBytesPerCall } from "../alloc-guard";

const handleOf = (i: number): number => allocHandle(i, 0);
const noTint = {
  setStatusTint(): void {},
  clearStatusTint(): void {},
  setPoseHold(): void {},
};

/** `n` enemies at `(x, z)` pairs, the player at the origin. */
function frameOf(at: readonly (readonly [number, number])[]): StatusFrame {
  const entities = new Float32Array(at.length * 7);
  const handles = new Float64Array(at.length);
  at.forEach(([x, z], i) => {
    entities.set([i + 1, x, 0, z, 0, 1, 0], i * 7);
    handles[i] = handleOf(i + 1);
  });
  return {
    entities,
    entityHandles: handles,
    player: {
      handle: handleOf(9999) as unknown as EntityHandle,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      grounded: true,
      stunned: false,
    },
  };
}

function buffers(): StatusLayerBuffers {
  const n = VFX_PRIMS.length;
  return {
    mats: Array.from({ length: n }, () => new Float32Array(256 * 16)),
    cols: Array.from({ length: n }, () => new Float32Array(256 * 3)),
    fxs: Array.from({ length: n }, () => new Float32Array(256 * 4)),
    counts: new Int32Array(n),
  };
}

function rig(frame: StatusFrame, kinds: readonly StatusKind[]) {
  const fx = createStatusFx(noTint, () => 1.2);
  for (const handle of frame.entityHandles) for (const k of kinds) fx.applied(handle, k);
  const layers = createStatusLayers(fx, () => 1.2);
  return { fx, layers };
}

const total = (b: StatusLayerBuffers): number => b.counts.reduce((a, c) => a + c, 0);
const countOf = (b: StatusLayerBuffers, prim: string): number =>
  b.counts[VFX_PRIMS.indexOf(prim as never)]!;

describe("status layers (R-30.10)", () => {
  it("R-30.10: each layered status draws its parts and the others draw none", () => {
    const frame = frameOf([[3, 0]]);
    for (const kind of ["Burn", "Poison", "Freeze", "Slow", "Vulnerability", "Shock"] as const) {
      const { fx, layers } = rig(frame, [kind]);
      fx.update(frame, 0.1);
      const out = buffers();
      const drawn = layers.layout(frame, 0.1, out, false);
      // A shell is a part drawn through its own sink, not through these buffers.
      const shell = kind === "Freeze" ? 1 : 0;
      // One shocked body has nobody to arc to.
      const parts = kind === "Shock" ? 0 : (STATUS_LAYER_PARTS[kind] ?? 0);
      expect(drawn, kind).toBe(parts);
      expect(total(out), kind).toBe(parts - shell);
    }
  });

  it("a frozen body stands in crystals, a burning one on a ground ring with embers", () => {
    const frame = frameOf([[3, 0]]);
    const ice = rig(frame, ["Freeze"]);
    const a = buffers();
    ice.layers.layout(frame, 0.1, a, false);
    expect(countOf(a, "crystal")).toBe(3);
    const shells: number[] = [];
    ice.layers.layout(frame, 0.1, buffers(), false, null, {
      add: (x) => shells.push(x),
    });
    expect(shells).toEqual([3]);
    const fire = rig(frame, ["Burn"]);
    const b = buffers();
    fire.layers.layout(frame, 0.1, b, false);
    expect(countOf(b, "ring")).toBe(1);
    expect(countOf(b, "glow")).toBe(2);
    expect(countOf(b, "sprite")).toBe(2);
  });

  it("sprites and parts together stay within STATUS_FX_LIVE_MAX, sprites first", () => {
    const crowd = Array.from({ length: 250 }, (_, i) => [2 + (i % 10) * 0.1, (i % 25) * 0.1]);
    for (const n of [5, 30, 250]) {
      const frame = frameOf(crowd.slice(0, n) as [number, number][]);
      const { fx, layers } = rig(frame, ["Burn", "Freeze"]);
      fx.update(frame, 0.1);
      const drawn = layers.layout(frame, 0.1, buffers(), false);
      expect(fx.live + drawn, `${n}`).toBeLessThanOrEqual(STATUS_FX_LIVE_MAX);
      if (n === 5) expect(drawn).toBe(5 * 9);
      if (n === 250) expect(drawn).toBe(0);
    }
  });

  it("nothing is drawn past STATUS_FX_RANGE_M", () => {
    for (const [dist, parts] of [
      [STATUS_FX_RANGE_M - 1, 5],
      [STATUS_FX_RANGE_M + 1, 0],
    ] as const) {
      const frame = frameOf([[dist, 0]]);
      const { layers } = rig(frame, ["Burn"]);
      expect(layers.layout(frame, 0.1, buffers(), false)).toBe(parts);
    }
  });

  it("shocked bodies arc only within the sim's arc reach, and the arc spans the pair", () => {
    for (const [gap, arcs] of [
      [SHOCK_ARC_RANGE_M - 0.5, 1],
      [SHOCK_ARC_RANGE_M + 0.5, 0],
    ] as const) {
      const frame = frameOf([
        [2, 0],
        [2 + gap, 0],
      ]);
      const { layers } = rig(frame, ["Shock"]);
      const out = buffers();
      layers.layout(frame, 0.1, out, false);
      expect(countOf(out, "bolt"), `${gap}`).toBe(arcs * 2);
      if (arcs === 1) {
        const m = out.mats[VFX_PRIMS.indexOf("bolt")]!;
        // Head at the far body, the length axis reaching back to the near one.
        expect(m[12]!).toBeCloseTo(2 + gap, 4);
        expect(m[12]! - m[8]!).toBeCloseTo(2, 4);
      }
    }
  });

  it("reduced motion stills every loop; without it they move (R-25.6)", () => {
    const frame = frameOf([
      [2, 0],
      [3, 0],
    ]);
    const kinds: StatusKind[][] = [["Burn", "Poison"], ["Shock"], ["Freeze"]];
    for (const set of kinds) {
      const { fx, layers } = rig(frame, set);
      const snap = (clock: number, still: boolean): string => {
        const out = buffers();
        fx.update(frame, clock, null, still);
        layers.layout(frame, clock, out, still);
        const mesh = fx.root.children[0] as unknown as {
          instanceMatrix: { array: Float32Array };
          geometry: { getAttribute(n: string): { array: Float32Array } };
        };
        return JSON.stringify([
          out.mats.map((m) => [...m]),
          out.fxs.map((m) => [...m]),
          [...mesh.instanceMatrix.array],
          [...mesh.geometry.getAttribute("aFx").array],
        ]);
      };
      expect(snap(0.13, true), set.join()).toBe(snap(0.71, true));
      expect(snap(0.13, false), set.join()).not.toBe(snap(0.71, false));
    }
  });

  it("reduced motion drops the body tint's flicker and restores it (R-25.6)", () => {
    const pulses: number[] = [];
    const fx = createStatusFx(
      {
        setStatusTint: (_h, _r, _g, _b, pulse) => pulses.push(pulse),
        clearStatusTint() {},
        setPoseHold() {},
      },
      () => 1.2,
    );
    const frame = frameOf([[2, 0]]);
    fx.applied(frame.entityHandles[0]!, "Burn");
    fx.update(frame, 0.1, null, true);
    expect(pulses.at(-1)).toBe(0);
    fx.update(frame, 0.2, null, false);
    expect(pulses.at(-1)).toBeGreaterThan(0);
  });

  it("laying out allocates nothing worth naming", () => {
    const frame = frameOf([
      [2, 0],
      [3, 0],
      [4, 0],
    ]);
    const { fx, layers } = rig(frame, ["Burn", "Shock"]);
    fx.update(frame, 0.1);
    const out = buffers();
    const bytes = minAllocatedBytesPerCall(() => {
      out.counts.fill(0);
      layers.layout(frame, 0.2, out, false);
    }, 400);
    // Boxed doubles of the nineteen part writes, which a literal or two per part would exceed.
    expect(bytes).toBeLessThan(1900);
  });
});

describe("status moments (R-30.11)", () => {
  it("R-30.11: play in range only, coalesce on one body and share one capped set", () => {
    const pool = createEffectPool();
    const far = STATUS_FX_RANGE_M + 1;
    expect(playStatusMoment(pool, STATUS_MOMENT.SHATTER, handleOf(1), far, 0, 0, 0, 0)).toBe(false);
    expect(playStatusMoment(pool, STATUS_MOMENT.SHATTER, handleOf(1), 1, 0, 0, 0, 0)).toBe(true);
    expect(playStatusMoment(pool, STATUS_MOMENT.SHATTER, handleOf(1), 1, 0, 0, 0, 0)).toBe(false);
    expect(playStatusMoment(pool, STATUS_MOMENT.POISON_TICK, handleOf(1), 1, 0, 0, 0, 0)).toBe(
      true,
    );
    for (let i = 0; i < 100; i += 1) {
      playStatusMoment(pool, STATUS_MOMENT.POISON_TICK, handleOf(10 + i), 1, 0, 0, 0, 0);
    }
    expect(pool.liveOfSet(STATUS_MOMENT_SET)).toBe(VFX_INSTANCES_PER_SET_MAX);
  });
});
