/**
 * The P1.5 gate's page probe and its readers (`15-roadmap.md` §12 P1.5, `14` §15.5).
 *
 * The shipped bundle publishes no test API (`14` §13), so the gate reads what the renderer
 * sends to the GPU, with the same technique as the P1 gate: an init script wraps the WebGL2
 * context's `bindBuffer`, `bufferData` and `bufferSubData` and keeps the latest upload of
 * every instance-matrix buffer, keyed by the `WebGLBuffer` it went to. The renderer keeps one
 * instanced mesh, and so one matrix buffer, per mesh-kind (`09` §3.1), so *a buffer that holds
 * at least one live instance is a mesh-kind being drawn*. A live instance's matrix ends in a 1,
 * a released slot is all zeros. A lane over the LOD threshold owns a second, coarse buffer of the
 * same length (`13` §7.5), so a count by buffer length sums both levels. A mesh with no live
 * instance is not drawn and so not uploaded: its last upload goes stale, and a reading ignores a
 * buffer that was not uploaded in the last few frames.
 *
 * The draw calls come from the same wrapping: `drawElements*` and `drawArrays*` are counted and
 * a frame is the span between two `requestAnimationFrame` callbacks, so the count is what three's
 * `renderer.info.render.calls` reports, observed from outside (`13` §7.1, §11.1).
 */

/** What the page reports back: raw facts, judged by the pure functions below. */
export interface ProbeReading {
  /** One entry per instance-matrix buffer seen: how many instances in its latest upload are live. */
  readonly matrixBuffers: readonly {
    readonly id: number;
    readonly floats: number;
    readonly live: number;
  }[];
  /** Draw calls and triangles of the last completed frame. */
  readonly lastFrame: { readonly calls: number; readonly triangles: number };
  /** The most draw calls any completed frame issued. */
  readonly maxCalls: number;
  /** The most triangles any completed frame drew. */
  readonly maxTriangles: number;
  /** Completed frames seen; proves the renderer is drawing. */
  readonly frames: number;
}

/**
 * The number of mesh-kinds (lanes) a reading shows drawn: distinct matrix-buffer lengths with a
 * live instance. A lane's near and far LOD buffers share one length and count once.
 */
export function kindsDrawn(reading: Pick<ProbeReading, "matrixBuffers">): number {
  const lanes = new Set<number>();
  for (const buffer of reading.matrixBuffers) if (buffer.live > 0) lanes.add(buffer.floats);
  return lanes.size;
}

/** Live instances across the matrix buffers whose upload is `floats` long (one class of lane). */
export function liveInstances(
  reading: Pick<ProbeReading, "matrixBuffers">,
  floats: number,
): number {
  let live = 0;
  for (const buffer of reading.matrixBuffers) if (buffer.floats === floats) live += buffer.live;
  return live;
}

/** Installed before any page script. `matrixFloats` are the float lengths of the matrix buffers. */
export function installProbe(args: {
  seed: number;
  matrixFloats: readonly number[];
  /** Buffer lengths whose latest upload is kept whole, for positions (the player and one enemy class). */
  positionFloats: readonly number[];
}): void {
  const realGetRandomValues = Crypto.prototype.getRandomValues;
  Crypto.prototype.getRandomValues = function getRandomValues<T extends ArrayBufferView | null>(
    this: Crypto,
    array: T,
  ): T {
    if (array instanceof Uint32Array && array.length === 1) {
      array[0] = args.seed;
      return array;
    }
    return realGetRandomValues.call(this, array as never) as T;
  } as typeof Crypto.prototype.getRandomValues;

  const state = {
    buffers: [] as Array<{
      id: number;
      floats: number;
      live: number;
      data: Float32Array | null;
      raf: number;
    }>,
    raf: 0,
    calls: 0,
    triangles: 0,
    lastCalls: 0,
    lastTriangles: 0,
    maxCalls: 0,
    maxTriangles: 0,
    frames: 0,
  };
  (window as unknown as { __p15Probe: typeof state }).__p15Probe = state;
  const proto = WebGL2RenderingContext.prototype;

  const ARRAY_BUFFER = 0x8892;
  const TRIANGLES = 4;
  const ids = new WeakMap<object, number>();
  let bound: object | null = null;
  const realBind = proto.bindBuffer as (target: number, buffer: WebGLBuffer | null) => void;
  proto.bindBuffer = function wrappedBind(
    this: WebGL2RenderingContext,
    target: number,
    buffer: WebGLBuffer | null,
  ): void {
    if (target === ARRAY_BUFFER) bound = buffer;
    realBind.call(this, target, buffer);
  } as typeof proto.bindBuffer;

  const liveRows = (data: Float32Array): number => {
    let live = 0;
    for (let base = 0; base + 16 <= data.length; base += 16) {
      const w = data[base + 15];
      if (w !== 0 && w !== 1) return -1; // not a matrix buffer
      if (w === 1) live += 1;
    }
    return live;
  };

  for (const name of ["bufferData", "bufferSubData"] as const) {
    const original = proto[name] as (...a: unknown[]) => void;
    (proto as unknown as Record<string, unknown>)[name] = function wrapped(
      this: WebGL2RenderingContext,
      ...a: unknown[]
    ): void {
      const data = a.find((value) => value instanceof Float32Array) as Float32Array | undefined;
      if (
        data !== undefined &&
        a[0] === ARRAY_BUFFER &&
        bound !== null &&
        args.matrixFloats.includes(data.length)
      ) {
        const live = liveRows(data);
        if (live >= 0) {
          let id = ids.get(bound);
          if (id === undefined) {
            id = state.buffers.length;
            ids.set(bound, id);
            state.buffers.push({ id, floats: data.length, live, data: null, raf: state.raf });
          }
          const entry = state.buffers[id]!;
          entry.live = live;
          entry.raf = state.raf;
          if (args.positionFloats.includes(data.length)) entry.data = Float32Array.from(data);
        }
      }
      original.apply(this, a);
    };
  }

  const trianglesOf = (mode: number, count: number, instances: number): number =>
    mode === TRIANGLES ? (count / 3) * instances : 0;
  const countDraw = (name: string, triangles: (a: number[]) => number): void => {
    const original = (proto as unknown as Record<string, (...a: unknown[]) => void>)[name];
    if (original === undefined) return;
    (proto as unknown as Record<string, unknown>)[name] = function wrapped(
      this: WebGL2RenderingContext,
      ...a: unknown[]
    ): void {
      state.calls += 1;
      state.triangles += triangles(a as number[]);
      original.apply(this, a);
    };
  };
  // (mode, count, type, offset, instanceCount) and (mode, first, count, instanceCount).
  countDraw("drawElements", (a) => trianglesOf(a[0]!, a[1]!, 1));
  countDraw("drawElementsInstanced", (a) => trianglesOf(a[0]!, a[1]!, a[4]!));
  countDraw("drawRangeElements", (a) => trianglesOf(a[0]!, a[3]!, 1));
  countDraw("drawArrays", (a) => trianglesOf(a[0]!, a[2]!, 1));
  countDraw("drawArraysInstanced", (a) => trianglesOf(a[0]!, a[2]!, a[3]!));

  // A frame is what is drawn between two animation-frame callbacks.
  const realRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
    realRaf((time: number) => {
      state.raf += 1;
      if (state.calls > 0) {
        state.lastCalls = state.calls;
        state.lastTriangles = state.triangles;
        state.maxCalls = Math.max(state.maxCalls, state.calls);
        state.maxTriangles = Math.max(state.maxTriangles, state.triangles);
        state.frames += 1;
      }
      state.calls = 0;
      state.triangles = 0;
      callback(time);
    });
}

/** Read the probe from the page. */
export async function readProbe(page: {
  evaluate: <R>(fn: () => R) => Promise<R>;
}): Promise<ProbeReading> {
  return page.evaluate(() => {
    const s = (
      window as unknown as {
        __p15Probe: {
          buffers: Array<{
            id: number;
            floats: number;
            live: number;
            data: Float32Array | null;
            raf: number;
          }>;
          raf: number;
          lastCalls: number;
          lastTriangles: number;
          maxCalls: number;
          maxTriangles: number;
          frames: number;
        };
      }
    ).__p15Probe;
    return {
      matrixBuffers: s.buffers.map((b) => ({
        id: b.id,
        floats: b.floats,
        live: s.raf - b.raf <= 3 ? b.live : 0,
      })),
      lastFrame: { calls: s.lastCalls, triangles: s.lastTriangles },
      maxCalls: s.maxCalls,
      maxTriangles: s.maxTriangles,
      frames: s.frames,
    };
  });
}

/** A point on the ground plane, metres. */
export interface Point {
  readonly x: number;
  readonly z: number;
}

/**
 * Where the renderer was last told to draw the player (the one-instance buffer), the demons
 * (every live row of the buffers `enemyFloats` long) and — when `orbFloats` names the orb
 * buffer too — the orbs and heal globes (the orb-class buffer's live rows). Positions are the
 * translation, elements 12 and 14 of a column-major matrix.
 */
export function probePositions(args: { floats: number; orbs: number | null }): {
  player: Point | null;
  enemies: Point[];
  orbs?: Point[];
} {
  const s = (
    window as unknown as {
      __p15Probe: {
        buffers: Array<{ floats: number; data: Float32Array | null; raf: number }>;
        raf: number;
      };
    }
  ).__p15Probe;
  let player: { x: number; z: number } | null = null;
  const enemies: { x: number; z: number }[] = [];
  const orbs: { x: number; z: number }[] = [];
  for (const buffer of s.buffers) {
    const data = buffer.data;
    if (data === null || s.raf - buffer.raf > 3) continue;
    for (let base = 0; base + 16 <= data.length; base += 16) {
      if (data[base + 15] !== 1) continue;
      const point = { x: data[base + 12]!, z: data[base + 14]! };
      if (buffer.floats === 16) player = point;
      else if (buffer.floats === args.floats) enemies.push(point);
      else if (args.orbs !== null && buffer.floats === args.orbs) orbs.push(point);
    }
  }
  return args.orbs === null ? { player, enemies } : { player, enemies, orbs };
}

export async function readPositions(
  page: { evaluate: <R, A>(fn: (a: A) => R, arg: A) => Promise<R> },
  enemyFloats: number,
  orbFloats?: number,
): Promise<{ player: Point | null; enemies: Point[]; orbs?: Point[] }> {
  return page.evaluate(probePositions, { floats: enemyFloats, orbs: orbFloats ?? null });
}
