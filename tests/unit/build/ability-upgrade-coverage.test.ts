/** D-711: every skill a card grants, if it has levels to climb, has a card to climb them (R-10.1). */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { UPGRADE_DEFS } from "@/content/upgrades";

describe("D-711: level-up cards", () => {
  it("exist for every granted ability with a level track", () => {
    const defs = abilityDefsById(ABILITY_DEFS);
    const raised = new Set<string>();
    const granted = new Set<string>();
    for (const up of UPGRADE_DEFS) {
      for (const e of up.effects) {
        if (e.kind === "abilityUpgrade") raised.add(e.abilityId);
        if (e.kind === "grantAbility") granted.add(e.abilityId);
      }
    }
    const missing = [...granted].filter(
      (id) => (defs.get(id)?.levelMax ?? 1) > 1 && !raised.has(id),
    );
    expect(missing).toEqual([]);
  });
});
