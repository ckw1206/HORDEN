/**
 * `render/scene/gpu-timer` — GPU time of the frame's draw calls, from `EXT_disjoint_timer_query_webgl2`
 * (`13` §10). L4. A ring of queries: one is open around each frame's draws, and the oldest finished
 * one is read without stalling, so a result lags by a few frames. A disjoint event drops the
 * sample. Where the extension is missing (most software rasterisers, some browsers) the timer is
 * absent and `createGpuTimer` returns `null`; nothing is allocated per frame.
 */

/** The members of `EXT_disjoint_timer_query_webgl2` read here. */
interface TimerExt {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/** The members of a WebGL2 context the timer calls. */
interface TimerGl {
  readonly QUERY_RESULT: number;
  readonly QUERY_RESULT_AVAILABLE: number;
  getExtension(name: string): unknown;
  createQuery(): unknown;
  deleteQuery(query: unknown): void;
  beginQuery(target: number, query: unknown): void;
  endQuery(target: number): void;
  getQueryParameter(query: unknown, pname: number): unknown;
  getParameter(pname: number): unknown;
}

/** Ring length: frames in flight before a result is read. */
const RING = 4;

/** A running GPU timer. */
export interface GpuTimer {
  /** Open the query around the frame's draws. */
  begin(): void;
  /** Close it and collect any finished result. */
  end(): void;
  /** The last finished frame's GPU time, milliseconds; `-1` before the first. */
  readonly lastMs: number;
  /** Finished frames collected. */
  readonly samples: number;
  dispose(): void;
}

/** Build a timer on `gl`, or `null` when the extension is unavailable. */
export function createGpuTimer(gl: unknown): GpuTimer | null {
  const ctx = gl as TimerGl;
  if (typeof ctx?.getExtension !== "function") return null;
  const ext = ctx.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null;
  if (ext === null) return null;
  const queries: unknown[] = [];
  const inFlight: boolean[] = [];
  for (let i = 0; i < RING; i += 1) {
    queries.push(ctx.createQuery());
    inFlight.push(false);
  }
  let head = 0;
  let open = false;
  let oldest = 0;
  const timer = {
    lastMs: -1,
    samples: 0,
    begin(): void {
      if (open || inFlight[head]) return;
      ctx.beginQuery(ext.TIME_ELAPSED_EXT, queries[head]);
      open = true;
    },
    end(): void {
      if (open) {
        ctx.endQuery(ext.TIME_ELAPSED_EXT);
        inFlight[head] = true;
        head = (head + 1) % RING;
        open = false;
      }
      if (!inFlight[oldest]) return;
      if (ctx.getQueryParameter(queries[oldest], ctx.QUERY_RESULT_AVAILABLE) !== true) return;
      if (ctx.getParameter(ext.GPU_DISJOINT_EXT) !== true) {
        timer.lastMs = (ctx.getQueryParameter(queries[oldest], ctx.QUERY_RESULT) as number) / 1e6;
        timer.samples += 1;
      }
      inFlight[oldest] = false;
      oldest = (oldest + 1) % RING;
    },
    dispose(): void {
      for (let i = 0; i < RING; i += 1) ctx.deleteQuery(queries[i]);
    },
  };
  return timer;
}
