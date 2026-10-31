/**
 * `tests/unit/app/lab-tape-fixture` — the drift guard between the lab tapes the
 * code replays (`src/app/dev/lab-tapes.ts`) and the committed fixtures the
 * evidence JSON's `tapeId` names (`tests/fixtures/replays/M2-<lab>-lab.tape.json`).
 *
 * **Why this exists.** `15` §11.5 requires the evidence's `tapeId` to make the
 * capture reproducible, so the id must resolve to a real, committed artifact. The
 * lab replays the tape as a typed constant (the browser bundle cannot read a file
 * under `tests/`), and the same tape is committed as a data fixture. Two copies of
 * one truth is exactly the kind of drift `AGENTS.md` §3 warns about, so this test
 * fails the moment they disagree — the fixture is the id's target, and it must
 * describe the tape the code actually drives.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { labTapeFor, type LabTape } from "@/app/dev";

const LABS = ["damage", "status"] as const;

describe("lab tapes — the code's tape equals the committed fixture", () => {
  for (const lab of LABS) {
    it(`${lab}: the committed fixture is byte-for-byte the tape the lab drives`, () => {
      const url = new URL(`../../fixtures/replays/M2-${lab}-lab.tape.json`, import.meta.url);
      const committed = JSON.parse(readFileSync(fileURLToPath(url), "utf8")) as LabTape;
      expect(committed).toEqual(labTapeFor(lab));
    });
  }
});
