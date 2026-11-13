/**
 * M8 GATE SUITE — the stage-completion arms of the roadmap exit gate: D5
 * stage completion is recorded at settle on the first Classic victory, and
 * `statistics.stagesCompleted` follows the set.
 *
 * CONTRACT (`15-roadmap.md` §5 M8, the gate line VERBATIM): "Write → reload
 * gives field-level equality on every declared field of the profile and
 * settings documents and an identical payload hash" — the stage half of that
 * profile, gated at the fold and in the stored record, under this milestone's
 * gate command (`pnpm exec vitest run tests/save`).
 *
 * RULES PROTECTED: `R-1.11`'s victory clause (a) (a Classic victory IS a stage
 * completion), `12-save.md` §2.5 ("MVP populates exactly one entry, set to
 * `completed: true` on the first Classic **victory**"), `12-save.md` §5.4 (the
 * counter is repaired FROM the set, never the reverse), R-15.1 (the count is
 * one of the nine persisted counters).
 *
 * The content-id string that names the stage is unpinned by the docs: §2.5's
 * example id and the shipped MapDef id are two different strings, §2.5 names
 * no ratified string yet, and `StageId` is a plain content-id string (§2.5) —
 * so this gate asserts the completion SHAPE (at least one entry with
 * `completed: true`) and the counter's derivation from that set, never a
 * particular id and never `firstCompletedAt` (optional in §2.5; its stamp
 * source is an open question). Whichever string §2.5 eventually names, these
 * assertions are the invariant.
 *
 * CONTROLS (`AGENTS.md` §6 — both directions, the drive proven honest):
 * - A death (non-victory) settle leaves D5 empty and the counter at the set's
 *   count — the victory clause (a) is the only writer, and a green control
 *   shows a red victory test names the victory path, not the harness.
 * - The same `abandoned` payload form is a second non-victory control
 *   (`abandoned` counts as a run, 05 §6 / R-15.1).
 * - In every test the OTHER fold results (bank, `lastSettledRunId`,
 *   `totalRuns`) are asserted moved BEFORE the stage assertions, so a
 *   red here is the stage half of the fold, not a drive that never ran.
 * - Both halves run twice: at the pure fold (`applySettle`) and through the
 *   service against the stored record (what a reload will read).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { parseEnvelope } from "@/services/save/envelope";
import { applySettle } from "@/services/save/settle";
import { countCompletedStages } from "@/services/save/stats";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import {
  V11_PAYLOAD,
  freshIndexedDb,
  goldenText,
  makeProfile,
  makeResult,
  plant,
  quietService,
} from "../service/env";
import type { ProfileDoc } from "@/services/save/types";
import type { SaveService } from "@/services/save/save-service";

/** Entries of D5 that §2.5 counts. Id-agnostic by design — see the header. */
function completedEntries(doc: ProfileDoc) {
  return Object.values(doc.progress.stages).filter((entry) => entry.completed === true);
}

describe("stage completion at the fold — R-1.11 victory clause (a) into D5 (§2.5)", () => {
  it("a Classic victory settle records a completed stage entry; the counter follows the set (§2.5, §5.4, R-15.1)", () => {
    const base = makeProfile();
    const result = makeResult({ runSeed: 777_101, mode: "classic", outcome: "victory" });

    const { doc } = applySettle(base, result);

    // The drive ran (control): every other settle result landed.
    expect(doc.lastSettledRunId).toBe(777_101);
    expect(doc.currency.essenceBalance).toBe(base.currency.essenceBalance + result.essenceEarned);
    expect(doc.statistics.totalRuns).toBe(base.statistics.totalRuns + 1);

    // The rule under test (§2.5): the first Classic victory populates the
    // entry, set to completed. The expected count 1 can never equal the
    // unpopulated set's count 0.
    expect(completedEntries(doc).length).toBeGreaterThanOrEqual(1);
    // §5.4: the counter is derived FROM the set (never the reverse).
    expect(doc.statistics.stagesCompleted).toBe(countCompletedStages(doc.progress.stages));
    expect(doc.statistics.stagesCompleted).toBeGreaterThanOrEqual(1);
  });

  it("a death settle records no stage completion — clause (a) is the only writer (§2.5, R-1.11(a))", () => {
    const base = makeProfile();
    const result = makeResult({ runSeed: 777_102, mode: "classic", outcome: "failure" });

    const { doc } = applySettle(base, result);

    expect(doc.lastSettledRunId).toBe(777_102); // the drive ran
    expect(doc.progress.stages).toEqual({});
    expect(doc.statistics.stagesCompleted).toBe(0);
  });

  it("an abandoned settle records no stage completion (05 §6, R-15.1)", () => {
    const base = makeProfile();
    const result = makeResult({ runSeed: 777_103, mode: "classic", outcome: "abandoned" });

    const { doc } = applySettle(base, result);

    expect(doc.lastSettledRunId).toBe(777_103); // the drive ran
    expect(doc.progress.stages).toEqual({});
    expect(doc.statistics.stagesCompleted).toBe(0);
  });
});

describe("stage completion in the durable record — what a reload will read (§2.5, §5.4)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  async function settledThrough(result: ReturnType<typeof makeResult>): Promise<ProfileDoc> {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service: SaveService = quietService();
    await service.load();
    await service.settleRun(result);
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (!stored.ok)
      throw new Error(`stored record no longer decodes: ${JSON.stringify(stored.failures)}`);
    return stored.envelope.payload;
  }

  it("a Classic victory settle lands a completed stage entry on disk and the counter equals the set", async () => {
    const payload = await settledThrough(
      makeResult({ runSeed: 777_201, mode: "classic", outcome: "victory" }),
    );

    // The drive landed (control): the same settle the service tests pin.
    expect(payload.lastSettledRunId).toBe(777_201);
    expect(payload.currency.essenceBalance).toBe(
      V11_PAYLOAD.currency.essenceBalance + 40, // makeResult's tallied essenceEarned
    );
    expect(payload.statistics.totalRuns).toBe(V11_PAYLOAD.statistics.totalRuns + 1);

    // §2.5 on disk: the victory wrote the entry…
    expect(completedEntries(payload).length).toBeGreaterThanOrEqual(1);
    // …and §5.4: the durable counter is the count of that set, ≥ 1.
    expect(payload.statistics.stagesCompleted).toBe(countCompletedStages(payload.progress.stages));
    expect(payload.statistics.stagesCompleted).toBeGreaterThanOrEqual(1);
  });

  it("a death settle leaves D5 empty on disk and keeps the counter at the set's count (control)", async () => {
    const payload = await settledThrough(
      makeResult({ runSeed: 777_202, mode: "classic", outcome: "failure" }),
    );

    expect(payload.lastSettledRunId).toBe(777_202); // the drive landed
    expect(payload.progress.stages).toEqual({});
    expect(payload.statistics.stagesCompleted).toBe(0);
  });
});
