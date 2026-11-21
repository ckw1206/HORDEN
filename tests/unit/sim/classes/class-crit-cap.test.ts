/**
 * `R-20.12` — the class crit ceiling: a Mage's player damage never crits, whatever its crit
 * chance, while an Archer's does, and both draw from `STREAM_COMBAT` once per eligible
 * instance (`R-6.3`), so the ceiling moves no draw.
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { archer, CLASS_DEFS, mage, validateClasses, warrior } from "@/content/classes";
import type { AbilityDefId } from "@/core/ids";
import type { Rng } from "@/core/rng";
import { CRIT_CHANCE_CAP, createDamageInstance, runPipeline } from "@/sim/combat";
import { stampPlayerDamage } from "@/sim/systems/ability-damage";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../../harness/make-sim";

const HITS = 200;

function classSim(creature: string): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc417_0012,
    mode: "classic",
    creatureId: creature,
    difficulty: "Normal",
  });
}

/** Forces the run's crit chance to 1.0 through the in-run pool. */
function forceCrit(h: SimHarness): void {
  const run = h.sim.world.progression;
  run.modifiers.push({
    id: run.nextModifierId,
    sourceKind: "runUpgrade",
    sourceId: "test",
    stat: "critChance",
    op: "flat",
    value: 1,
  });
  run.nextModifierId += 1;
}

/** `HITS` eligible player hits through the shared stamp and the pipeline. */
function hit(h: SimHarness, critChanceBonus = 0): { crits: number; draws: number } {
  const stream = h.sim.world.rng.STREAM_COMBAT;
  let draws = 0;
  const rng: Rng = {
    nextU32: () => stream.nextU32(),
    nextFloat: () => {
      draws += 1;
      return stream.nextFloat();
    },
  };
  let crits = 0;
  for (let i = 0; i < HITS; i += 1) {
    const instance = createDamageInstance();
    instance.abilityId = h.sim.world.playerClass!.basicAttackId as AbilityDefId;
    instance.baseDamage = 10;
    instance.critEligible = true;
    stampPlayerDamage(h.sim, instance, "Physical", critChanceBonus, 2);
    runPipeline(instance, rng);
    if (instance.wasCrit) crits += 1;
  }
  return { crits, draws };
}

describe("R-20.12 class crit ceiling", () => {
  it("R-20.12: the class records carry CLASS_CRIT_CHANCE_MAX", () => {
    expect(archer.critChanceMax).toBe(1);
    expect(mage.critChanceMax).toBe(0);
    expect(warrior.critChanceMax).toBe(1);
  });

  it("R-20.12: the validator rejects a ceiling outside [0, 1], naming the file and field", () => {
    const byId = abilityDefsById(ABILITY_DEFS);
    expect(validateClasses(CLASS_DEFS, byId).filter((i) => i.ruleId === "R-20.12")).toEqual([]);
    for (const bad of [-0.1, 1.5, Number.NaN]) {
      const classes = CLASS_DEFS.map((d) => (d.id === "mage" ? { ...d, critChanceMax: bad } : d));
      const issues = validateClasses(classes, byId).filter((i) => i.ruleId === "R-20.12");
      expect(issues, String(bad)).toEqual([
        expect.objectContaining({ file: "content/classes/mage.ts", field: "mage.critChanceMax" }),
      ]);
    }
  });

  it("R-20.12: a Mage at crit chance 1.0 never crits, an Archer always does, same draw count", () => {
    const m = classSim("emberling");
    const a = classSim("aquafin");
    expect(m.sim.world.playerClass?.classId).toBe("mage");
    expect(a.sim.world.playerClass?.classId).toBe("archer");
    forceCrit(m);
    forceCrit(a);
    const mageHits = hit(m);
    const archerHits = hit(a);
    expect(mageHits.crits).toBe(0);
    expect(archerHits.crits).toBe(HITS);
    expect(mageHits.draws).toBe(HITS);
    expect(archerHits.draws).toBe(mageHits.draws);
  });

  it("R-20.12: an ability crit bonus of 1.0 at run chance 0 never crits a Mage, always an Archer", () => {
    const m = classSim("emberling");
    const a = classSim("aquafin");
    const mageHits = hit(m, 1);
    const archerHits = hit(a, 1);
    expect(mageHits.crits).toBe(0);
    expect(archerHits.crits).toBe(HITS);
    expect(mageHits.draws).toBe(HITS);
    expect(archerHits.draws).toBe(mageHits.draws);
  });

  it("R-20.12: a run with no class record takes CRIT_CHANCE_CAP as its ceiling", () => {
    const h = classSim("emberling");
    h.sim.world.playerClass = null;
    forceCrit(h);
    const instance = createDamageInstance();
    instance.critEligible = true;
    stampPlayerDamage(h.sim, instance, "Physical", 1, 2);
    expect(instance.critChance).toBe(CRIT_CHANCE_CAP);
  });
});
