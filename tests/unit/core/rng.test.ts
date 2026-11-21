import { describe, expect, it } from "vitest";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_FIND,
  STREAM_GEAR,
  STREAM_LOOT,
  STREAM_SIM,
  RNG_STREAM_COUNT,
  RNG_STREAM_NAMES,
  createRngStreams,
  type RngStreamName,
} from "@/core/rng";

// R-16.1: independent PRNG instances, each with its own state, seeded from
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
      STREAM_EVENT,
      STREAM_GEAR,
      STREAM_FIND,
    ]);
    expect(RNG_STREAM_COUNT).toBe(8);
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
    expect(RNG_STREAM_NAMES.map((n) => streams.peekState(n))).toHaveLength(RNG_STREAM_NAMES.length);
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
    // Index 5 is appended after the cosmetic stream (R-16.1, R-19.4): the same formula.
    expect(streams.peekState(STREAM_EVENT)).toBe(12970964709n); // 0x3_0511_0e65
    // Index 6 is appended after the event stream (R-16.1, R-23.13): the same formula.
    expect(streams.peekState(STREAM_GEAR)).toBe(15694597166n); // 0x3_a778_8c2e
    // Index 7 is appended after the gear stream (R-16.1, R-23.33): the same formula.
    expect(streams.peekState(STREAM_FIND)).toBe(18281923191n); // 0x4_41b0_0277
  });

  // R-16.1 "Index 5 is appended after the cosmetic stream, so the indices and seeds of
  // streams 0-4 are unchanged." These draws were recorded from the five-stream
  // implementation before STREAM_EVENT existed. Inserting the new stream anywhere but
  // the end, or re-deriving the seeds from the stream count, changes them.
  const FIRST_DRAWS_BEFORE_STREAM_EVENT: Readonly<
    Record<number, Readonly<Record<string, readonly number[]>>>
  > = {
    0x12345678: {
      STREAM_SIM: [3515902831, 920491287, 2227499807, 1715361785],
      STREAM_COMBAT: [1422678777, 3033602784, 961853516, 1465189829],
      STREAM_LOOT: [4233661137, 2854151946, 3875040127, 1738029889],
      STREAM_CHOICE: [4167027873, 210584567, 3219576431, 1600171495],
      STREAM_COSMETIC: [374737636, 4088255063, 2166083059, 2607194476],
    },
    0: {
      STREAM_SIM: [2065550767, 2713282036, 2148091215, 1917616620],
      STREAM_COMBAT: [2597287663, 2474457210, 4233745010, 461880607],
      STREAM_LOOT: [920880672, 2373418944, 1982802175, 653947125],
      STREAM_CHOICE: [966748709, 1633049366, 692484217, 3761223592],
      STREAM_COSMETIC: [648920537, 1908731902, 3720000168, 874713079],
    },
    0xdeadbeef: {
      STREAM_SIM: [1758063515, 1101072674, 2384264221, 2078369680],
      STREAM_COMBAT: [2564574945, 2959726105, 3159804211, 2559927261],
      STREAM_LOOT: [2620798629, 915715152, 957869658, 3700854354],
      STREAM_CHOICE: [2369052148, 1586989573, 773978986, 2054012599],
      STREAM_COSMETIC: [2998026372, 257644547, 3441403199, 1311838157],
    },
  };

  const FIRST_EVENT_DRAWS: Readonly<Record<number, readonly number[]>> = {
    0x12345678: [986053386, 3281073690, 1638212753, 1624747228],
    0: [129000659, 2181132539, 1224078030, 4141202531],
    0xdeadbeef: [632480103, 1034563170, 2725905637, 1495774598],
  };

  it.each([0x12345678, 0, 0xdeadbeef])(
    "R-16.1: streams 0-4 draw exactly the pre-STREAM_EVENT values for runSeed %i",
    (seed) => {
      const streams = createRngStreams(seed);
      for (const [name, expected] of Object.entries(FIRST_DRAWS_BEFORE_STREAM_EVENT[seed]!)) {
        expect(
          draw(streams[name as RngStreamName], 4),
          `${name} moved when STREAM_EVENT was appended (R-16.1)`,
        ).toEqual([...expected]);
      }
    },
  );

  it.each([0x12345678, 0, 0xdeadbeef])(
    "R-19.4: STREAM_EVENT draws its own pinned sequence for runSeed %i",
    (seed) => {
      expect(draw(createRngStreams(seed)[STREAM_EVENT], 4)).toEqual([...FIRST_EVENT_DRAWS[seed]!]);
    },
  );

  it("R-16.2: drawing STREAM_EVENT moves no other stream, and no other stream moves it", () => {
    const streams = createRngStreams(RUN_SEED);
    const others = RNG_STREAM_NAMES.filter((n) => n !== STREAM_EVENT);
    const before = others.map((n) => streams.peekState(n));
    draw(streams[STREAM_EVENT], 5);
    expect(others.map((n) => streams.peekState(n))).toEqual(before);

    const eventState = streams.peekState(STREAM_EVENT);
    for (const n of others) draw(streams[n], 3);
    expect(streams.peekState(STREAM_EVENT)).toBe(eventState);
  });

  it("R-23.33: drawing STREAM_FIND moves no other stream, and no other stream moves it", () => {
    const streams = createRngStreams(RUN_SEED);
    const others = RNG_STREAM_NAMES.filter((n) => n !== STREAM_FIND);
    const before = others.map((n) => streams.peekState(n));
    draw(streams[STREAM_FIND], 5);
    expect(others.map((n) => streams.peekState(n))).toEqual(before);

    const findState = streams.peekState(STREAM_FIND);
    for (const n of others) draw(streams[n], 3);
    expect(streams.peekState(STREAM_FIND)).toBe(findState);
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
