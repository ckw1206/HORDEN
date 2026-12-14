/**
 * R-19.14 — the Gilded Imp's boon list: the weighted pick, load-time validation, and the
 * projection's `boons` rows (the HUD chips) with their refresh and expiry.
 */
import { describe, expect, it } from "vitest";
import { IMP_BOONS, impBoonForDraw, validateImpBoons, type ImpBoonDef } from "@/content/events";
import { TICKS_PER_SECOND } from "@/core/time";
import { createUiProjection, publishUiProjection, publishUiProjectionIfDue } from "@/sim";
import { applyRunBuff, expireRunBuffs } from "@/sim/progression";
import { copyProjection } from "@/app/run/projection-copy";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

describe("R-19.14 boon list", () => {
  it("R-19.14: weights 40/30/30 in ascending id; cumulative weight >= u x 100 picks", () => {
    expect(IMP_BOONS.map((b) => [b.id, b.weight])).toEqual([
      ["imp_fury", 40],
      ["imp_gale", 30],
      ["imp_lodestone", 30],
    ]);
    expect(impBoonForDraw(0).id).toBe("imp_fury");
    expect(impBoonForDraw(0.4).id).toBe("imp_fury");
    expect(impBoonForDraw(0.400001).id).toBe("imp_gale");
    expect(impBoonForDraw(0.7).id).toBe("imp_gale");
    expect(impBoonForDraw(0.700001).id).toBe("imp_lodestone");
    expect(impBoonForDraw(0.999999).id).toBe("imp_lodestone");
  });

  it("R-19.14: the two timed boons last 180 s; the Lodestone has no buff", () => {
    expect(IMP_BOONS.map((b) => b.buff?.durationS ?? null)).toEqual([180, 180, null]);
  });

  it("R-19.14: validation names the file, field and rule", () => {
    const fury = IMP_BOONS[0]!;
    const bad: ImpBoonDef[] = [
      { ...IMP_BOONS[1]!, weight: 0 },
      { ...fury, buff: { ...fury.buff!, durationS: 0, entries: [] } },
    ];
    const issues = validateImpBoons(bad);
    expect(issues).toContain("content/events/imp-boons.ts: imp_gale.weight must be > 0 (R-19.14)");
    expect(issues).toContain(
      "content/events/imp-boons.ts: imp_fury.id must follow imp_gale in ascending order (R-19.14)",
    );
    expect(issues).toContain(
      "content/events/imp-boons.ts: imp_fury.buff.durationS must be > 0 (R-19.14)",
    );
    expect(issues).toContain(
      "content/events/imp-boons.ts: imp_fury.buff.entries must not be empty (R-19.14)",
    );
    expect(validateImpBoons([])).toEqual([
      "content/events/imp-boons.ts: the list must not be empty (R-19.14)",
    ]);
    expect(validateImpBoons(IMP_BOONS)).toEqual([]);
  });
});

describe("R-19.14 boons in the UI projection", () => {
  function sim() {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    h.step(2);
    return h;
  }

  it("R-19.14: absent with no boon; a row per active boon in ascending id with seconds left", () => {
    const h = sim();
    const world = h.sim.world;
    const ui = createUiProjection();
    publishUiProjection(h.sim, ui);
    expect(ui.boons).toBeUndefined();

    const gale = IMP_BOONS[1]!;
    const fury = IMP_BOONS[0]!;
    applyRunBuff(
      world.progression,
      gale.buff!.entries,
      gale.id,
      world.tick + 60 * TICKS_PER_SECOND,
    );
    applyRunBuff(
      world.progression,
      fury.buff!.entries,
      fury.id,
      world.tick + 180 * TICKS_PER_SECOND,
    );
    publishUiProjection(h.sim, ui);
    expect(ui.boons).toEqual([
      { id: "imp_fury", remainingS: 180, durationS: 180 },
      { id: "imp_gale", remainingS: 60, durationS: 180 },
    ]);
    // The store gets its own copy, untouched by the next publish.
    const copy = copyProjection(ui);
    expect(copy.boons).toEqual(ui.boons);
    expect(copy.boons).not.toBe(ui.boons);

    // A refresh restarts the duration and keeps one row.
    applyRunBuff(
      world.progression,
      gale.buff!.entries,
      gale.id,
      world.tick + 180 * TICKS_PER_SECOND,
    );
    publishUiProjection(h.sim, ui);
    expect(ui.boons!.map((b) => [b.id, b.remainingS])).toEqual([
      ["imp_fury", 180],
      ["imp_gale", 180],
    ]);
    expect(world.progression.modifiers.filter((m) => m.sourceId === "imp_gale")).toHaveLength(2);

    expireRunBuffs(world.progression, world.tick + 180 * TICKS_PER_SECOND);
    publishUiProjection(h.sim, ui);
    expect(ui.boons).toBeUndefined();
  });

  it("R-19.14: a boon starting is a projection edge", () => {
    const h = sim();
    const world = h.sim.world;
    const ui = createUiProjection();
    publishUiProjectionIfDue(h.sim, ui);
    expect(publishUiProjectionIfDue(h.sim, ui)).toBe(false);
    const fury = IMP_BOONS[0]!;
    applyRunBuff(
      world.progression,
      fury.buff!.entries,
      fury.id,
      world.tick + 180 * TICKS_PER_SECOND,
    );
    expect(publishUiProjectionIfDue(h.sim, ui)).toBe(true);
    expect(ui.boons?.[0]?.id).toBe("imp_fury");
  });
});
