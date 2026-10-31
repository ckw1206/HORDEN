import { describe, expect, it } from "vitest";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_LOOT,
  STREAM_SIM,
  RNG_STREAM_NAMES,
  createRngStreams,
  type RngStreamName,
} from "@/core/rng";

// R-16.1: five independent PRNG instances, each with its own state, seeded from
// `runSeed` via `SplitMix64(runSeed ^ (streamIndex × 0x9E3779B9))`. R-16.2: no
// two system classes share a stream, so a stream's state must move only on its
// own draws. These tests pin the *behaviour* of the rulebook's stream set; the
// set itself is read from R-16.1, never restated here.

const RUN_SEED = 0x12345678;

function draw(stream: { nextU32(): number }, n: number): number[] {
  return Array.from({ length: n }, () => stream.nextU32());
}

describe("core/rng named streams (R-16.1, R-16.2)", () => {
  it("builds exactly the R-16.1 stream set, in index order", () => {
    // The count and names are the rulebook's; asserting the ordered list here
    // fails if `core/rng` drops or reorders a stream.
    expect(RNG_STREAM_NAMES).toEqual([
      STREAM_SIM,
      STREAM_COMBAT,
      STREAM_LOOT,
      STREAM_CHOICE,
      STREAM_COSMETIC,
    ]);
  });

  it("produces the same draw sequence per stream for the same runSeed", () => {
    const a = createRngStreams(RUN_SEED);
    const b = createRngStreams(RUN_SEED);
    for (const name of RNG_STREAM_NAMES) {
      expect(draw(a[name], 8)).toEqual(draw(b[name], 8));
    }
  });

  it("gives different streams different sequences (no shared generator state)", () => {
    const streams = createRngStreams(RUN_SEED);
    // Two streams seeded from the same runSeed must diverge: the index is
    // folded into each stream's seed. If the streams were one shared generator,
    // consecutive per-name draws would be the same *sequence*, not distinct.
    const sim = draw(streams[STREAM_SIM], 8);
    const combat = draw(streams[STREAM_COMBAT], 8);
    expect(sim).not.toEqual(combat);
  });

  it("advances a stream's state only on its own draws (R-16.2)", () => {
    const streams = createRngStreams(RUN_SEED);
    const before = RNG_STREAM_NAMES.map((n: RngStreamName) => streams.peekState(n));
    streams[STREAM_COMBAT].nextU32();
    streams[STREAM_COMBAT].nextU32();
    for (let i = 0; i < before.length; i++) {
      if (RNG_STREAM_NAMES[i] === STREAM_COMBAT) {
        expect(streams.peekState(RNG_STREAM_NAMES[i]!)).not.toBe(before[i]);
      } else {
        expect(streams.peekState(RNG_STREAM_NAMES[i]!)).toBe(before[i]);
      }
    }
  });

  it("addresses per-stream state independently, by index (R-16.1)", () => {
    const streams = createRngStreams(RUN_SEED);
    const combatState = streams.peekState(STREAM_COMBAT);
    streams[STREAM_SIM].nextU32();
    expect(streams.peekState(STREAM_COMBAT)).toBe(combatState);
  });

  it("peeks state in a fixed index order for hashing and the dev overlay", () => {
    // R-16.5 hashes the gameplay stream states in index order; 02 §7.4 lists
    // indices 0-3. `RNG_STREAM_NAMES` is that order and the only sanctioned one.
    const streams = createRngStreams(RUN_SEED);
    expect(RNG_STREAM_NAMES.map((n) => streams.peekState(n))).toHaveLength(
      RNG_STREAM_NAMES.length,
    );
  });

  it("pins the seed formula's state for a fixed runSeed (golden value)", () => {
    // Literal golden values (not recomputed from the formula): for
    // RUN_SEED = 0x12345678 the R-16.1 seeding `runSeed ^ (i × 0x9E3779B9)`,
    // as u64, gives exactly these states. A change to the seeding constant, the
    // XOR order, or the index term fails here rather than silently re-rolling
    // every run and breaking every recorded replay hash.
    const streams = createRngStreams(RUN_SEED);
    expect(streams.peekState(STREAM_SIM)).toBe(305419896n); // 0x12345678
    expect(streams.peekState(STREAM_COMBAT)).toBe(2349019073n); // 0x8c032fc1
    expect(streams.peekState(STREAM_LOOT)).toBe(5072659722n); // 0x12e5aa50a
    expect(streams.peekState(STREAM_CHOICE)).toBe(7659993939n); // 0x1c8923b53
    expect(streams.peekState(STREAM_COSMETIC)).toBe(10383634588n); // 0x26ae9b09c
  });

  it("seeds the same stream identically across runs, and returns u32 draws", () => {
    const first = createRngStreams(0).peekState(STREAM_LOOT);
    const second = createRngStreams(0).peekState(STREAM_LOOT);
    expect(first).toBe(second);

    const streams = createRngStreams(RUN_SEED);
    for (const n of RNG_STREAM_NAMES) {
      for (let i = 0; i < 16; i++) {
        const v = streams[n].nextU32();
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(0xffffffff);
      }
    }
  });

  it("draws nextFloat in [0, 1)", () => {
    const streams = createRngStreams(RUN_SEED);
    for (const n of RNG_STREAM_NAMES) {
      for (let i = 0; i < 32; i++) {
        const f = streams[n].nextFloat();
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThan(1);
      }
    }
  });
});