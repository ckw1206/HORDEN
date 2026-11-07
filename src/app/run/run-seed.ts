/**
 * `app/run/run-seed` — the run seed's source (R-1.2). L6.
 *
 * R-1.2: a run owns one `runSeed` (uint32) generated from the session RNG at run start.
 * The session RNG lives here, at the app layer, and is the platform's cryptographic source
 * rather than `Math.random`, so two runs started in the same millisecond differ. The sim
 * only ever receives the resulting integer (R-16.1, R-16.3).
 */

/** The platform's random source, narrowed to what the seed needs. */
export interface SeedSource {
  getRandomValues(array: Uint32Array): Uint32Array;
}

/** A fresh u32 run seed from `source` (the browser's `crypto` by default). */
export function newRunSeed(source: SeedSource = globalThis.crypto): number {
  const out = new Uint32Array(1);
  source.getRandomValues(out);
  return out[0]!;
}
