/**
 * The P3 render-counter capture: an init script, its reader and the pure functions that judge
 * what it read (`15-roadmap.md` §12 P3, `14` §15.3, `13` §7.1, §7.2, §12, §12.1).
 *
 * The shipped bundle publishes no test API (`DECISIONS.md` D-306), so everything is observed from
 * outside the page. {@link installPerfCapture} runs before any page script and wraps
 *
 * - the WebGL2 context's `drawElements*` and `drawArrays*`: a draw call is one wrapped call, and
 *   its triangles are the primitive count the arguments imply (`TRIANGLES` mode only, times the
 *   instance count), the same figures three's `renderer.info.render` reports (`13` §11.1);
 * - `bindBuffer`, `bufferData` and `bufferSubData`: the latest upload of every instance-matrix
 *   buffer, whose live rows end in a 1 (a released slot is all zeros), as the P1 and P1.5 gates
 *   read them (`./p15-probe`), so the load a frame drew is read from the same frame's uploads;
 * - `requestAnimationFrame`: a frame is the span between two animation-frame callbacks, so the
 *   draw calls issued inside one callback are one frame's, and the gap between two callbacks is
 *   that frame's time. An upload is stamped with the callback it ran inside, and a frame's row
 *   counts only the buffers stamped with the callback that issued that frame's draw calls:
 *   three.js never uploads the attributes of an object it does not draw, so a lane that stops
 *   being drawn leaves the live count instead of repeating its last upload.
 *
 * Each completed frame becomes one row of per-frame arrays holding its calls, triangles, live
 * enemy rows, live projectile rows and frame time, so a counter and the load it was drawn under
 * are always one sample ({@link bestLoadSample}).
 *
 * Draw calls and triangles are CPU-side counts and identical under software GL; frame times on
 * software GL are not evidence (`14` §15.2), so they are recorded and only asserted when the
 * owner runs the capture on target hardware ({@link evaluateTargetRows}).
 */

import { readFileSync } from "node:fs";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isSoftwareRendererName } from "@/render/scene";

/** What the init script is told: the entropy seed and the float length of each matrix buffer. */
export interface CaptureArgs {
  readonly seed: number;
  /** Float lengths of every instance-matrix buffer (one per lane class, `09` §3.1). */
  readonly matrixFloats: readonly number[];
  /** The float length of an enemy lane's matrix buffer. */
  readonly enemyFloats: number;
  /** The float length of the projectile lane's matrix buffer. */
  readonly projectileFloats: number;
}

/** Per-frame rows, parallel arrays: index `i` is one completed frame. */
export interface FrameRows {
  /** Draw calls issued during the frame. */
  readonly calls: readonly number[];
  /** Triangles those calls submitted. */
  readonly triangles: readonly number[];
  /**
   * Live enemy rows summed over the enemy-lane buffers uploaded during the animation callback
   * that issued this frame's draw calls — every enemy lane drawn that callback, whatever bucket
   * it belongs to, and nothing that merely had an earlier upload.
   */
  readonly enemyLive: readonly number[];
  /** Live projectile rows, summed the same way over the projectile lane's buffers. */
  readonly projectileLive: readonly number[];
  /** Time between this frame's animation-frame callback and the previous one, ms (0 for the first). */
  readonly frameMs: readonly number[];
}

/** One frame's counters and the load it was drawn under: the unit every assertion judges. */
export interface Sample {
  readonly index: number;
  readonly calls: number;
  readonly triangles: number;
  readonly enemyLive: number;
  readonly projectileLive: number;
}

/**
 * Installed before any page script. Everything it needs is inside this function, because
 * Playwright serialises it into the page; it must not reference module-level names.
 */
export function installPerfCapture(args: CaptureArgs): void {
  // The seed pins the run exactly as the P1 and P1.5 gates do: the run asks for one 32-bit word.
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

  const rows = {
    calls: [] as number[],
    triangles: [] as number[],
    enemyLive: [] as number[],
    projectileLive: [] as number[],
    frameMs: [] as number[],
  };
  const buffers: Array<{ floats: number; live: number; stamp: number }> = [];
  const state = { callbacks: 0, calls: 0, triangles: 0, last: -1 };
  (window as unknown as { __p3Perf: unknown }).__p3Perf = { rows, state, buffers };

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

  // Live rows of an upload that is a matrix buffer; -1 when the upload is some other float data.
  const liveRows = (data: Float32Array): number => {
    let live = 0;
    for (let base = 0; base + 16 <= data.length; base += 16) {
      const w = data[base + 15];
      if (w !== 0 && w !== 1) return -1;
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
        let live = liveRows(data);
        // An enemy lane holds more slots than `R-11.14` lets live, so an upload with every
        // slot live can never be a real crowd: it is treated as not-a-crowd and counts no
        // live rows.
        if (live === data.length / 16 && data.length === args.enemyFloats) live = 0;
        if (live >= 0) {
          let id = ids.get(bound);
          if (id === undefined) {
            id = buffers.length;
            ids.set(bound, id);
            buffers.push({ floats: data.length, live, stamp: state.callbacks });
          }
          const entry = buffers[id]!;
          entry.live = live;
          entry.stamp = state.callbacks;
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

  // A lane's live count is the sum of the latest upload of every buffer of that lane stamped
  // with the callback whose draws the row being built counts — the callback before this one,
  // because the row is built before this callback runs. The same float length in more than one
  // buffer makes several buckets of one lane, and all of them are drawn in the same callback.
  // three.js uploads nothing for an object it does not draw, so a lane that stops being drawn
  // drops out of the count from the next row on instead of repeating its last upload.
  const liveOf = (floats: number): number => {
    let live = 0;
    for (const buffer of buffers) {
      if (buffer.floats === floats && state.callbacks - buffer.stamp === 1) live += buffer.live;
    }
    return live;
  };

  const realRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
    realRaf((time: number) => {
      state.callbacks += 1;
      // The calls counted since the previous callback belong to the frame that just ended.
      if (state.calls > 0) {
        rows.calls.push(state.calls);
        rows.triangles.push(state.triangles);
        rows.enemyLive.push(liveOf(args.enemyFloats));
        rows.projectileLive.push(liveOf(args.projectileFloats));
        rows.frameMs.push(state.last < 0 ? 0 : time - state.last);
      }
      state.calls = 0;
      state.triangles = 0;
      state.last = time;
      callback(time);
    });
}

/** The page's frame rows so far. */
export async function readRows(page: {
  evaluate: <R>(fn: () => R) => Promise<R>;
}): Promise<FrameRows> {
  return page.evaluate(() => {
    const capture = (window as unknown as { __p3Perf: { rows: FrameRows } }).__p3Perf;
    return {
      calls: capture.rows.calls.slice(),
      triangles: capture.rows.triangles.slice(),
      enemyLive: capture.rows.enemyLive.slice(),
      projectileLive: capture.rows.projectileLive.slice(),
      frameMs: capture.rows.frameMs.slice(),
    };
  });
}

/** The last completed frame as a sample, cheaply (no copy of the whole table); null with no frame. */
export async function readLastSample(page: {
  evaluate: <R>(fn: () => R) => Promise<R>;
}): Promise<Sample | null> {
  return page.evaluate(() => {
    const { rows } = (window as unknown as { __p3Perf: { rows: Record<string, number[]> } })
      .__p3Perf;
    const i = rows.calls!.length - 1;
    if (i < 0) return null;
    return {
      index: i,
      calls: rows.calls![i]!,
      triangles: rows.triangles![i]!,
      enemyLive: rows.enemyLive![i]!,
      projectileLive: rows.projectileLive![i]!,
    };
  });
}

/** Sample `index` of a table. */
export function sampleAt(rows: FrameRows, index: number): Sample {
  return {
    index,
    calls: rows.calls[index]!,
    triangles: rows.triangles[index]!,
    enemyLive: rows.enemyLive[index]!,
    projectileLive: rows.projectileLive[index]!,
  };
}

/**
 * The frame drawn under the heaviest load: most live enemy rows, ties broken by the most draw
 * calls, then the earliest. Null for a table with no frame, which is what a blank page reads.
 */
export function bestLoadSample(rows: FrameRows): Sample | null {
  let best = -1;
  for (let i = 0; i < rows.calls.length; i++) {
    if (
      best < 0 ||
      rows.enemyLive[i]! > rows.enemyLive[best]! ||
      (rows.enemyLive[i]! === rows.enemyLive[best]! && rows.calls[i]! > rows.calls[best]!)
    ) {
      best = i;
    }
  }
  return best < 0 ? null : sampleAt(rows, best);
}

/** The budgets and the load one sample is judged against. */
export interface Budgets {
  /** `13` §7.1 `PERF_DRAW_CALL_BUDGET_HIGH`. */
  readonly drawCalls: number;
  /** `13` §7.2 `PERF_TRIANGLE_BUDGET_HIGH`. */
  readonly triangles: number;
}

/**
 * The reasons a sample fails the counter gate (`14` §15.3); empty when it passes. The load
 * condition and the `> 0` conditions come first: a counter under budget at an empty scene, or
 * a zero counter, passes any `<=` assertion and proves nothing.
 */
export function evaluateStressSample(
  sample: Sample | null,
  budgets: Budgets,
  requiredEnemyRows: number,
): string[] {
  if (sample === null) return ["no frame was drawn: calls > 0 fails"];
  const failures: string[] = [];
  if (sample.enemyLive < requiredEnemyRows) {
    failures.push(
      `stress load not reached: ${sample.enemyLive} live enemy rows, ${requiredEnemyRows} required`,
    );
  }
  if (!(sample.calls > 0)) failures.push("calls > 0 fails");
  if (!(sample.triangles > 0)) failures.push("triangles > 0 fails");
  if (sample.calls > budgets.drawCalls) {
    failures.push(`${sample.calls} draw calls exceed the budget of ${budgets.drawCalls}`);
  }
  if (sample.triangles > budgets.triangles) {
    failures.push(`${sample.triangles} triangles exceed the budget of ${budgets.triangles}`);
  }
  return failures;
}

const DOCS = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/design");

/** The cells of the first table row of `section` whose first cell is `label`. */
function tableRow(doc: string, section: RegExp, label: string): string[] {
  const start = doc.search(section);
  if (start < 0) throw new Error(`13-performance.md: section ${String(section)} not found`);
  for (const line of doc.slice(start).split("\n").slice(1)) {
    if (/^#{2,3} /.test(line)) break;
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells[1] === label) return cells.slice(1, -1);
  }
  throw new Error(`13-performance.md: no "${label}" row under ${String(section)}`);
}

/** The nth number in a table cell, 1-based, thousands separators removed. */
function numberIn(cell: string, nth = 1): number {
  const found = cell.match(/\d[\d,]*(?:\.\d+)?/g);
  const match = found !== null && nth <= found.length ? found[nth - 1]! : null;
  if (match === null) throw new Error(`13-performance.md: no number ${nth} in "${cell}"`);
  return Number(match.replace(/,/g, ""));
}

/**
 * The High tier's budgets, read from their definition site: the tables of `13` §7.1 and §7.2.
 * No code module declares `PERF_DRAW_CALL_BUDGET_HIGH`, so the document table is its only
 * declaration and specs read it from the table; reading it here keeps the capture free of a
 * copy of its own.
 */
export function loadBudgets(): Budgets {
  const doc = readFileSync(resolve(DOCS, "13-performance.md"), "utf8");
  return {
    drawCalls: numberIn(tableRow(doc, /^### 7\.1 /m, "High")[1]!),
    triangles: numberIn(tableRow(doc, /^### 7\.2 /m, "High")[1]!),
  };
}

/** The target rows of `13` §12 this capture asserts when run on target hardware. */
export interface TargetThresholds {
  /** A1: mean FPS at least. */
  readonly meanFpsMin: number;
  /** A2: frame-time p95 at most, ms. */
  readonly p95MsMax: number;
  /** A3: frame-time p99 at most, ms. */
  readonly p99MsMax: number;
  /** A4: a frame counts as dropped above this frame time, ms — A4's own row names it. */
  readonly droppedMs: number;
  /** A4: the share of frames over {@link droppedMs}, at most, percent. */
  readonly droppedPercentMax: number;
}

/** A1 to A4 from the table of `13` §12. */
export function loadTargetThresholds(): TargetThresholds {
  const doc = readFileSync(resolve(DOCS, "13-performance.md"), "utf8");
  const section = /^## 12\. /m;
  const cell = (id: string): string => tableRow(doc, section, id)[2]!;
  return {
    meanFpsMin: numberIn(cell("A1")),
    p95MsMax: numberIn(cell("A2")),
    p99MsMax: numberIn(cell("A3")),
    droppedPercentMax: numberIn(cell("A4")),
    // A4's row states the dropped-frame line itself — the percent first, then the frame time
    // a frame must exceed to count as dropped — so A4 is judged on its own threshold, not on
    // A3's p99 ceiling, which is a different row that happens to carry the same figure.
    droppedMs: numberIn(cell("A4"), 2),
  };
}

/**
 * The stress scene's measured window in seconds, read from the `13` §10 Duration row at run
 * time like the budgets and the A1 to A4 thresholds, so a target run holds and requires the
 * window the document defines instead of a copy of it. The warmup the same row names is
 * excluded: it precedes the measured window and nothing is judged on it.
 */
export function loadMeasuredWindowSeconds(): number {
  const doc = readFileSync(resolve(DOCS, "13-performance.md"), "utf8");
  const cell = tableRow(doc, /^## 10\. /m, "**Duration**")[1]!;
  const match = /(\d[\d,]*)\s*s measured window/.exec(cell);
  if (match === null) throw new Error(`13-performance.md: no measured window in "${cell}"`);
  return Number(match[1]!.replace(/,/g, ""));
}

/** Frame-time statistics over a window of frames. */
export interface FrameTimeSummary {
  readonly frames: number;
  readonly windowSeconds: number;
  readonly meanFps: number;
  readonly meanMs: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  /** Frames over `overMs`, as a percentage of frames. */
  readonly droppedPercent: number;
  readonly overMs: number;
}

/** Nearest-rank percentile of an ascending array. */
function percentile(sorted: readonly number[], p: number): number {
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return sorted[rank - 1]!;
}

/**
 * Summarise frame times, ignoring the first frame's zero. `overMs` is the dropped-frame line
 * (A4's own frame time above which a frame counts as dropped). Null with no frame time to read.
 */
export function summariseFrameTimes(
  frameMs: readonly number[],
  overMs: number,
): FrameTimeSummary | null {
  const times = frameMs.filter((ms) => ms > 0);
  if (times.length === 0) return null;
  const sorted = times.slice().sort((a, b) => a - b);
  const total = times.reduce((sum, ms) => sum + ms, 0);
  const meanMs = total / times.length;
  return {
    frames: times.length,
    windowSeconds: total / 1000,
    meanFps: 1000 / meanMs,
    meanMs,
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted[sorted.length - 1]!,
    droppedPercent: (100 * times.filter((ms) => ms > overMs).length) / times.length,
    overMs,
  };
}

/** One row of the target table: its verdict and the value it was judged on. */
export interface TargetRow {
  readonly id: string;
  readonly criterion: string;
  readonly threshold: string;
  readonly measured: number;
  readonly pass: boolean;
}

/** A1 to A4 against a window's summary. */
export function evaluateTargetRows(
  summary: FrameTimeSummary,
  thresholds: TargetThresholds,
): TargetRow[] {
  return [
    {
      id: "A1",
      criterion: "Mean frame rate",
      threshold: `>= ${thresholds.meanFpsMin} FPS`,
      measured: summary.meanFps,
      pass: summary.meanFps >= thresholds.meanFpsMin,
    },
    {
      id: "A2",
      criterion: "Frame-time p95",
      threshold: `<= ${thresholds.p95MsMax} ms`,
      measured: summary.p95Ms,
      pass: summary.p95Ms <= thresholds.p95MsMax,
    },
    {
      id: "A3",
      criterion: "Frame-time p99",
      threshold: `<= ${thresholds.p99MsMax} ms`,
      measured: summary.p99Ms,
      pass: summary.p99Ms <= thresholds.p99MsMax,
    },
    {
      id: "A4",
      criterion: "Dropped-frame budget",
      threshold: `<= ${thresholds.droppedPercentMax}% of frames over ${thresholds.droppedMs} ms`,
      measured: summary.droppedPercent,
      pass: summary.droppedPercent <= thresholds.droppedPercentMax,
    },
  ];
}

/** Who ran the capture: enough to read a timing against its machine. */
export interface HostFingerprint {
  readonly platform: string;
  readonly osRelease: string;
  readonly arch: string;
  readonly cpuModel: string;
  readonly cpuCount: number;
  readonly memoryGiB: number;
  readonly node: string;
  readonly browser: string;
  readonly renderer: string;
  readonly softwareGl: boolean;
}

/**
 * Whether a renderer string names a software rasteriser. The capture also refuses Windows' WARP
 * ("Microsoft Basic Render Driver"), which the renderer's own probe does not count (`14` §15.2).
 */
export function isSoftwareGl(renderer: string): boolean {
  return isSoftwareRendererName(renderer) || /microsoft basic render/i.test(renderer);
}

/** The host's fingerprint; `renderer` and `browser` come from the page. */
export function hostFingerprint(browser: string, renderer: string): HostFingerprint {
  const cores = cpus();
  return {
    platform: platform(),
    osRelease: release(),
    arch: arch(),
    cpuModel: cores[0]?.model ?? "unknown",
    cpuCount: cores.length,
    memoryGiB: Math.round((totalmem() / 2 ** 30) * 10) / 10,
    node: process.version,
    browser,
    renderer,
    softwareGl: isSoftwareGl(renderer),
  };
}

/** The unmasked WebGL renderer string, read in the page; "unavailable" with no extension. */
export function readRendererString(): string {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  if (gl === null) return "no webgl2 context";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return info === null ? "unavailable" : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
}
