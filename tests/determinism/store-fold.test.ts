/**
 * `tests/determinism/store-fold` — the `R-16.5` step 2 clause, made
 * load-bearing for the M1 determinism gate (`14-testing.md` §6, "the
 * hash-mutation test ... run in stage 3"). Lived in the hash unit suite before,
 * where it could not hold the gate; this file puts it in the determinism stage,
 * where the gate actually runs.
 *
 * **The defect this file closes.** M1 registers no gameplay systems and spawns
 * no entities, so the golden world was empty and the store fold — most of
 * `R-16.5` — was not exercised at all: deleting the fold left
 * `pnpm run test:determinism` green. Every assertion here drives a world that
 * really has entities in real `SoAStore`s, so the fold is required to produce
 * the hash. The mutation test is the general one: change one `=hashed` field and
 * the hash must change.
 *
 * **Task 28 update.** The seeded `Health` rows now go through the world's **own**
 * `HealthStore` (task 28 moved the M2 combat stores into `world.stores.byName`),
 * and the `HealthSystem` regen pass mutates them as the replay steps — so the
 * fold is exercised by a real system write, not a static fixture. `Lifetime` is
 * still installed as a plain `SoAStore` (it is not an M2 store), which keeps the
 * fold exercised over a second store.
 *
 * Determinism (`14` §3): the seed is a literal, the tape is a committed fixture,
 * no clock or unseeded RNG is read.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  loadReplayFixture,
  replayTape,
  DEFAULT_STORE_SEED,
  withStoreField,
  type ReplayFixture,
} from "./replay-harness";

const GOLDEN_TAPE = new URL("../fixtures/replays/golden.bin", import.meta.url);

/** Read the committed golden tape. No clock, no unseeded randomness. */
function goldenFixture(): ReplayFixture {
  return loadReplayFixture(new Uint8Array(readFileSync(fileURLToPath(GOLDEN_TAPE))));
}

describe("determinism gate — the R-16.5 step 2 component-store fold (14 §6)", () => {
  it("a world with entities in real stores hashes differently from an empty world", () => {
    const fixture = goldenFixture();

    const seeded = replayTape(fixture);
    // `null` seed leaves the world's stores empty of rows (the world still owns
    // its constructed `Health`/`Projectile`/`StatusEffects` stores, task 28, but
    // no entity carries a record): the hash then covers only tick/run-state/RNG.
    // If the fold were deleted, these two would collapse to the same value.
    const empty = replayTape(fixture, { seed: null });

    expect(seeded.hash).not.toBe(empty.hash);
    // Same ticks, same inputs — the ONLY difference is the component stores.
    expect(seeded.ticks).toBe(empty.ticks);
  });

  it("the store fold is load-bearing: one changed =hashed field changes the hash", () => {
    const fixture = goldenFixture();

    const runA = replayTape(fixture);
    // Mutate exactly one `=hashed` field of one entity (02 §7.4.1: Health.health).
    // Everything else — tick, inputs, RNG, progression — is identical. If the
    // store fold did not run, this hash would equal runA and the mutation would
    // go undetected.
    const mutated = replayTape(fixture, {
      seed: withStoreField(DEFAULT_STORE_SEED, "Health", 1, "health", 99),
    });

    expect(mutated.hash).not.toBe(runA.hash);
    expect(mutated.ticks).toBe(runA.ticks);
  });

  it("removing one seeded entity from a store changes the hash", () => {
    const fixture = goldenFixture();

    const runA = replayTape(fixture);
    const fewer = replayTape(fixture, {
      seed: {
        stores: DEFAULT_STORE_SEED.stores.map((s) =>
          s.store === "Health" ? { ...s, rows: s.rows.slice(0, 1) } : s,
        ),
      },
    });

    expect(fewer.hash).not.toBe(runA.hash);
  });

  it("two replays of the seeded world hash identically (determinism holds with a non-empty world)", () => {
    const fixture = goldenFixture();
    // A non-empty world must still be deterministic across runs: this is the
    // gate's own assertion, re-run over the store fold.
    expect(replayTape(fixture).hash).toBe(replayTape(fixture).hash);
  });

  it("the committed golden tape's expectedHash encodes the store fold", () => {
    const fixture = goldenFixture();
    // The golden tape is committed. Its recorded hash was produced with the
    // stores seeded, so a replay that skipped the fold could not reproduce it.
    // This is the second, independent way the gate catches the deleted fold.
    const seeded = replayTape(fixture);
    const empty = replayTape(fixture, { seed: null });

    expect(seeded.hash).toBe(fixture.header.expectedHash);
    expect(empty.hash).not.toBe(fixture.header.expectedHash);
  });
});
