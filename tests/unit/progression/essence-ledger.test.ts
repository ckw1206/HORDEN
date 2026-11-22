/**
 * The Essence ledger (`01` R-15.2-R-15.4, R-15.6, R-15.10, R-15.12; `05` §7).
 * Pure ledger rules; the sim-level flows are `tests/headless/essence-*.test.ts`.
 */

import { describe, expect, it } from "vitest";

import { tierEssenceValue } from "@/content/enemies";
import type { RunMode } from "@/core/content-enums";
import {
  ESSENCE_RUN_COMPLETE_PER_REGION,
  ESSENCE_SOURCES,
  SKIP_ESSENCE,
  SURVIVAL_ESSENCE_DIVISOR,
  attributeEssence,
  bankEssence,
  createEssenceLedger,
  essenceFor,
  essenceLedgerTotal,
  settleRunEssence,
  type EssenceBank,
} from "@/sim/progression";

function bank(): EssenceBank {
  return {
    essenceEarned: 0,
    essenceLedger: createEssenceLedger(),
    essenceSettled: false,
    challenge: { rewardMult: 1 },
  };
}

/** `05` §7.5's Classic victory, inputs read from `R-9.1`/`R-1.10`/`R-9.10` owners. */
function workedExampleBank(): EssenceBank {
  const b = bank();
  const kills: [string, number, "kill" | "elite" | "boss"][] = [
    ["basic", 300, "kill"],
    ["fast", 50, "kill"],
    ["tank", 20, "kill"],
    ["ranged", 15, "kill"],
    ["explosive", 10, "kill"],
    ["elite", 8, "elite"],
    ["guardian", 1, "boss"],
    ["finalboss", 1, "boss"],
  ];
  for (const [tier, count, source] of kills) {
    for (let i = 0; i < count; i += 1) {
      bankEssence(b, source, tierEssenceValue(tier as Parameters<typeof tierEssenceValue>[0]));
    }
  }
  bankEssence(b, "regionClear", 20);
  bankEssence(b, "regionClear", 20);
  bankEssence(b, "skip", SKIP_ESSENCE);
  bankEssence(b, "skip", SKIP_ESSENCE);
  return b;
}

describe("R-15.4: the ledger and the total agree", () => {
  it("bankEssence raises the source slot and the total together", () => {
    const b = bank();
    bankEssence(b, "kill", 3);
    bankEssence(b, "boss", 50);
    expect(essenceFor(b, "kill")).toBe(3);
    expect(essenceFor(b, "boss")).toBe(50);
    expect(b.essenceEarned).toBe(53);
    expect(essenceLedgerTotal(b.essenceLedger)).toBe(53);
  });

  it("attributeEssence moves the split only, for a total a lower layer already wrote", () => {
    const b = bank();
    b.essenceEarned = 5;
    attributeEssence(b, "elite", 5);
    expect(b.essenceEarned).toBe(5);
    expect(essenceFor(b, "elite")).toBe(5);
  });

  it("every source has its own slot", () => {
    const b = bank();
    ESSENCE_SOURCES.forEach((source, i) => bankEssence(b, source, i + 1));
    ESSENCE_SOURCES.forEach((source, i) => expect(essenceFor(b, source)).toBe(i + 1));
    expect(b.essenceEarned).toBe(essenceLedgerTotal(b.essenceLedger));
  });
});

describe("05 §7.5: the worked example", () => {
  it("R-15.3/R-15.4: a Classic victory totals 874 (kills 680, regions 40, skips 4, completion 150)", () => {
    const b = workedExampleBank();
    expect(b.essenceEarned).toBe(724);
    settleRunEssence(b, { mode: "classic", outcome: "victory", regionsCleared: 3, score: 0 });
    expect(essenceFor(b, "runComplete")).toBe(150);
    expect(b.essenceEarned).toBe(874);
    expect(essenceLedgerTotal(b.essenceLedger)).toBe(874);
  });

  it("R-15.3: the completion bonus is ESSENCE_RUN_COMPLETE_PER_REGION per region cleared", () => {
    const b = bank();
    settleRunEssence(b, { mode: "classic", outcome: "victory", regionsCleared: 3, score: 0 });
    expect(b.essenceEarned).toBe(ESSENCE_RUN_COMPLETE_PER_REGION * 3);
  });
});

describe("R-15.10: failure keeps what was banked, abandoned forfeits only the bonus", () => {
  it("failure and abandoned bank no completion bonus and keep every banked source", () => {
    for (const outcome of ["failure", "abandoned"] as const) {
      const b = workedExampleBank();
      settleRunEssence(b, { mode: "classic", outcome, regionsCleared: 2, score: 0 });
      expect(essenceFor(b, "runComplete"), outcome).toBe(0);
      expect(b.essenceEarned, outcome).toBe(724);
    }
  });
});

describe("R-15.6/R-15.12: Survival pays the scoreboard at the end and no completion Essence", () => {
  it("floor(score / divisor), for failure and abandoned alike", () => {
    for (const outcome of ["failure", "abandoned"] as const) {
      const b = bank();
      bankEssence(b, "kill", 310);
      expect(b.essenceEarned).toBe(310);
      settleRunEssence(b, { mode: "survival", outcome, regionsCleared: 0, score: 8800 });
      expect(essenceFor(b, "survivalScore")).toBe(Math.floor(8800 / SURVIVAL_ESSENCE_DIVISOR));
      expect(b.essenceEarned).toBe(398);
    }
  });

  it("the division floors", () => {
    const b = bank();
    settleRunEssence(b, { mode: "survival", outcome: "failure", regionsCleared: 0, score: 199 });
    expect(essenceFor(b, "survivalScore")).toBe(1);
  });

  it("Survival never pays completion Essence, and Classic never pays the scoreboard", () => {
    const survival = bank();
    settleRunEssence(survival, {
      mode: "survival",
      outcome: "victory",
      regionsCleared: 3,
      score: 0,
    });
    expect(essenceFor(survival, "runComplete")).toBe(0);
    const classic = bank();
    settleRunEssence(classic, {
      mode: "classic",
      outcome: "failure",
      regionsCleared: 1,
      score: 9999,
    });
    expect(essenceFor(classic, "survivalScore")).toBe(0);
  });
});

describe("05 §7.3: the run settles once", () => {
  it("a second settle and a late bank change nothing", () => {
    const b = bank();
    const input = {
      mode: "classic" as RunMode,
      outcome: "victory" as const,
      regionsCleared: 3,
      score: 0,
    };
    expect(settleRunEssence(b, input)).toBe(true);
    expect(settleRunEssence(b, input)).toBe(false);
    bankEssence(b, "kill", 99);
    expect(b.essenceEarned).toBe(150);
    expect(essenceLedgerTotal(b.essenceLedger)).toBe(150);
  });
});
