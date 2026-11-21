/**
 * The small pure parts of `app/run`: the seed source (R-1.2) and the projection copy that
 * keeps the store's immutability contract (`ui/store`) against the sim's reused object.
 */
import { describe, expect, it } from "vitest";
import { copyProjection, newRunSeed } from "@/app/run";
import { createUiProjection } from "@/sim";
import type { UiProjection } from "@/core/contracts";

describe("newRunSeed (R-1.2)", () => {
  it("returns the session RNG's u32, whatever it is", () => {
    for (const value of [0, 1, 0xc1a5_51c0, 0xffff_ffff]) {
      const seed = newRunSeed({
        getRandomValues(array) {
          array[0] = value;
          return array;
        },
      });
      expect(seed).toBe(value);
    }
  });

  it("two draws from the real source differ (the seed is random per run)", () => {
    const seeds = new Set<number>();
    for (let i = 0; i < 8; i += 1) seeds.add(newRunSeed());
    expect(seeds.size).toBeGreaterThan(1);
  });
});

function filled(): UiProjection {
  const source = createUiProjection();
  source.phase = "LEVEL_UP";
  source.hp = 7;
  source.stun = { left: 0.3, max: 0.6 };
  source.activeAbilities = [
    { slotIndex: 0, abilityId: "a", level: 2, cooldownLeft: 1, cooldownMax: 2 },
  ];
  source.boss = { handle: 5 as never, phase: 1, hp: 9, hpMax: 10, displayName: "", enraged: false };
  source.choice = {
    source: "level",
    level: 2,
    rerolls: 1,
    banishes: 0,
    candidates: [{ upgradeDefId: "u" as never, rarity: "Common", drawnIndex: 0 }],
    rangesM: [12],
  };
  source.round = { index: 3, event: { id: "dawn-blessing", remainingS: 4, durationS: 10 } };
  return source;
}

describe("copyProjection", () => {
  it("copies every field, including the optional blocks", () => {
    const source = filled();
    expect(copyProjection(source)).toEqual(source);
  });

  it("shares no mutable object with the source, so the sim's in-place refill cannot reach the store", () => {
    const source = filled();
    const copy = copyProjection(source);
    source.hp = 0;
    source.activeAbilities[0]!.level = 99;
    source.ultimate.ready = true;
    source.boss!.hp = 0;
    source.choice!.candidates[0]!.rarity = "Legendary";
    source.choice!.candidates.length = 0;
    expect(copy.choice!.rangesM).not.toBe(source.choice!.rangesM);
    source.choice!.rangesM![0] = 99;
    source.round!.index = 9;
    source.round!.event!.remainingS = 0;
    source.stun!.left = 0;
    expect(copy.hp).toBe(7);
    expect(copy.stun).toEqual({ left: 0.3, max: 0.6 });
    expect(copy.activeAbilities[0]!.level).toBe(2);
    expect(copy.ultimate.ready).toBe(false);
    expect(copy.boss!.hp).toBe(9);
    expect(copy.choice!.candidates).toHaveLength(1);
    expect(copy.choice!.candidates[0]!.rarity).toBe("Common");
    expect(copy.choice!.rangesM).toEqual([12]);
    expect(copy.round).toEqual({
      index: 3,
      event: { id: "dawn-blessing", remainingS: 4, durationS: 10 },
    });
  });

  it("carries the round index, the round event and a round choice's roundIndex (R-19.1, R-19.10)", () => {
    const source = createUiProjection();
    source.round = { index: 2 };
    source.choice = {
      source: "round",
      level: 5,
      roundIndex: 2,
      rerolls: 0,
      banishes: 0,
      candidates: [],
    };
    const copy = copyProjection(source);
    expect(copy.round).toEqual({ index: 2 });
    expect("event" in copy.round!).toBe(false);
    expect(copy.choice!.roundIndex).toBe(2);
    expect(
      copyProjection({ ...source, choice: { ...source.choice, source: "level" } }).choice,
    ).toEqual({
      ...source.choice,
      source: "level",
    });
  });

  it("leaves boss and choice absent when the source has none", () => {
    const copy = copyProjection(createUiProjection());
    expect("boss" in copy).toBe(false);
    expect("choice" in copy).toBe(false);
    expect("round" in copy).toBe(false);
  });
});
