import { describe, expect, it } from "vitest";
import {
  ATTRIBUTE_LEVEL_MAX,
  attrMaxHealth,
  PASSIVE_LEVEL_MAX,
  SPECIAL_LEVEL_MAX,
} from "@/content/upgrades";
import { ABILITY_LEVEL_MAX, ABILITY_LEVEL_MAX_EVOLVED, cinderBolt } from "@/content/abilities";
import { maxLevelForCategory } from "@/content/registry";
import { createStartingLoadout } from "@/sim/abilities";
import { applyUpgrade, createUpgradeApplicationState } from "@/sim/upgrades";

/**
 * `R-10.8` — the level caps: `ABILITY_LEVEL_MAX = 5` (evolved may be 6),
 * `ATTRIBUTE_LEVEL_MAX = 10`, `PASSIVE_LEVEL_MAX = 8`, Specials single-level
 * unless overridden. The caps are enforced at content load; `applyUpgrade` must
 * refuse an application at the def's cap.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */
describe("R-10.8 level caps", () => {
  it("R-10.8: the documented caps are 5 / 6 evolved / 10 / 8 / 1", () => {
    expect(ABILITY_LEVEL_MAX).toBe(5);
    expect(ABILITY_LEVEL_MAX_EVOLVED).toBe(6);
    expect(ATTRIBUTE_LEVEL_MAX).toBe(10);
    expect(PASSIVE_LEVEL_MAX).toBe(8);
    expect(SPECIAL_LEVEL_MAX).toBe(1);
  });

  it("R-10.8: maxLevelForCategory maps each category to its cap", () => {
    expect(maxLevelForCategory("Attribute")).toBe(ATTRIBUTE_LEVEL_MAX);
    expect(maxLevelForCategory("Passive")).toBe(PASSIVE_LEVEL_MAX);
    expect(maxLevelForCategory("Special")).toBe(SPECIAL_LEVEL_MAX);
    expect(maxLevelForCategory("AbilityUpgrade")).toBe(ABILITY_LEVEL_MAX);
    expect(maxLevelForCategory("NewAbility")).toBe(SPECIAL_LEVEL_MAX);
  });

  it("R-10.8: applyUpgrade refuses an application once the def is at its cap", () => {
    let selection = 1;
    const events: unknown[] = [];
    const state = createUpgradeApplicationState({
      slots: createStartingLoadout(cinderBolt, null, null),
      baseMaxHealth: 100,
      emit: (e) => events.push(e),
      abilityDef: () => undefined,
    });
    // Apply the attribute up to its cap.
    for (let i = 0; i < ATTRIBUTE_LEVEL_MAX; i += 1) {
      applyUpgrade(state, attrMaxHealth, {
        upgradeDefId: attrMaxHealth.id,
        selectionId: selection++,
      });
    }
    expect(state.modifiers).toHaveLength(ATTRIBUTE_LEVEL_MAX);

    // The next application is at the cap: a no-op (R-10.8, R-10.6).
    applyUpgrade(state, attrMaxHealth, {
      upgradeDefId: attrMaxHealth.id,
      selectionId: selection++,
    });
    expect(state.modifiers).toHaveLength(ATTRIBUTE_LEVEL_MAX);
  });
});
