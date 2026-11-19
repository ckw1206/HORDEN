/**
 * `tests/save/schema/validate.test.ts` — the §7.1 step 5–6 validator matrix.
 * Discriminating both directions (AGENTS §6): legal docs come back `ok` and
 * UNCHANGED (a validator that "repairs" a good document fails here); each
 * §7.3 F3-class corruption comes back `repaired` with the NAMED §7.4
 * authorization; illegal-but-not-repairable shapes come back `reject` — and
 * nothing, ever, throws: "A save is user data and must be **recoverable**, so
 * a save validation failure is repaired, never thrown" (`12-save.md`).
 * The garbage corpus reuses the hostile-value pattern established in
 * `tests/save/format/envelope.test.ts` (including the throwing-Proxy
 * control and its outside-the-call contrast assertion).
 */
import { describe, expect, it } from "vitest";

import { defaultCharacter, defaultProfile, defaultSettings } from "@/services/save/defaults";
import {
  META_UPGRADE_LEVEL_MAX,
  validateAchievementsDoc,
  validateCharacterDoc,
  validateCurrencyDoc,
  validateMetaUpgradesDoc,
  validateProfileDoc,
  validateProgressDoc,
  validateSettingsDoc,
  validateStatisticsDoc,
  validateUnlocksDoc,
  type SaveValidationOutcome,
} from "@/services/save/validate";

/* ------------------------------------------------------------------ *
 * helpers                                                             *
 * ------------------------------------------------------------------ */

/** The §4.3 profile example payload (`12-save.md`), at the current shape (§16.1: gold, the empty inventory and the empty trees) — a legal document. */
function doc43(): Record<string, unknown> {
  return {
    currency: { essenceBalance: 742, goldBalance: 0 },
    metaUpgrades: { levels: { vitality: 3, power: 2, agility: 1, precision: 0, recovery: 0 } },
    unlocks: { ownedCreatureIds: ["aquafin", "emberling"] },
    statistics: {
      totalRuns: 14,
      totalKills: 4210,
      bossesDefeated: 3,
      stagesCompleted: 1,
      creaturesUnlocked: 2,
      totalPlaytimeS: 5210.4,
      bestSurvivalTimeS: 612.0,
      bestRunScore: 9800,
      totalEssenceEarned: 3140,
    },
    progress: {
      stages: { classic_verdant_wilds: { completed: true, firstCompletedAt: 1793036000000 } },
    },
    achievements: {},
    inventory: {
      nextItemUid: 1,
      items: [],
      equipped: { archer: {}, mage: {}, warrior: {} },
      materials: { ember_shard: 0, aether_core: 0 },
      quarantined: [],
    },
    skillTrees: defaultProfile().skillTrees,
    lastSettledRunId: 2884109021,
  };
}

function expectOk<T>(outcome: SaveValidationOutcome<T>): T {
  if (outcome.status !== "ok")
    throw new Error(`expected ok, got ${outcome.status}: ${JSON.stringify(outcome)}`);
  return outcome.value;
}

/** Assert `repaired` and return [path, action] pairs + the value for further checks. */
function expectRepaired<T>(outcome: SaveValidationOutcome<T>): {
  value: T;
  repairs: [string, string][];
} {
  if (outcome.status !== "repaired")
    throw new Error(`expected repaired, got ${outcome.status}: ${JSON.stringify(outcome)}`);
  return {
    value: outcome.value,
    repairs: outcome.repairs.map((r) => [r.path, r.action] as [string, string]),
  };
}

function path(obj: unknown, ...keys: string[]): unknown {
  let cursor: unknown = obj;
  for (const key of keys) cursor = (cursor as Record<string, unknown>)[key];
  return cursor;
}

/* ------------------------------------------------------------------ *
 * 1. Legal documents: ok AND untouched                                *
 * ------------------------------------------------------------------ */

describe("legal documents validate ok and come back unchanged", () => {
  it("defaultProfile() — the §5.3 constructor is by definition legal", () => {
    expectOk(validateProfileDoc(defaultProfile()));
    expect(expectOk(validateProfileDoc(defaultProfile()))).toEqual(defaultProfile());
  });

  it("the §4.3 worked-example payload validates ok, deep-equal to input (no spurious mutation)", () => {
    const input = doc43();
    const outcome = validateProfileDoc(input);
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.value).toEqual(input);
  });

  it("defaultSettings()/defaultCharacter() and each sub-domain default: ok", () => {
    expectOk(validateSettingsDoc(defaultSettings()));
    expectOk(validateCharacterDoc(defaultCharacter()));
    const p = defaultProfile();
    expectOk(validateCurrencyDoc(p.currency));
    expectOk(validateMetaUpgradesDoc(p.metaUpgrades));
    expectOk(validateUnlocksDoc(p.unlocks));
    expectOk(validateStatisticsDoc(p.statistics));
    expectOk(validateProgressDoc(p.progress));
    expectOk(validateAchievementsDoc(p.achievements));
  });
});

/* ------------------------------------------------------------------ *
 * 2. The F3 repair matrix (§7.3 + §7.4 vocabulary)      *
 * ------------------------------------------------------------------ */

describe("D1 currency repairs", () => {
  it("NaN essence → non-finite-replaced by the field default (§7.4 verbatim case)", () => {
    const doc = doc43();
    (path(doc, "currency") as Record<string, unknown>)["essenceBalance"] = NaN;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency.essenceBalance", "non-finite-replaced"]);
    expect(path(value, "currency", "essenceBalance")).toBe(0);
  });

  it("negative essence → clamped to 0, NOT defaulted (the §5.4 row: clamp to 0)", () => {
    const doc = doc43();
    (path(doc, "currency") as Record<string, unknown>)["essenceBalance"] = -5;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency.essenceBalance", "out-of-range-clamped"]);
    expect(path(value, "currency", "essenceBalance")).toBe(0);
  });

  it('string essence "742" → out-of-grammar-defaulted (F3 per-field default)', () => {
    const doc = doc43();
    (path(doc, "currency") as Record<string, unknown>)["essenceBalance"] = "742";
    const { repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency.essenceBalance", "out-of-grammar-defaulted"]);
  });

  it("a wholly missing domain → its §5.3 default (§7.4 verbatim case)", () => {
    const doc = doc43();
    // THE CONTROL IS ASSERTED, NOT ASSUMED: what gets deleted
    // is a LEGAL value that is NOT the default — 742 against a default of 0 —
    // so "the default came back" describes a change the validator made instead
    // of restating what the fixture already held. Both sides are DATA here: an
    // edit that ever made `doc43()` default-valued reddens this line rather
    // than quietly disarming the test.
    expect(doc["currency"]).toStrictEqual({ essenceBalance: 742, goldBalance: 0 });
    expect(defaultProfile().currency.essenceBalance).toBe(0);
    delete doc["currency"];
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency", "missing-domain-default"]);
    // The expectation is READ FROM §5.3's constructor, not typed a second time
    // — if a default ever moves, this follows it instead of pinning a literal.
    expect(path(value, "currency")).toStrictEqual(defaultProfile().currency);
    expect(path(value, "currency")).not.toStrictEqual({ essenceBalance: 742, goldBalance: 0 });
  });

  it("a wrong-TYPED domain (currency: 42) → the same default repair", () => {
    const doc = doc43();
    doc["currency"] = 42;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency", "missing-domain-default"]);
    expect(path(value, "currency")).toEqual({ essenceBalance: 0, goldBalance: 0 });
  });

  it("a missing FIELD inside a present domain → per-field default (§7.4), the domain survives", () => {
    const doc = doc43();
    delete (path(doc, "currency") as Record<string, unknown>)["essenceBalance"];
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency.essenceBalance", "missing-field-default"]);
    // The restored value is READ FROM §5.3's constructor, and the value
    // that was deleted (742, asserted by `doc43()`'s control below) is NOT it.
    expect(path(value, "currency", "essenceBalance")).toBe(
      defaultProfile().currency.essenceBalance,
    );
    expect(path(doc, "currency")).not.toHaveProperty("essenceBalance"); // control: the field really was absent
  });
});

/* ------------------------------------------------------------------ *
 * D1 again — the int grammar past the safe range, and signed zero      *
 * ------------------------------------------------------------------ */

describe("D1 essenceBalance — the int grammar past the safe range, and signed zero", () => {
  it("2^53 passes Number.isInteger but IS NOT an integer → the class, defaulted and logged", () => {
    // WHY A CEILING AT ALL: `essenceBalance` is declared "integer ≥ 0"
    // (`12-save.md`) with NO upper bound, so the range clamp can
    // never fire on it and the ladder's int rung is satisfied —
    // `Number.isInteger(2 ** 53)` is TRUE. But `2 ** 53` and `2 ** 53 + 1` are
    // the SAME double (asserted below, as data), so past
    // `Number.MAX_SAFE_INTEGER` the value has stopped being an integer for
    // reasons the range check cannot see. §7.4's class for "this number cannot
    // be what the field declares" is — replace with the default, log it
    // — and that is the rung the ladder was missing.
    expect(Number.isInteger(2 ** 53)).toBe(true); // the rung that would otherwise let it through
    expect(2 ** 53 + 1).toBe(2 ** 53); // the precision the declared grammar just lost
    const doc = doc43();
    (path(doc, "currency") as Record<string, unknown>)["essenceBalance"] = 2 ** 53;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency.essenceBalance", "non-finite-replaced"]);
    expect(path(value, "currency", "essenceBalance")).toBe(
      defaultProfile().currency.essenceBalance,
    );
  });

  it("CONTROL, other direction: MAX_SAFE_INTEGER stays legal verbatim (the ceiling is the safe range, not a smaller cap)", () => {
    // Without this arm, the one above would be satisfied by a validator that
    // rejects any large balance — a different rule, and one no doc declares.
    const doc = doc43();
    const huge = Number.MAX_SAFE_INTEGER;
    (path(doc, "currency") as Record<string, unknown>)["essenceBalance"] = huge;
    (path(doc, "statistics") as Record<string, unknown>)["totalEssenceEarned"] = huge;
    const value = expectOk(validateProfileDoc(doc));
    expect(path(value, "currency", "essenceBalance")).toBe(huge);
    expect(path(value, "statistics", "totalEssenceEarned")).toBe(huge);
  });

  it("the ceiling lives in the SHARED ladder, not in D1 (any open-max int gets it)", () => {
    // `statistics.totalRuns` is the same grammar (`int ≥ 0`, no declared max,
    // R-15.1): one rung in `repairNumericField` covers every field spelled
    // that way, which is why this arm exists beside the D1 one.
    const doc = doc43();
    (path(doc, "statistics") as Record<string, unknown>)["totalRuns"] = Number.MAX_SAFE_INTEGER + 2;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["statistics.totalRuns", "non-finite-replaced"]);
    expect(path(value, "statistics", "totalRuns")).toBe(0);
  });

  it("-0 is normalised to the declared bound 0 AS A REPAIR, so the cached doc matches the bytes", () => {
    // `-0 < 0` is FALSE, so every range rung let signed zero through and the
    // cached document kept it. Canonical JSON renders `String(-0)` → `"0"`, so
    // the DURABLE record never carried the sign: the two faces of one load
    // disagreed under `Object.is`, which is exactly the comparison a round-trip
    // gate performs. It is therefore a logged repair onto the declared bound
    // — every field this can reach declares `min: 0`, a positive
    // bound clamps earlier because `-0 < min` is true.
    const doc = doc43();
    (path(doc, "currency") as Record<string, unknown>)["essenceBalance"] = -0;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["currency.essenceBalance", "out-of-range-clamped"]);
    const balance = path(value, "currency", "essenceBalance");
    expect(balance).toBe(0);
    expect(Object.is(balance, -0)).toBe(false); // the divergence, closed
    // …and it fired ALONE: `-0` is not also non-finite, out of range or a
    // non-integer, so one repair — not a cascade — describes it.
    expect(repairs).toStrictEqual([["currency.essenceBalance", "out-of-range-clamped"]]);
  });
});

describe("D2 metaUpgrades repairs", () => {
  it("a level above META_UPGRADE_LEVEL_MAX → clamped to the cap (§5.4; R-15.5)", () => {
    expect(META_UPGRADE_LEVEL_MAX).toBe(10); // the constants table value, cited: 01-core-rules.md
    const doc = doc43();
    (path(doc, "metaUpgrades", "levels") as Record<string, unknown>)["vitality"] = 17;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["metaUpgrades.levels.vitality", "out-of-range-clamped"]);
    expect(path(value, "metaUpgrades", "levels", "vitality")).toBe(10);
  });

  it("a non-integer level → out-of-grammar-defaulted (int 0 … META_UPGRADE_LEVEL_MAX, R-15.5)", () => {
    const doc = doc43();
    (path(doc, "metaUpgrades", "levels") as Record<string, unknown>)["power"] = 2.5;
    const { repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["metaUpgrades.levels.power", "out-of-grammar-defaulted"]);
  });

  it("missing level keys read as 0 and are written back as 0 (§2.2); all five names present", () => {
    const doc = doc43();
    doc["metaUpgrades"] = {};
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["metaUpgrades.levels", "missing-field-default"]);
    const levels = (value as unknown as { metaUpgrades: { levels: Record<string, number> } })
      .metaUpgrades.levels;
    expect(Object.keys(levels).sort()).toEqual([
      "agility",
      "power",
      "precision",
      "recovery",
      "vitality",
    ]);
    expect(path(value, "metaUpgrades", "levels", "agility")).toBe(0);
  });

  it("an unknown levels KEY (a future/content-id key) survives — §6.6 registry resolution is the loader's pass, not a read-side delete", () => {
    const doc = doc43();
    (path(doc, "metaUpgrades", "levels") as Record<string, unknown>)["fortune"] = 3;
    const outcome = validateProfileDoc(doc);
    expect(outcome.status).toBe("ok"); // not even "repaired" — unknown is not an error
    if (outcome.status !== "ok") return;
    expect(path(outcome.value, "metaUpgrades", "levels", "fortune")).toBe(3);
  });
});

describe("D3 unlocks repairs (§5.4)", () => {
  it("unsorted + duplicated ids → sorted-deduped; legal fields around them untouched", () => {
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["ownedCreatureIds"] = [
      "thornback",
      "aquafin",
      "thornback",
      "emberling",
    ];
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["unlocks.ownedCreatureIds", "sorted-deduped"]);
    expect(path(value, "unlocks", "ownedCreatureIds")).toEqual([
      "aquafin",
      "emberling",
      "thornback",
    ]);
  });

  it("starter absent → starter-restored (never revocable, §5.4)", () => {
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["ownedCreatureIds"] = ["aquafin"];
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["unlocks.ownedCreatureIds", "starter-restored"]);
    expect(path(value, "unlocks", "ownedCreatureIds")).toEqual(["aquafin", "emberling"]);
  });

  it("a non-string entry is dropped per-entry (F3); the strings survive", () => {
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["ownedCreatureIds"] = [
      42,
      "aquafin",
      "emberling",
    ];
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["unlocks.ownedCreatureIds[0]", "entry-dropped"]);
    expect(path(value, "unlocks", "ownedCreatureIds")).toEqual(["aquafin", "emberling"]);
  });

  it("wrong-typed ownedCreatureIds → the §5.3 default set (starter grant present)", () => {
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["ownedCreatureIds"] = "all";
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["unlocks.ownedCreatureIds", "out-of-grammar-defaulted"]);
    expect(path(value, "unlocks", "ownedCreatureIds")).toEqual(["emberling"]);
  });

  it("the starter-restored repair PRODUCES defaultProfile()'s unlock set (§5.4 against §5.3)", () => {
    // The fact is asserted as a CONSEQUENCE of running the repair, not beside
    // it: a body that read `defaultProfile().unlocks.ownedCreatureIds` against a
    // literal and called NO validator would stay GREEN with the
    // `starter-restored` arm of `buildUnlocksDoc` deleted wholesale, which is
    // AGENTS §4's operational definition of a test that asserts nothing.
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["ownedCreatureIds"] = [];
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["unlocks.ownedCreatureIds", "starter-restored"]);
    expect(path(value, "unlocks", "ownedCreatureIds")).toStrictEqual(
      defaultProfile().unlocks.ownedCreatureIds,
    );
    // …and the §5.3 default spells the starter exactly once, sorted: that
    // agreement is downstream of the repair.
    expect(defaultProfile().unlocks.ownedCreatureIds).toEqual(["emberling"]);
  });
});

describe("D4 statistics repairs", () => {
  it("a float where the schema declares int → out-of-grammar-defaulted (§2.4 int rows; F3)", () => {
    const doc = doc43();
    (path(doc, "statistics") as Record<string, unknown>)["totalRuns"] = 2.5;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["statistics.totalRuns", "out-of-grammar-defaulted"]);
    expect(path(value, "statistics", "totalRuns")).toBe(0);
  });

  it("CONTROL, other direction: a float on a float-declared field is KEPT verbatim (totalPlaytimeS)", () => {
    const doc = doc43();
    (path(doc, "statistics") as Record<string, unknown>)["totalPlaytimeS"] = 5210.45;
    const outcome = validateProfileDoc(doc);
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(path(outcome.value, "statistics", "totalPlaytimeS")).toBe(5210.45);
  });

  it("negative counter → clamped to 0; NaN counter → default (§7.4/)", () => {
    const doc = doc43();
    (path(doc, "statistics") as Record<string, unknown>)["totalKills"] = -1;
    (path(doc, "statistics") as Record<string, unknown>)["bossesDefeated"] = Infinity;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["statistics.totalKills", "out-of-range-clamped"]);
    expect(repairs).toContainEqual(["statistics.bossesDefeated", "non-finite-replaced"]);
    expect(path(value, "statistics", "totalKills")).toBe(0);
    expect(path(value, "statistics", "bossesDefeated")).toBe(0);
  });

  it("single source: validateStatisticsDoc({}) fills EXACTLY the nine 05 §11.1 names (verbatim literals below), equal to defaultProfile()'s key set", () => {
    // R-15.1 (01-core-rules.md) names the nine; 05 §11.1
    // (05-progression-meta.md) spells them; types.ts StatisticsDoc is
    // cross-checked against BOTH by the exhaustive Record<keyof …> in
    // validate.ts — a drift anywhere is a type error or this assertion.
    const PERSISTENT_STAT_NAMES = [
      "bossesDefeated",
      "creaturesUnlocked",
      "stagesCompleted",
      "bestRunScore",
      "bestSurvivalTimeS",
      "totalEssenceEarned",
      "totalKills",
      "totalPlaytimeS",
      "totalRuns",
    ].sort();
    const { value } = expectRepaired(validateStatisticsDoc({}));
    expect(Object.keys(value).sort()).toEqual(PERSISTENT_STAT_NAMES);
    expect(Object.keys(defaultProfile().statistics).sort()).toEqual(PERSISTENT_STAT_NAMES);
  });
});

describe("§5.4 cross-domain recomputes (direction fixed by §2.5)", () => {
  it("creaturesUnlocked disagrees with D3 → derived-recomputed FROM D3 (§5.4)", () => {
    const doc = doc43();
    (path(doc, "statistics") as Record<string, unknown>)["creaturesUnlocked"] = 7;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["statistics.creaturesUnlocked", "derived-recomputed"]);
    expect(path(value, "statistics", "creaturesUnlocked")).toBe(2); // from ownedCreatureIds.length
  });

  it("stagesCompleted disagrees with D5 → recomputed FROM the set, never the reverse (§2.5)", () => {
    const doc = doc43();
    doc["progress"] = { stages: {} };
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["statistics.stagesCompleted", "derived-recomputed"]);
    expect(path(value, "statistics", "stagesCompleted")).toBe(0);
    // Control: the reverse direction never fires — the set is not enlarged
    // to flatter the counter:
    expect(path(value, "progress", "stages")).toEqual({});
  });

  it("an out-of-grammar progress ENTRY is dropped and the counter recomputes (never silently)", () => {
    const doc = doc43();
    (path(doc, "progress", "stages") as Record<string, unknown>)["classic_verdant_wilds"] = {
      completed: "yes",
    };
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["progress.stages.classic_verdant_wilds", "entry-dropped"]);
    expect(repairs).toContainEqual(["statistics.stagesCompleted", "derived-recomputed"]);
    expect(path(value, "progress", "stages")).toEqual({});
  });

  it("a non-finite firstCompletedAt loses the optional key (its declared default is absent)", () => {
    const doc = doc43();
    (path(doc, "progress", "stages", "classic_verdant_wilds") as Record<string, unknown>)[
      "firstCompletedAt"
    ] = NaN;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual([
      "progress.stages.classic_verdant_wilds.firstCompletedAt",
      "out-of-grammar-defaulted",
    ]);
    expect(path(value, "progress", "stages", "classic_verdant_wilds")).toEqual({
      completed: true,
    });
  });
});

describe("idempotency key (u32, §5.1)", () => {
  it.each([
    ["negative", -1, 0, "out-of-range-clamped"],
    ["above u32 max", 4294967296, 4294967295, "out-of-range-clamped"],
    ["non-integer", 1.5, 0, "out-of-grammar-defaulted"],
    ["NaN", NaN, 0, "non-finite-replaced"],
  ])("lastSettledRunId %s → %s (%s)", (_label, bad, fixed, action) => {
    const doc = doc43();
    doc["lastSettledRunId"] = bad;
    const { value, repairs } = expectRepaired(validateProfileDoc(doc));
    expect(repairs).toContainEqual(["profile.lastSettledRunId", action]);
    expect(path(value, "lastSettledRunId")).toBe(fixed);
  });
});

/* ------------------------------------------------------------------ *
 * 3. Whole-record validators: D6 / D8                                  *
 * ------------------------------------------------------------------ */

describe("D6 settings (§5.2)", () => {
  it.each([
    [7.5, 5.0],
    [0.05, 0.1],
  ])(
    "camSensitivity %s clamps to the nearest bound %s (§7.4 :878's own example; R-4.2)",
    (bad, fixed) => {
      const doc = { camSensitivity: bad, difficulty: "normal", reduceMotion: false };
      const { value, repairs } = expectRepaired(validateSettingsDoc(doc));
      expect(repairs).toContainEqual(["settings.camSensitivity", "out-of-range-clamped"]);
      expect(value.camSensitivity).toBe(fixed);
    },
  );

  it('difficulty "nightmare" → the default member "normal" (§7.4 verbatim case; R-11.5)', () => {
    const doc = { camSensitivity: 1.0, difficulty: "nightmare", reduceMotion: false };
    const { value, repairs } = expectRepaired(validateSettingsDoc(doc));
    expect(repairs).toContainEqual(["settings.difficulty", "enum-defaulted"]);
    expect(value.difficulty).toBe("normal");
  });

  it("reduceMotion 1 (not boolean) → default false (§7.4 per-field default; R-14.11)", () => {
    const doc = { camSensitivity: 1.0, difficulty: "hard", reduceMotion: 1 };
    const { value, repairs } = expectRepaired(validateSettingsDoc(doc));
    expect(repairs).toContainEqual(["settings.reduceMotion", "out-of-grammar-defaulted"]);
    expect(value.reduceMotion).toBe(false);
    expect(value.difficulty).toBe("hard"); // untouched sibling
  });

  it("an empty settings doc → every field's missing-field default (§5.3)", () => {
    const { value, repairs } = expectRepaired(validateSettingsDoc({}));
    expect(repairs).toEqual([
      ["settings.camSensitivity", "missing-field-default"],
      ["settings.difficulty", "missing-field-default"],
      ["settings.reduceMotion", "missing-field-default"],
      ["settings.locale", "missing-field-default"],
      ["settings.highContrastHud", "missing-field-default"],
      ["settings.masterVolume", "missing-field-default"],
      ["settings.musicVolume", "missing-field-default"],
      ["settings.sfxVolume", "missing-field-default"],
      ["settings.audioMuted", "missing-field-default"],
      ["settings.shakeIntensity", "missing-field-default"],
      ["settings.cameraDistance", "missing-field-default"],
      ["settings.bloom", "missing-field-default"],
      ["settings.damageNumbers", "missing-field-default"],
    ]);
    expect(value).toEqual(defaultSettings());
  });

  it("a record from before the UI v2 fields keeps its values and gains their defaults (§5.2, §6.7)", () => {
    const { value, repairs } = expectRepaired(
      validateSettingsDoc({ camSensitivity: 2, difficulty: "hard", reduceMotion: true }),
    );
    expect(repairs).toEqual([
      ["settings.locale", "missing-field-default"],
      ["settings.highContrastHud", "missing-field-default"],
      ["settings.masterVolume", "missing-field-default"],
      ["settings.musicVolume", "missing-field-default"],
      ["settings.sfxVolume", "missing-field-default"],
      ["settings.audioMuted", "missing-field-default"],
      ["settings.shakeIntensity", "missing-field-default"],
      ["settings.cameraDistance", "missing-field-default"],
      ["settings.bloom", "missing-field-default"],
      ["settings.damageNumbers", "missing-field-default"],
    ]);
    expect(value).toEqual({
      camSensitivity: 2,
      difficulty: "hard",
      reduceMotion: true,
      locale: "en-US",
      highContrastHud: false,
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      audioMuted: false,
      shakeIntensity: 0, // reduceMotion true without the field is the old shake-off (08 §11.1)
      bloom: true,
      damageNumbers: true,
      cameraDistance: 1,
    });
  });

  it("an unknown locale is never stored: enum-defaulted to en-US, naming the field and rule", () => {
    const outcome = validateSettingsDoc({
      ...defaultSettings(),
      locale: "fr-FR",
      highContrastHud: "yes",
    });
    expect(outcome.status).toBe("repaired");
    if (outcome.status !== "repaired") return;
    expect(outcome.value.locale).toBe("en-US");
    expect(outcome.value.highContrastHud).toBe(false);
    expect(outcome.repairs).toEqual([
      {
        path: "settings.locale",
        action: "enum-defaulted",
        rule: "12-save.md §5.2 (UI v2 settings); 12-save.md §7.4",
        from: "fr-FR",
        to: "en-US",
      },
      {
        path: "settings.highContrastHud",
        action: "out-of-grammar-defaulted",
        rule: "12-save.md §5.2 (UI v2 settings); 12-save.md §7.4",
        from: "yes",
        to: false,
      },
    ]);
  });

  it("both locales and both toggle values pass untouched", () => {
    for (const locale of ["en-US", "zh-Hant-TW"] as const) {
      for (const highContrastHud of [true, false]) {
        const doc = { ...defaultSettings(), locale, highContrastHud };
        expect(validateSettingsDoc(doc)).toEqual({ status: "ok", value: doc });
      }
    }
  });
});

describe("D8 character (§5.1 four-field shape — the F-1 dispute is types.ts's to carry, not this file's to re-open)", () => {
  it("negative bests clamp to 0 (§5.4 clamp-each row)", () => {
    const { value, repairs } = expectRepaired(
      validateCharacterDoc({
        bestRunScore: -3,
        bestSurvivalTimeS: -1.5,
        runsCompleted: 2,
        tier: 1,
      }),
    );
    expect(repairs).toContainEqual(["character.bestRunScore", "out-of-range-clamped"]);
    expect(repairs).toContainEqual(["character.bestSurvivalTimeS", "out-of-range-clamped"]);
    expect(value.bestRunScore).toBe(0);
    expect(value.bestSurvivalTimeS).toBe(0);
    expect(value.runsCompleted).toBe(2); // legal neighbours verbatim
    expect(value.tier).toBe(1);
  });

  it("Infinity → default; float where int declared → default; all-missing → defaultCharacter()", () => {
    const { value } = expectRepaired(
      validateCharacterDoc({
        bestRunScore: Infinity,
        bestSurvivalTimeS: 612.4,
        runsCompleted: 1.5,
      }),
    );
    expect(value.bestRunScore).toBe(0);
    expect(value.bestSurvivalTimeS).toBe(612.4); // float ≥ 0 declared  — kept
    expect(value.runsCompleted).toBe(0);
    expect(expectRepaired(validateCharacterDoc({})).value).toEqual(defaultCharacter());
  });

  it("tier has NO cap here — E-12.1 belongs to 05/01 (12-save.md); a big legal tier survives", () => {
    expectOk(validateCharacterDoc({ ...defaultCharacter(), tier: 9999 }));
  });
});

/* ------------------------------------------------------------------ *
 * 4. Where repair is IMPOSSIBLE: reject, still never throw (§7.4)*
 * ------------------------------------------------------------------ */

describe("illegal-but-not-repairable → typed reject (the loader's F-material)", () => {
  it.each([
    ["profile", validateProfileDoc],
    ["settings", validateSettingsDoc],
    ["character", validateCharacterDoc],
  ])(
    "%s: a payload of the wrong top-level type rejects as structurally-not-the-record (§7.4)",
    (_label, validator) => {
      for (const bad of ["a string", null, undefined, 42, [], true]) {
        const outcome = validator(bad);
        expect(outcome.status, JSON.stringify(bad)).toBe("reject");
        if (outcome.status === "reject") expect(outcome.reason).toMatch(/12-save\.md §7\.4/);
      }
    },
  );
});

/* ------------------------------------------------------------------ *
 * 5. Unknown fields SURVIVE the validator verbatim (§7.4)        *
 * ------------------------------------------------------------------ */

describe("unknown-field survival through the validator", () => {
  it("unknown keys at profile level, inside a domain, and a non-empty D7: verbatim, and NOT listed as repairs", () => {
    const doc = doc43();
    doc["futureTopLevelField"] = { keep: "me" };
    (path(doc, "currency") as Record<string, unknown>)["futureCoinKey"] = "x";
    (doc["achievements"] as Record<string, unknown>)["ach_first_boss"] = true;
    const outcome = validateProfileDoc(doc);
    expect(outcome.status).toBe("ok"); // unknown is ignored on read — never an error, never a "repair"
    if (outcome.status !== "ok") return;
    expect(outcome.value).toEqual(doc); // every unknown key came back verbatim
    expect(path(outcome.value, "futureTopLevelField")).toEqual({ keep: "me" });
  });

  it("survival through the STEP is pinned in migration-step-1_0_to_1_1.test.ts §6 (envelope/payload/unlocks/domainSchemas levels) — 'through BOTH' means this file + that file", () => {
    // The substantive step-side assertion: unknown envelope key, unknown
    // payload domain, unknown unlocks key, non-boolean legacy key, unknown
    // currency field, unknown domainSchemas entry — all asserted verbatim
    // there. This file owns the validator side above.
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["dracoUnlocked"] = true; // 1.0-style key seen by a 1.1 validator → unknown, survives
    const outcome = validateProfileDoc(doc);
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(path(outcome.value, "unlocks", "dracoUnlocked")).toBe(true);
  });
});

/* ------------------------------------------------------------------ *
 * 6. NEVER throws — hostile corpus × every validator                  *
 *    (garbage-corpus pattern + Proxy control from                       *
 *     tests/save/format/envelope.test.ts — cited, not reinvented) *
 * ------------------------------------------------------------------ */

describe("NEVER throws (12-save.md) — garbage corpus × all validators", () => {
  const throwingProxy = new Proxy({} as Record<string, unknown>, {
    get(): never {
      throw new Error("hostile get");
    },
    has(): never {
      throw new Error("hostile has");
    },
    ownKeys(): never {
      throw new Error("hostile ownKeys");
    },
  });
  const getterBomb = {
    get currency(): never {
      throw new Error("hostile getter");
    },
  };

  const hostile: ReadonlyArray<[string, unknown]> = [
    ["undefined", undefined],
    ["null", null],
    ["a string", "profile"],
    ["a number", 42],
    ["NaN", NaN],
    ["true", true],
    ["empty array", []],
    ["array of junk", [1, "x", null]],
    ["bare object", {}],
    ["date instance", new Date(1793000000000)],
    ["map instance", new Map([["saveVersion", "1.1"]])],
    ["null-prototype object", Object.create(null)],
    ["frozen empty", Object.freeze({})],
    ["function", () => undefined],
    ["throwing proxy", throwingProxy],
    ["throwing getter", getterBomb],
    ["deep junk", { currency: [1, 2], unlocks: { ownedCreatureIds: [{}] }, statistics: "stats" }],
  ];

  const validators: ReadonlyArray<[string, (raw: unknown) => SaveValidationOutcome<unknown>]> = [
    ["profile", validateProfileDoc],
    ["settings", validateSettingsDoc],
    ["character", validateCharacterDoc],
    ["currency", validateCurrencyDoc],
    ["metaUpgrades", validateMetaUpgradesDoc],
    ["unlocks", validateUnlocksDoc],
    ["statistics", validateStatisticsDoc],
    ["progress", validateProgressDoc],
    ["achievements", validateAchievementsDoc],
  ];

  for (const [name, validator] of validators) {
    it(`${name}: every hostile input returns a typed outcome, none throws`, () => {
      for (const [label, value] of hostile) {
        let outcome: SaveValidationOutcome<unknown> | undefined;
        let thrown: unknown;
        try {
          outcome = validator(value);
        } catch (error) {
          thrown = error;
        }
        expect(thrown, `${name} threw on ${label} (12-save.md says never)`).toBeUndefined();
        if (outcome === undefined) throw new Error(`${name} returned nothing for ${label}`);
        expect(["ok", "repaired", "reject"], label).toContain(outcome.status);
      }
    });
  }

  it("control (the envelope.test.ts pattern): the hostile proxy DOES throw outside a validator — the corpus actually varies what it claims to vary", () => {
    expect(() => throwingProxy.saveVersion).toThrow("hostile get");
    expect(() => getterBomb.currency).toThrow("hostile getter");
  });
});

/* ------------------------------------------------------------------ *
 * 7. Repairs never clobber earned neighbours (§7.4 "never invents")*
 * ------------------------------------------------------------------ */

describe("repair locality", () => {
  it("repairing unlocks around a corrupt entry leaves currency/meta/statistics-earned values intact", () => {
    const doc = doc43();
    (path(doc, "unlocks") as Record<string, unknown>)["ownedCreatureIds"] = "all";
    const { value } = expectRepaired(validateProfileDoc(doc));
    expect(path(value, "currency", "essenceBalance")).toBe(742);
    expect(path(value, "metaUpgrades", "levels", "vitality")).toBe(3);
    expect(path(value, "statistics", "totalEssenceEarned")).toBe(3140);
  });
});

describe("D6 settings: the look-and-feel fields (R-28.15, R-29.14, R-24.16, R-4.14)", () => {
  it("a legal record carries them through unchanged, with no repair", () => {
    const doc = {
      ...defaultSettings(),
      shakeIntensity: 0.5,
      bloom: false,
      damageNumbers: false,
      cameraDistance: 1.25,
    };
    expect(expectOk(validateSettingsDoc(doc))).toEqual(doc);
  });

  it("out-of-range numbers are clamped and non-boolean flags defaulted, each naming its path", () => {
    const { value, repairs } = expectRepaired(
      validateSettingsDoc({
        ...defaultSettings(),
        shakeIntensity: 9,
        cameraDistance: 0.1,
        bloom: "yes",
        damageNumbers: 0,
      }),
    );
    expect(repairs).toEqual([
      ["settings.shakeIntensity", "out-of-range-clamped"],
      ["settings.cameraDistance", "out-of-range-clamped"],
      ["settings.bloom", "out-of-grammar-defaulted"],
      ["settings.damageNumbers", "out-of-grammar-defaulted"],
    ]);
    expect(value).toMatchObject({
      shakeIntensity: 1,
      cameraDistance: 0.8,
      bloom: true,
      damageNumbers: true,
    });
  });

  it("R-28.15 R-4.14: an in-range value off the choices snaps to the nearest choice, a midpoint to the larger", () => {
    const snap = (shakeIntensity: number, cameraDistance: number) => {
      const { value, repairs } = expectRepaired(
        validateSettingsDoc({ ...defaultSettings(), shakeIntensity, cameraDistance }),
      );
      return { shake: value.shakeIntensity, cam: value.cameraDistance, repairs };
    };
    expect(snap(0.7, 1.1)).toMatchObject({ shake: 0.5, cam: 1 });
    expect(snap(0.8, 1.2)).toMatchObject({ shake: 1, cam: 1.25 });
    expect(snap(0.25, 0.9)).toMatchObject({ shake: 0.5, cam: 1 });
    expect(snap(0.1, 0.85)).toMatchObject({ shake: 0, cam: 0.8 });
    expect(snap(0.7, 1.1).repairs).toEqual([
      ["settings.shakeIntensity", "out-of-range-clamped"],
      ["settings.cameraDistance", "out-of-range-clamped"],
    ]);
  });

  it("R-28.15: a missing shakeIntensity is Off beside reduceMotion true (the old shake-off) and Normal beside false", () => {
    const rest: Record<string, unknown> = { ...defaultSettings() };
    delete rest["shakeIntensity"];
    const off = expectRepaired(validateSettingsDoc({ ...rest, reduceMotion: true }));
    expect(off.value.shakeIntensity).toBe(0);
    expect(off.repairs).toEqual([["settings.shakeIntensity", "missing-field-default"]]);
    expect(
      expectRepaired(validateSettingsDoc({ ...rest, reduceMotion: false })).value.shakeIntensity,
    ).toBe(1);
    // A present value is never overridden by reduceMotion.
    expect(
      expectOk(validateSettingsDoc({ ...defaultSettings(), reduceMotion: true, shakeIntensity: 1 }))
        .shakeIntensity,
    ).toBe(1);
  });

  it("R-28.15: a present but malformed shakeIntensity is Normal even beside reduceMotion true", () => {
    const { value, repairs } = expectRepaired(
      validateSettingsDoc({ ...defaultSettings(), reduceMotion: true, shakeIntensity: "x" }),
    );
    expect(value.shakeIntensity).toBe(1);
    expect(repairs).toEqual([["settings.shakeIntensity", "out-of-grammar-defaulted"]]);
  });
});
