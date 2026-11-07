import { getHeapStatistics } from "node:v8";

/** Cumulative bytes allocated: Node reports it, the bundled type does not list it. */
const allocatedBytes = (): number =>
  (getHeapStatistics() as unknown as { total_allocated_bytes: number }).total_allocated_bytes;

/**
 * Bytes V8 allocated while `fn` ran `iterations` times, the least over `batches` batches.
 *
 * `total_allocated_bytes` counts every allocation, live or garbage, so a call that builds
 * an object or array each time shows up as bytes per call; taking the least batch drops
 * the noise of the test runner. A warm-up of four batches runs first so the optimising compiler has run: unoptimised
 * code boxes every double it passes or returns.
 * Allocation-free code measures a few bytes per call; one small array per call measures 50 or more.
 */
export function minAllocatedBytesPerCall(
  fn: () => void,
  iterations: number,
  batches: number = 5,
): number {
  for (let i = 0; i < iterations * 4; i += 1) fn();
  let least = Number.POSITIVE_INFINITY;
  for (let b = 0; b < batches; b += 1) {
    const before = allocatedBytes();
    for (let i = 0; i < iterations; i += 1) fn();
    least = Math.min(least, allocatedBytes() - before);
  }
  return least / iterations;
}
