/**
 * `tests/determinism/lab-recording` — the reproducibility half of the M2 feel-lab
 * evidence (`15` §11.5's "JSON half … tape id, seed, `14` checkpoint hashes";
 * `14` §15.5; `14` Deferred item 3's every-60-ticks default).
 *
 * **What this proves.** Each committed `tests/fixtures/evidence/M2-<lab>-lab.json`
 * records a `tapeId`, a `seed` and the `R-16.5` state hash at every checkpoint.
 * This test **rebuilds the lab world from the recorded tape**, replays it, and
 * asserts the recomputed hash at each recorded tick **equals** the recorded value.
 * A recording nobody re-derives is decoration; this is the re-derivation.
 *
 * **Non-vacuity.** The equality is over *hashes*, and the controls below show the
 * check can fail: a mutated recorded hash must disagree, and a world built from a
 * different seed must hash differently. `14` §6: a check whose result is the same
 * under both hypotheses is not evidence.
 *
 * **Determinism (`14` §3).** The replay reads the committed fixture and the
 * committed tape; nothing here touches a wall clock or an unseeded RNG. The final
 * case asserts two runs from one tape produce byte-identical recordings — the same
 * condition `15` §3.1 applies to the milestone's own evidence.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordLabRun, type LabRecording } from "@/app/dev";
import type { LabTape } from "@/app/dev";

/** The two M2 labs whose evidence this file re-derives. */
const LABS = ["damage", "status"] as const;
type Lab = (typeof LABS)[number];

/** Load and parse a committed JSON file; the read is the evidence, not a claim. */
function readJson<T>(url: URL): T {
  return JSON.parse(readFileSync(fileURLToPath(url), "utf8")) as T;
}

/** The committed tape a lab's recording names (`tests/fixtures/replays/`). */
function tapeUrl(lab: Lab): URL {
  return new URL(`../fixtures/replays/M2-${lab}-lab.tape.json`, import.meta.url);
}

/** The committed recording (`FEEL_EVIDENCE_DIR=tests/fixtures/evidence pnpm feel --lab <lab>` regenerates it). */
function evidenceUrl(lab: Lab): URL {
  return new URL(`../fixtures/evidence/M2-${lab}-lab.json`, import.meta.url);
}

describe("M2 lab recording — the committed JSON re-derives from its own tape", () => {
  for (const lab of LABS) {
    it(`${lab}: every recorded checkpoint hash re-derives from the recorded tape`, () => {
      const tape = readJson<LabTape>(tapeUrl(lab));
      // `RECORD_LABS=1` re-makes the evidence from the committed tape, keeping its provenance and
      // appending `RECORD_LABS_NOTE`, the reason the digests moved; run it on linux/amd64.
      const note = process.env["RECORD_LABS_NOTE"];
      if (process.env["RECORD_LABS"] === "1" && note !== undefined && note.length > 0) {
        const prior = readJson<LabRecording>(evidenceUrl(lab)).revisionNote ?? "";
        const fresh = recordLabRun(lab, tape, `${prior} ${note}`.trim());
        writeFileSync(fileURLToPath(evidenceUrl(lab)), `${JSON.stringify(fresh, null, 2)}\n`);
      }
      const recorded = readJson<LabRecording>(evidenceUrl(lab));

      // The JSON names a real committed tape; the id must resolve to that file.
      expect(recorded.tapeId).toBe(tape.tapeId);
      expect(recorded.seed).toBe(tape.runSeed);
      expect(recorded.contentVersion).toBe(tape.contentVersion);
      // The tape fixture itself must name the file it lives in, so the recorded
      // id points at the fixture that exists, not at a stale name.
      expect(tape.tapeId).toBe(`M2-${lab}-lab`);

      const replayed = recordLabRun(lab, tape);

      // The recording must have real checkpoints: tick 0 plus at least one
      // 60-tick boundary (`14` Deferred item 3).
      expect(recorded.checkpoints.length).toBeGreaterThan(1);
      expect(recorded.checkpoints[0]!.tick).toBe(0);
      expect(recorded.checkpoints[1]!.tick).toBe(recorded.checkpointIntervalTicks);

      // The re-derivation: same tape, same checkpoint ticks, same hashes.
      expect(replayed.checkpoints).toEqual(recorded.checkpoints);
    });
  }

  it("two runs from one tape produce identical recordings (15 §3.1 determinism)", () => {
    for (const lab of LABS) {
      const first = recordLabRun(lab);
      const second = recordLabRun(lab);
      expect(second).toEqual(first);
      // Compare the serialised form too, so a key-order or formatting drift is a
      // failure and not just a structural-equality pass.
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    }
  });

  it("the hash check is non-vacuous: a mutated recorded hash disagrees (14 §6)", () => {
    const lab: Lab = "damage";
    const tape = readJson<LabTape>(tapeUrl(lab));
    const recorded = readJson<LabRecording>(evidenceUrl(lab));
    const replayed = recordLabRun(lab, tape);

    // Flip one hex digit of the middle checkpoint's recorded hash — the state the
    // test claims to check. If the assertion still passed, it tested nothing.
    const mutated: LabRecording = {
      ...recorded,
      checkpoints: recorded.checkpoints.map((cp, i) =>
        i === 1 ? { tick: cp.tick, hash: `0x${"0".repeat(15)}1` } : cp,
      ),
    };
    expect(mutated.checkpoints).not.toEqual(recorded.checkpoints);
    expect(mutated.checkpoints).not.toEqual(replayed.checkpoints);
  });

  it("the hash check is non-vacuous: a different seed builds a different world (14 §6)", () => {
    const lab: Lab = "damage";
    const tape = readJson<LabTape>(tapeUrl(lab));
    const recorded = readJson<LabRecording>(evidenceUrl(lab));
    const otherSeed: LabTape = { ...tape, runSeed: tape.runSeed ^ 0xffff };

    const replayedOther = recordLabRun(lab, otherSeed);
    // R-16.8/R-16.1: the seed is folded into the hash, so a different seed must
    // produce a different tick-0 hash. A check insensitive to this is vacuous.
    expect(replayedOther.checkpoints[0]!.hash).not.toBe(recorded.checkpoints[0]!.hash);
  });

  // `revisionNote` is provenance: it records *why* these digests differ from the
  // ones committed before them. A regeneration run without `--revision-note`
  // could write `null` over a note sitting on disk.
  //
  // This asserts the committed evidence still CARRIES a note, so a silent deletion
  // shows up as a failure rather than as an unexplained digest change. It cannot
  // assert the generator's preserve-or-refuse logic directly (`tools/feel-lab.mjs`
  // is a Node script outside the Vitest graph); what it can do is fail loudly if the
  // committed artifact loses its provenance, which is the outcome that matters.
  it("the committed evidence carries its revision provenance (M7 re-review N4)", () => {
    for (const lab of ["damage", "status"] as const) {
      const recorded = readJson<LabRecording>(evidenceUrl(lab));
      expect(
        recorded.revisionNote,
        `${lab}: revisionNote is null/absent — a regeneration dropped the provenance ` +
          `explaining why these digests moved. Regenerate with --revision-note "<why>".`,
      ).toBeTruthy();
      // A note that does not say why is not provenance. This is a weak but real
      // guard against a placeholder being pasted in to satisfy the assertion above.
      expect(recorded.revisionNote!.length).toBeGreaterThan(80);
      expect(recorded.revisionNote!.toLowerCase()).toContain("revised by");
    }
  });
});
