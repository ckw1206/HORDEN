/**
 * `R-11.25` — the difficulty calibration gate without a build: Easy, Normal and Hard, each over
 * seeds 1 to 40, and their order (`DECISIONS.md` D-569). The shared bounds and runs are in
 * `tests/harness/difficulty-calibration.ts`.
 */

import { describe } from "vitest";

import { orderTest, settingTests } from "../harness/difficulty-calibration";

describe("R-11.25 difficulty calibration, no build (bot, the Emberling, seeds 1-40)", () => {
  settingTests("none");
  orderTest("none");
});
