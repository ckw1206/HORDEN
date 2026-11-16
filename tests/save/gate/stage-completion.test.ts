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
 * The stage id is pinned here to the string §2.5 names: the MVP's single
 * campaign stage is the shipped map record, whose own `id` the save layer
 * references (`MAP_DEF`, `content/maps/verdant_wilds`). Naming the literal in
 * the gate is the point — it fails the moment the settle writes any other key,
 * which is the only way a save comes to hold a completion that the §6.6
 * content pass has no record to keep. `firstCompletedAt` is asserted ABSENT:
 * it is optional in §2.5, and the settle that writes the entry is a pure,
 * clock-free transform (§6.3).
 *
 * CONTROLS (`AGENTS.md` §6 — both directions, the drive proven honest):
 * - A death (non-victory) settle leaves D5 empty and the counter at the set's
 *   count — the victory clause (a) is the only writer, and a green control
 *   shows a red victory test names the victory path, not the harness.
 * - The same `abandoned` payload form is a second non-victory control
 *   (`abandoned` counts as a run, 05 §6 / R-15.1).
 * - A Survival `victory` is a third control: clause (a) is a Classic-mode rule,
 *   so the same outcome word in the other mode completes nothing.
 * - A second Classic victory over an already-completed set must leave the
 *   entry's first values standing (§2.5 records the FIRST completion).
 * - In every test the OTHER fold results (bank, `lastSettledRunId`,
 *   `totalRuns`) are asserted moved BEFORE the stage assertions, so a
 *   red here is the stage half of the fold, not a drive that never ran.
 * - Both halves run twice: at the pure fold (`applySettle`) and through the
 *   service against the stored record (what a reload will read).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { MAP_DEF } from "@/content/maps/verdant_wilds";
import { parseEnvelope } from "@/services/save/envelope";
import { applySettle } from "@/services/save/settle";
import { countCompletedStages } from "@/services/save/stats";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import {
  V12_PAYLOAD,
  freshIndexedDb,
  goldenText,
  makeProfile,
  makeResult,
  plant,
  quietService,
} from "../service/env";
import type { ProfileDoc } from "@/services/save/types";
import type { SaveService } from "@/services/save/save-service";

/**
 * The canonical stage id, written as a literal so this gate pins the string
 * §2.5 names (a content-side rename that drifts from the doc fails the
 * cross-check below, and a settle writing any other key fails the arms).
 */
const STAGE_ID = "map_verdant_wilds";

/** Entries of D5 that §2.5 counts. */
function completedEntries(doc: ProfileDoc) {
  return Object.values(doc.progress.stages).filter((entry) => entry.completed === true);
}

/** The §2.5 entry the settle owns: exactly one, completed, no stamp key. */
function expectMvpCompletion(stages: ProfileDoc["progress"]["stages"]): void {
  const entry = stages[STAGE_ID];
  expect(Object.keys(stages)).toEqual([STAGE_ID]);
  expect(entry).toEqual({ completed: true });
  // The optional stamp is absent from the record entirely — not written, not
  // written as undefined (§2.5 makes it optional; §6.3 leaves the settle no
  // clock to stamp with).
  expect(entry !== undefined && "firstCompletedAt" in entry).toBe(false);
}

describe("stage completion at the fold — R-1.11 victory clause (a) into D5 (§2.5)", () => {
  it("the canonical stage id is the shipped map record's own id (§2.5)", () => {
    // The save writes the id the content record owns; this is the one place
    // the two are joined, and it fails if either side renames.
    expect(MAP_DEF.id).toBe(STAGE_ID);
  });

  it("a Classic victory settle records the canonical completed entry; the counter equals the set (§2.5, §5.4, R-15.1)", () => {
    const base = makeProfile();
    const result = makeResult({ runSeed: 777_101, mode: "classic", outcome: "victory" });

    const { doc } = applySettle(base, result);

    // The drive ran (control): every other settle result landed.
    expect(doc.lastSettledRunId).toBe(777_101);
    expect(doc.currency.essenceBalance).toBe(base.currency.essenceBalance + result.essenceEarned);
    expect(doc.statistics.totalRuns).toBe(base.statistics.totalRuns + 1);

    // The rule under test (§2.5): the first Classic victory populates exactly
    // one entry, keyed by the canonical id, set to completed. The expected
    // count 1 can never equal the unpopulated set's count 0.
    expectMvpCompletion(doc.progress.stages);
    expect(completedEntries(doc).length).toBe(1);
    // §5.4: the counter is derived FROM the set (never the reverse).
    expect(doc.statistics.stagesCompleted).toBe(countCompletedStages(doc.progress.stages));
    expect(doc.statistics.stagesCompleted).toBe(1);
  });

  it("a second Classic victory keeps the entry's first values (§2.5: the FIRST completion)", () => {
    const first = { completed: true, firstCompletedAt: 1_700_000_000_000 };
    const base = makeProfile({ stages: { [STAGE_ID]: first } });

    const { doc } = applySettle(
      base,
      makeResult({ runSeed: 777_104, mode: "classic", outcome: "victory" }),
    );

    expect(doc.lastSettledRunId).toBe(777_104); // the drive ran
    expect(doc.progress.stages).toEqual({ [STAGE_ID]: first });
    expect(doc.statistics.stagesCompleted).toBe(1);
  });

  it("a Survival victory records no stage completion — clause (a) is a Classic rule (§2.5, R-1.11(a))", () => {
    const base = makeProfile();

    const { doc } = applySettle(
      base,
      makeResult({ runSeed: 777_105, mode: "survival", outcome: "victory" }),
    );

    expect(doc.lastSettledRunId).toBe(777_105); // the drive ran
    expect(doc.progress.stages).toEqual({});
    expect(doc.statistics.stagesCompleted).toBe(0);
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
      V12_PAYLOAD.currency.essenceBalance + 40, // makeResult's tallied essenceEarned
    );
    expect(payload.statistics.totalRuns).toBe(V12_PAYLOAD.statistics.totalRuns + 1);

    // §2.5 on disk: the victory wrote the canonical entry…
    expectMvpCompletion(payload.progress.stages);
    expect(completedEntries(payload).length).toBe(1);
    // …and §5.4: the durable counter is the count of that set.
    expect(payload.statistics.stagesCompleted).toBe(countCompletedStages(payload.progress.stages));
    expect(payload.statistics.stagesCompleted).toBe(1);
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
