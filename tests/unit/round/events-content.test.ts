/**
 * `content/events` — the round-event records and their load-time validator
 * (R-19.5, R-19.6, R-19.7, R-19.8; `11` §5.21). Bad records must fail naming the file,
 * the field and the rule; the shipped catalogue must pass.
 */

import { describe, expect, it } from "vitest";
import {
  ROUND_EVENT_DEFS,
  ROUND_EVENT_SOURCES,
  roundEventDefById,
  validateRoundEvent,
  validateRoundEventCatalog,
  type RoundEventSource,
} from "@/content/events";
import { ROUND_EVENT_IDS, type RoundEventDef } from "@/content/keys";
import { ROUND_EVENT_EFFECTS } from "@/sim/round";

function source(def: RoundEventDef): RoundEventSource {
  return { file: `content/events/${def.id}.ts`, def };
}

function issuesFor(patch: Partial<RoundEventDef>, id: RoundEventId = "demon_surge") {
  const base = roundEventDefById(id) as RoundEventDef;
  return validateRoundEvent(source({ ...base, ...patch }));
}

type RoundEventId = RoundEventDef["id"];

describe("R-19.7 the four event records", () => {
  it("R-19.7: the catalogue holds exactly the four events, in ascending id order", () => {
    expect(ROUND_EVENT_DEFS.map((d) => d.id)).toEqual(
      [...ROUND_EVENT_IDS].sort((a, b) => (a < b ? -1 : 1)),
    );
  });

  it("R-19.7: every record carries the table's weight, minRound, duration and effect key", () => {
    const table = {
      blessing_aura: [30, 1, 20, "player_buff"],
      treasure_imp: [25, 2, 20, "spawn_fleeing_enemy"],
      demon_surge: [25, 2, 20, "director_modifier"],
      star_fall: [20, 3, 20, "hazard_rain"],
    } as const;
    for (const def of ROUND_EVENT_DEFS) {
      const row = table[def.id];
      expect([def.weight, def.minRound, def.durationS, def.effect.key]).toEqual([...row]);
      expect(def.modes).toEqual(["classic", "survival"]);
    }
  });

  it("R-19.7: the effect parameters match the rule's numbers", () => {
    expect(roundEventDefById("blessing_aura")!.effect.params).toEqual({
      damagePct: 0.25,
      regenPerS: 2.0,
    });
    expect(roundEventDefById("demon_surge")!.effect.params).toEqual({
      spawnMult: 1.6,
      xpMult: 2.0,
    });
    expect(roundEventDefById("treasure_imp")!.effect.params).toEqual({
      enemyDefId: "treasure_imp",
      essence: 25,
    });
    expect(roundEventDefById("star_fall")!.effect.params).toEqual({
      intervalS: 2.0,
      placeRadiusM: 14.0,
      telegraphS: 1.2,
      impactRadiusM: 3.0,
      impactDamage: 30,
      shardOrbCount: 2,
      healGlobeChance: 0.2,
    });
  });

  it("R-19.8: every effect key an event names resolves in the effect registry", () => {
    for (const def of ROUND_EVENT_DEFS) {
      expect(ROUND_EVENT_EFFECTS[def.effect.key]).toBeDefined();
    }
  });
});

describe("R-19.5 / R-19.6 / R-19.7 / R-19.8 load-time validation", () => {
  it("accepts the shipped catalogue", () => {
    expect(validateRoundEventCatalog(ROUND_EVENT_SOURCES)).toEqual([]);
  });

  it("R-19.5: rejects a weight of 0, naming file, field and rule", () => {
    const issues = issuesFor({ weight: 0 });
    expect(issues.some((i) => i.field === "weight" && i.ruleId === "R-19.5")).toBe(true);
    expect(issues[0]!.file).toBe("content/events/demon_surge.ts");
  });

  it("R-19.5: rejects minRound below 1 and an empty mode list", () => {
    expect(issuesFor({ minRound: 0 }).some((i) => i.field === "minRound")).toBe(true);
    expect(issuesFor({ modes: [] }).some((i) => i.field === "modes")).toBe(true);
  });

  it("R-19.6: rejects a duration of 0 or one longer than a wave", () => {
    expect(issuesFor({ durationS: 0 }).some((i) => i.ruleId === "R-19.6")).toBe(true);
    expect(issuesFor({ durationS: 31 }).some((i) => i.ruleId === "R-19.6")).toBe(true);
    expect(issuesFor({ durationS: 30 }).some((i) => i.ruleId === "R-19.6")).toBe(false);
  });

  it("R-19.7: rejects a value that disagrees with the row", () => {
    expect(
      issuesFor({ durationS: 19 }).some((i) => i.field === "durationS" && i.ruleId === "R-19.7"),
    ).toBe(true);
    const base = roundEventDefById("demon_surge") as RoundEventDef;
    const bad = {
      ...base,
      effect: { ...base.effect, params: { ...base.effect.params, spawnMult: 2 } },
    };
    expect(
      validateRoundEvent(source(bad)).some(
        (i) => i.field === "effect.params.spawnMult" && i.ruleId === "R-19.7",
      ),
    ).toBe(true);
  });

  it("R-19.8: rejects an unregistered effect key and params that fail the effect's schema", () => {
    const base = roundEventDefById("demon_surge") as RoundEventDef;
    const badKey = { ...base, effect: { key: "nope" as never, params: {} } };
    expect(
      validateRoundEvent(source(badKey)).some(
        (i) => i.field === "effect.key" && i.ruleId === "R-19.8",
      ),
    ).toBe(true);
    const missing = { ...base, effect: { ...base.effect, params: { spawnMult: 1.6 } } };
    expect(
      validateRoundEvent(source(missing)).some((i) => i.field === "effect.params.xpMult"),
    ).toBe(true);
    const extra = {
      ...base,
      effect: { ...base.effect, params: { ...base.effect.params, bogus: 1 } },
    };
    expect(validateRoundEvent(source(extra)).some((i) => i.field === "effect.params.bogus")).toBe(
      true,
    );
  });

  it("R-19.5: rejects a duplicate id and a registry with no event eligible at round 1", () => {
    const dup = [...ROUND_EVENT_SOURCES, ROUND_EVENT_SOURCES[0]!];
    expect(validateRoundEventCatalog(dup).some((i) => i.message.includes("duplicate"))).toBe(true);
    const noRoundOne = ROUND_EVENT_SOURCES.filter((s) => s.def.minRound > 1);
    const issues = validateRoundEventCatalog(noRoundOne);
    expect(issues.some((i) => i.field === "registry" && i.ruleId === "R-19.5")).toBe(true);
  });
});
