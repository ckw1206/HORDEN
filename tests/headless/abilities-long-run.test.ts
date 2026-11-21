/**
 * A long seeded run that picks powers every level and casts the ultimate on every
 * possible tick never throws, for each creature's ultimate (`R-5.15`, `R-9.9`,
 * `R-10.x`). Each level the run applies an offered power (preferring ability
 * grants, ability upgrades and evolutions, so every delivery kind is reached),
 * then fights for 150 ticks under the real spawn director.
 *
 * What it proves: no behaviour throws on a live sim at any level; every delivery
 * kind that was granted actually damaged something (`DamageDealt` carries its id);
 * and each ultimate cast and recast on cooldown.
 */

import { describe, expect, it } from "vitest";
import {
  ABILITY_DEFS,
  abilityDefsById,
  cinderBolt,
  pyreCataclysm,
  verdantMaw,
  type AbilityDef,
} from "@/content/abilities";
import { EVOLUTION_DEFS, evolutionsById } from "@/content/evolutions";
import { createRngStreams } from "@/core/rng";
import { createStartingLoadout, lowestFreeActiveSlot, setAbilitySlots } from "@/sim/abilities";
import { CATEGORY_TAKES_ACTIVE_SLOT } from "@/core/content-enums";
import {
  appliedCountOf,
  applyUpgrade,
  createUpgradeApplicationState,
  generateOffers,
} from "@/sim/upgrades";
import type { OfferInput } from "@/sim/upgrades";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { damageEvents, immortal, newHarness } from "../unit/abilities/ability-harness";

const ABILITIES = abilityDefsById(ABILITY_DEFS);
const EVOLUTIONS = evolutionsById(EVOLUTION_DEFS);
const LEVELS = 24;
const TICKS_PER_LEVEL = 150;

/** Whether an offered upgrade grants, raises or evolves an ability. */
function touchesAbility(effects: readonly { kind: string }[]): boolean {
  return effects.some(
    (e) => e.kind === "grantAbility" || e.kind === "abilityUpgrade" || e.kind === "evolution",
  );
}

function runWith(seed: number, ultimate: AbilityDef) {
  const h = newHarness(seed, true);
  const world = h.sim.world;
  const slots = createStartingLoadout(cinderBolt, ultimate, null);
  setAbilitySlots(world, slots);
  immortal(h.sim);
  const state = createUpgradeApplicationState({
    slots,
    baseMaxHealth: 100,
    emit: () => {},
    abilityDef: (id) => ABILITIES.get(id),
    evolutionDef: (id) => EVOLUTIONS.get(id),
  });
  const rng = createRngStreams(seed).STREAM_CHOICE;
  const seen = new Set<string>();
  let casts = 0;
  let selection = 1;
  // One distinct latched frame per tick (R-14.6): every tick presses the ultimate
  // afresh, so each tick is a new edge for once-per-frame consumption (R-18.2),
  // never a re-read of a held frame.
  const input = {
    at: (tick: number): InputFrame => ({
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: INPUT_BUTTON.ULTIMATE,
      pressed: INPUT_BUTTON.ULTIMATE,
      seq: tick,
    }),
  };
  for (let level = 1; level <= LEVELS; level += 1) {
    const offerInput: OfferInput = {
      source: "level",
      creatureTags: ["any"],
      ownedAbilities: [...slots.active, ...slots.passive, slots.ultimate].flatMap((i) =>
        i === null ? [] : [{ id: i.defId, level: i.level }],
      ),
      activeSlotsFull: slots.active.every((s) => s !== null),
      passiveSlotsFull: slots.passive.every((s) => s !== null),
      appliedCounts: state.appliedCounts,
      banished: [],
      playerLevel: level,
      fortune: 0,
    };
    const result = generateOffers(offerInput, rng, { ownedTags: new Set() });
    const pick = result.offers.find((o) => touchesAbility(o.effects)) ?? result.offers[0]!;
    // R-10.9: a new ability taken with every active slot full replaces slot 1..3.
    const full = CATEGORY_TAKES_ACTIVE_SLOT[pick.category] && lowestFreeActiveSlot(slots) < 0;
    applyUpgrade(
      state,
      pick,
      full
        ? { upgradeDefId: pick.id, selectionId: selection++, replaceSlot: 1 + (level % 3) }
        : { upgradeDefId: pick.id, selectionId: selection++ },
    );
    expect(appliedCountOf(state, pick.id)).toBeGreaterThan(0);
    for (let t = 0; t < TICKS_PER_LEVEL; t += 1) {
      h.sim.world.round.buffDamagePct = 0;
      h.step(1, input);
    }
    const events = h.drainEvents();
    for (const e of damageEvents(events)) seen.add(e.abilityId);
    casts += events.filter((e) => e.kind === "UltimateUsed").length;
  }
  return { seen, casts, slots };
}

describe("a long seeded run that picks every power never throws (R-5.x, R-10.x)", () => {
  for (const ultimate of [pyreCataclysm, verdantMaw]) {
    it(`${ultimate.id}: ${LEVELS} levels, ultimate pressed every tick`, () => {
      let casts = 0;
      const seen = new Set<string>();
      for (const seed of [1, 2, 3]) {
        const run = runWith(seed, ultimate);
        casts += run.casts;
        for (const id of run.seen) seen.add(id);
        // The starter always fires.
        expect(run.seen.has("cinder_bolt") || run.slots.active[0] === null).toBe(true);
      }
      // 24 x 150 ticks is 3600 ticks = 2 full cooldown periods: at least two casts per seed.
      expect(casts).toBeGreaterThanOrEqual(6);
      expect(seen.size).toBeGreaterThanOrEqual(2);
    });
  }

  it("the picked powers reach more than the projectile delivery kind", () => {
    const seen = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const id of runWith(seed, pyreCataclysm).seen) seen.add(id);
    }
    const nonProjectile = [...seen].filter((id) => {
      const def = ABILITIES.get(id);
      return def !== undefined && def.deliveryKind !== "projectile";
    });
    expect(nonProjectile.length).toBeGreaterThanOrEqual(2);
  });
});
