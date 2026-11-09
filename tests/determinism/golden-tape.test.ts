/**
 * `tests/determinism/golden-tape` — the golden-tape generator and its
 * reproducibility check (`14-testing.md` §6.5's golden-hash policy).
 *
 * The committed `tests/fixtures/replays/golden.bin` **is the format lock**
 * (`02` Deferred item 5, `14` Deferred item 2; `15-roadmap.md` §5): the
 * first committed tape fixes the struct-packed binary layout
 * `tests/determinism/replay-harness` encodes. This file is how it was produced,
 * and it asserts the production is still byte-identical — so the fixture cannot
 * drift from the format, and regenerating it is a deliberate act, never a
 * side effect of running the suite.
 *
 * To regenerate after a *rule* change (`14` §6 — never to make a red replay
 * test green): run `WRITE_GOLDEN=1 pnpm exec vitest run tests/determinism/golden-tape.test.ts`,
 * then commit the new bytes with the rule change in the same commit. Record it on
 * the pinned CI engine (Linux x64, Node from `.nvmrc`): `sin`/`cos`/`atan2` differ in
 * the last bit across CPU architectures, and the hash is exact only there (R-16.6). Reads no
 * wall clock and no unseeded randomness (`14` §3 binding rules): the tape and
 * the seed are literals in `replay-harness`.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildGoldenFixture, encodeReplayFixture } from "./replay-harness";

const GOLDEN_PATH = fileURLToPath(new URL("../fixtures/replays/golden.bin", import.meta.url));

describe("determinism/golden-tape", () => {
  it("the committed golden.bin is byte-identical to a fresh build (format lock is stable)", () => {
    const fresh = encodeReplayFixture(buildGoldenFixture());
    if (process.env["WRITE_GOLDEN"] === "1") {
      writeFileSync(GOLDEN_PATH, fresh);
    }
    const committed = new Uint8Array(readFileSync(GOLDEN_PATH));
    expect(committed).toEqual(fresh);
  });
});
