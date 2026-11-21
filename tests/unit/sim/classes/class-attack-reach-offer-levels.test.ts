/**
 * `R-20.13` — the level a level-up candidate's range is resolved at: an owned ability's next
 * level, and an evolution output's `outputStartLevel`. `wheeling_blade` is the one shipped
 * ability with a range track step (level 3), so the catalogues are extended here with an
 * `AbilityUpgrade` for it and an evolution that outputs it at level 3.
 */
import { describe, expect, it, vi } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import type { EvolutionDef } from "@/content/evolutions";
import type { UpgradeDef } from "@/content/upgrades";
import type { AbilityDefId, UpgradeDefId } from "@/core/ids";
import { createUiProjection, publishUiProjection } from "@/sim";
import { abilitySlotsFor, assignActiveSlot, createAbilityInstance } from "@/sim/abilities";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim } from "../../../harness/make-sim";

vi.mock("@/content/upgrades", async (importActual) => {
  const actual = await importActual<typeof import("@/content/upgrades")>();
  const levelUp: UpgradeDef = actual.abilityUpgrade(
    "wheeling_blade",
    "wheeling_blade",
    "Wheeling Blade +",
    "Improves Wheeling Blade.",
    "迴旋刃 +",
    "強化迴旋刃。",
  );
  const evolve: UpgradeDef = {
    ...levelUp,
    id: "up_evo_wheel_fixture" as UpgradeDef["id"],
    category: "Special",
    prerequisites: [],
    effects: [{ kind: "evolution", evolutionId: "evo_wheel_fixture" }],
  };
  return { ...actual, UPGRADE_DEFS: [...actual.UPGRADE_DEFS, levelUp, evolve] };
});

vi.mock("@/content/evolutions", async (importActual) => {
  const actual = await importActual<typeof import("@/content/evolutions")>();
  const base = actual.evoRootNetwork;
  const wheel: EvolutionDef = {
    ...base,
    id: "evo_wheel_fixture",
    recipe: { ...base.recipe, outputAbilityDefId: "wheeling_blade" as AbilityDefId },
    outputStartLevel: 3,
    ingredientUpgradeIds: ["up_evo_wheel_fixture"],
  };
  return { ...actual, EVOLUTION_DEFS: [...actual.EVOLUTION_DEFS, wheel] };
});

const WHEELING_BLADE = abilityDefsById(ABILITY_DEFS).get("wheeling_blade")!;

describe("R-20.13 the level a candidate's range is resolved at", () => {
  it("R-20.13: an owned ability's upgrade and an evolution output show the level-3 range", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc417_0016,
      mode: "classic",
      creatureId: "thornback",
      difficulty: "Normal",
    });
    h.step(1);
    const world = h.sim.world;
    assignActiveSlot(abilitySlotsFor(world)!, createAbilityInstance(WHEELING_BLADE, 1, 2));
    world.progression.tunings = [];
    world.progression.openOffer = [
      {
        upgradeDefId: "up_ability_wheeling_blade" as UpgradeDefId,
        rarity: "Common",
        drawnIndex: 0,
      },
      { upgradeDefId: "up_evo_wheel_fixture" as UpgradeDefId, rarity: "Common", drawnIndex: 1 },
    ];
    world.progression.openOfferSource = "level";
    world.progression.levelUpState = "LU_PRESENT";
    world.run.phase = "LEVEL_UP";
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    expect(WHEELING_BLADE.range).toBe(10);
    expect(out.choice?.rangesM).toEqual([12, 12]);
  });
});
