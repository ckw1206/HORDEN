/**
 * `R-11.25` — the challenge drop gate for Brutal: the Normal mid build with and without it, paired
 * by seed over seeds 1 to 40 (`DECISIONS.md` D-569). The shared bounds and runs are in
 * `tests/harness/difficulty-calibration.ts`.
 */

import { describe } from "vitest";

import { challengeTest } from "../harness/difficulty-calibration";

describe("R-11.25 difficulty calibration, Brutal (bot, the Emberling, seeds 1-40)", () => {
  challengeTest("brutal");
});
