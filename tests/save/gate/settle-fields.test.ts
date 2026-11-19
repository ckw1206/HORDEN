/**
 * M8 GATE SUITE — DECLARED-FIELD COMPLETENESS of the two profile
 * folds, at the fold rather than at the durable record.
 *
 * CONTRACT (`15-roadmap.md` §5 M8): "the loaded doc deep-equals
 * the written doc on **every declared field** of `ProfileDoc` … with the
 * comparison driven by the schema so a newly added field is covered
 * automatically rather than silently skipped."
 *
 * THE HOLE THIS CLOSES (measured).
 * Both folds — `settle.ts`'s and `meta.ts`'s — build the next `ProfileDoc` from
 * an EXPLICIT key list, and `round-trip.test.ts` compared that output against
 * the bytes it produced. A field the fold never emits is absent on BOTH sides,
 * so the comparison agrees with itself: adding `auditTag` to `ProfileDoc` and
 * `defaultProfile()` while leaving the fold literal alone kept the whole
 * `tests/save` suite green while the durable record never carried the field.
 * The only runtime-visible spelling of the field set is the payload, and
 * nothing compared the payload to the DECLARED set.
 *
 * THE MECHANISM: the fold output's key set is compared to
 * `PROFILE_DECLARED`/`PROFILE_DOMAINS_DECLARED` (`validate.ts`) — the same
 * tables the validators use — and the input
 * document is asserted LEGAL first, so a red here names the fold, not the
 * fixture. Every sentinel value is distinct, so a fold that copies the right
 * NUMBER of keys but the wrong ones cannot pass either.
 *
 * Discrimination (§6) — see the footer of each test.
 */

import { describe, expect, it } from "vitest";
import { defaultProfile } from "@/services/save/defaults";
import { applyPurchase } from "@/services/save/meta";
import { applySettle } from "@/services/save/settle";
import type { ProfileDoc } from "@/services/save/types";
import {
  PROFILE_DECLARED,
  PROFILE_DOMAINS_DECLARED,
  validateProfileDoc,
} from "@/services/save/validate";
import { makeResult } from "../service/env";

/** `StageId` is a content id string (§2, `12-save.md`); these two are gate-local. */
const STAGE_DONE = "m8_gate_stage_alpha";
const STAGE_OPEN = "m8_gate_stage_beta";

/**
 * A LEGAL current-shape profile in which every declared field carries a
 * DIFFERENT value, so "the fold carried the fields" is a statement about
 * these values and not about the shape of a default document. The two derived
 * counters are set to what §5.4/ require (D3 length 2, completed
 * D5 entries 1), which is what makes the document pass validation untouched —
 * asserted by the control below rather than assumed.
 */
function sentinelProfile(): ProfileDoc {
  return {
    currency: { essenceBalance: 111_111, goldBalance: 222_222 },
    metaUpgrades: { levels: { vitality: 1, power: 2, agility: 3, precision: 4, recovery: 5 } },
    unlocks: { ownedCreatureIds: ["aquafin", "emberling"] },
    statistics: {
      totalRuns: 11,
      totalKills: 22,
      bossesDefeated: 33,
      stagesCompleted: 1,
      creaturesUnlocked: 2,
      totalPlaytimeS: 44.5,
      bestSurvivalTimeS: 55.5,
      bestRunScore: 66,
      totalEssenceEarned: 77,
    },
    progress: {
      stages: {
        [STAGE_DONE]: { completed: true, firstCompletedAt: 1_700_000_000_001 },
        [STAGE_OPEN]: { completed: false },
      },
    },
    achievements: {}, // empty BY DECLARATION (§2.7) — the key is the fact
    inventory: {
      nextItemUid: 8,
      items: [
        {
          uid: 5,
          baseId: "wildgrip_gloves",
          rarity: "common",
          upgradeLevel: 2,
          affixes: [{ affixId: "fierce", q: 0.9 }],
          spent: { ember_shard: 8, aether_core: 0, gold: 45 },
          rerolls: 1,
        },
      ],
      equipped: { archer: { gloves: 5 }, mage: {}, warrior: {} },
      materials: { ember_shard: 41, aether_core: 3 },
      quarantined: [],
    },
    skillTrees: {
      byClass: {
        archer: { allocated: { archer_quickdraw_t1: 1 }, essenceSpent: 30 },
        mage: { allocated: {}, essenceSpent: 0 },
        warrior: { allocated: {}, essenceSpent: 0 },
      },
    },
    lastSettledRunId: 0,
  };
}

/** Key-set equality against the declared tables, at both levels and BOTH
 * directions (extra keys fail too — a one-way subset test is the half that
 * lets a fold invent a field, AGENTS §6). */
function expectDeclaredKeySets(doc: ProfileDoc, label: string): void {
  const built = doc as unknown as Record<string, unknown>;
  expect(Object.keys(built).sort(), label).toStrictEqual([...PROFILE_DECLARED].sort());
  for (const [domain, declared] of Object.entries(PROFILE_DOMAINS_DECLARED)) {
    expect(Object.keys(built[domain] as object).sort(), `${label}.${domain}`).toStrictEqual(
      [...declared].sort(),
    );
  }
}

describe("M8 gate — the profile folds emit EXACTLY the declared field set", () => {
  it("control: the sentinel profile is a LEGAL v-current document (zero repairs)", () => {
    const validated = validateProfileDoc(sentinelProfile());
    // If this is red, the fixtures below are at fault, not the folds.
    // `"ok"` is the zero-repair arm of `guard` (`validate.ts`), so this
    // single assertion is the whole "untouched by validation" claim.
    expect(validated.status).toBe("ok");
    // …and the constructor agrees with the declared table, so "legal" and
    // "declared" are the same fact here (§5.3's transcription, runtime face).
    expect(Object.keys(defaultProfile()).sort()).toStrictEqual([...PROFILE_DECLARED].sort());
  });

  it("applySettle: the settled document carries every declared field (§11.1 fold)", () => {
    const profile = sentinelProfile();
    const { doc } = applySettle(
      profile,
      makeResult({ runSeed: 902_101, essenceEarned: 5, unlocksEarned: ["thornback"] }),
    );

    expectDeclaredKeySets(doc, "settle");

    // THE CONTROL VARIES (§6): the fold really ran, so the key-set equality
    // above is a statement about a settled document, not about a copy of the
    // input.
    expect(doc.currency.essenceBalance).toBe(111_116);
    expect(doc.unlocks.ownedCreatureIds).toStrictEqual(["aquafin", "emberling", "thornback"]);
    expect(doc.lastSettledRunId).toBe(902_101);
    expect(doc.statistics.totalRuns).toBe(12);
    expect(doc.statistics.creaturesUnlocked).toBe(3); // derived from post-merge D3
    expect(doc.statistics.stagesCompleted).toBe(1); // derived from D5, unchanged

    // The UNWRITTEN domains carry their sentinels verbatim — the half a
    // key-set test alone cannot see (a fold returning `{}` for `progress`
    // would still have the key).
    expect(doc.metaUpgrades.levels).toStrictEqual(profile.metaUpgrades.levels);
    expect(doc.progress.stages).toStrictEqual(profile.progress.stages);
    expect(doc.achievements).toStrictEqual({});
    // D1 gold and D9 ride through a loot-less settle untouched, and share nothing with the input (§16.1).
    expect(doc.currency.goldBalance).toBe(222_222);
    expect(doc.inventory).toStrictEqual(profile.inventory);
    expect(doc.inventory).not.toBe(profile.inventory);
    // D10 rides through untouched and shares nothing with the input (§16.1).
    expect(doc.skillTrees).toStrictEqual(profile.skillTrees);
    expect(doc.skillTrees).not.toBe(profile.skillTrees);
    // Source-level mutation check: deleting `achievements` from
    // `settle.ts`'s fold literal fails this arm —
    // `settle: expected [ Array(6) ] to strictly equal [ 'achievements',
    // 'currency', …(5) ]` — while the control arm and the purchase arm stay
    // green. The same break also reddens `round-trip.test.ts` (the
    // PROFILE_DECLARED pin + the pinned digest) and `durability.test.ts` (the
    // reload reads `repaired`, not `loaded`) — but those catch it as
    // AFTERTHEFT damage to the record; this arm names the fold.
  });

  it("applyPurchase: the purchased document carries every declared field too (meta.ts fold)", () => {
    const profile = sentinelProfile();
    const result = applyPurchase(profile, "agility");
    expect(result.outcome).toBe("ok"); // control: the ok arm (the fold) ran
    expect(result.cost).not.toBeNull();

    expectDeclaredKeySets(result.doc, "purchase");

    // The two fields the purchase moves, moved; everything else carried.
    expect(result.doc.currency.essenceBalance).toBe(111_111 - (result.cost as number));
    expect(result.doc.metaUpgrades.levels.agility).toBe(4);
    expect(result.doc.unlocks.ownedCreatureIds).toStrictEqual(["aquafin", "emberling"]);
    expect(result.doc.progress.stages).toStrictEqual(profile.progress.stages);
    expect(result.doc.currency.goldBalance).toBe(222_222); // the purchase spends Essence, never gold (R-23.17)
    expect(result.doc.inventory).toStrictEqual(profile.inventory);
    expect(result.doc.inventory).not.toBe(profile.inventory);
    // Source-level mutation check: the same deletion applied to
    // `meta.ts`'s fold literal instead fails THIS arm
    // — `purchase: expected [ Array(6) ] to strictly equal [ 'achievements',
    // 'currency', …(5) ]` — while the settle arm stays green (the two folds
    // are covered independently, as they must be: one is not the other's
    // regression net).
  });
});
