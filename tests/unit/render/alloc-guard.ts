import { getHeapStatistics } from "node:v8";

/** Cumulative bytes allocated: Node reports it, the bundled type does not list it. */
const allocatedBytes = (): number =>
  (getHeapStatistics() as unknown as { total_allocated_bytes: number }).total_allocated_bytes;

/**
 * Batches in a row without improvement before the floor is trusted. Ten was too few on a slow,
 * loaded arm64 runner, where the compiler finishes late and the loop gave up a few percent above
 * the floor (status-layers measured 2024 against a 1900 budget). Code that allocates per call
 * still stops at once, so a real regression is as visible as before.
 */
const STALE_BATCHES = 25;

/**
 * Bytes V8 allocated per call of `fn`, the least over batches of `iterations` calls.
 *
 * `total_allocated_bytes` counts every allocation, live or garbage, so a call that builds
 * an object or array each time shows up as bytes per call. Unoptimised code boxes every double
 * it passes or returns, and when the optimising compiler runs depends on the machine's load, so
 * a fixed warm-up is not enough: batches keep running until the least so far has not improved
 * for twenty-five in a row (at most `maxBatches`). Code that allocates in every call stops improving at
 * once and keeps its bytes; code that only waited for the compiler drops to its floor first.
 * Allocation-free code measures a few bytes per call; one small array per call measures 50 or more.
 */
export function minAllocatedBytesPerCall(
  fn: () => void,
  iterations: number,
  maxBatches: number = 800,
): number {
  for (let i = 0; i < iterations * 4; i += 1) fn();
  let least = Number.POSITIVE_INFINITY;
  let stale = 0;
  for (let b = 0; b < maxBatches && stale < STALE_BATCHES; b += 1) {
    const before = allocatedBytes();
    for (let i = 0; i < iterations; i += 1) fn();
    const used = allocatedBytes() - before;
    if (used < least * 0.97) {
      least = used;
      stale = 0;
    } else {
      stale += 1;
    }
  }
  return least / iterations;
}
