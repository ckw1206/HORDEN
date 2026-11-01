import { describe, expect, it } from "vitest";
import { pyreCataclysm, ULTIMATE_KEY } from "@/content/abilities";
import { INPUT_BUTTON } from "@/core/input";
import type { SessionPhase } from "@/core/content-enums";
import { createAbilityInstance, isUltimateUsable, ULTIMATE_SLOT } from "@/sim/abilities";

/**
 * `R-5.15` — the ultimate: exactly one per creature, default key `R`, `manual`
 * trigger, a dedicated slot, never on the automatic path, and blocked in the
 * phases the rule names. The automatic-path half is T42's
 * (`ability-firing.test.ts`); this file covers the key default, the dedicated
 * slot, and the trigger/blocking predicate, without duplicating T42's gate.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

const ULTIMATE = createAbilityInstance(pyreCataclysm, ULTIMATE_SLOT, 1);

describe("R-5.15 ultimate", () => {
  it("R-5.15: the default ultimate key is R", () => {
    expect(ULTIMATE_KEY).toBe("R");
  });

  it("R-5.15: the ultimate has an input action bit of its own (INPUT_BUTTON.ULTIMATE)", () => {
    expect(INPUT_BUTTON.ULTIMATE).toBe(1 << 2);
  });

  it("R-5.15: the ultimate record uses trigger manual and its own slot", () => {
    expect(pyreCataclysm.trigger).toBe("manual");
    expect(pyreCataclysm.isUltimate).toBe(true);
    expect(ULTIMATE.slotIndex).toBe(ULTIMATE_SLOT);
  });

  it("R-5.15: a manual ultimate is not automatic, so it is never ready on the automatic path", () => {
    expect(ULTIMATE.firesAutomatically).toBe(false);
    expect(isUltimateUsable(ULTIMATE, "RUN_ACTIVE", false)).toBe(true);
  });

  it("R-5.15: the ultimate is blocked in LEVEL_UP, PAUSED and BOSS_INTRO", () => {
    const blocked: SessionPhase[] = ["LEVEL_UP", "PAUSED", "BOSS_INTRO"];
    for (const phase of blocked) {
      expect(isUltimateUsable(ULTIMATE, phase, false), `phase ${phase}`).toBe(false);
    }
  });

  it("R-5.15: the ultimate is blocked while the owner is frozen", () => {
    expect(isUltimateUsable(ULTIMATE, "RUN_ACTIVE", true)).toBe(false);
  });

  it("R-5.15: the predicate rejects an automatic instance — only a manual trigger is an ultimate", () => {
    const interval = createAbilityInstance(
      { ...pyreCataclysm, trigger: "interval", isUltimate: false },
      0,
      1,
    );
    expect(interval.firesAutomatically).toBe(true);
    expect(isUltimateUsable(interval, "RUN_ACTIVE", false)).toBe(false);
  });
});
