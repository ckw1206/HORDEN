/**
 * `R-7.1` — the player's `maxHealth` is `baseMaxHealth × (1 + ΣmaxHealthPct) +
 * ΣmaxHealthFlat`, re-derived when an upgrade lands, and a higher ceiling does not
 * heal. `R-7.10` — a heal is scaled by `healingEffectiveness`.
 */
import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { attrDamage, attrMaxHealth } from "@/content/upgrades";
import { PLAYER_BASE_HEALTH, type HealthStore, type StatKey } from "@/sim/combat";
import { healPlayer, playerHandleOf, syncPlayerMaxHealth } from "@/sim/player";
import {
  runHealingEffectiveness,
  runMaxHealthFlat,
  runMaxHealthPct,
  startRunLoadout,
} from "@/sim/progression";
import { applyLevelUpSelection } from "@/sim/systems/level-up-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function classic(): SimHarness {
  const h = makeSim({
    content: createFixtureSpec(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  startRunLoadout(h.sim.world, cinderBolt);
  return h;
}

function playerHealth(h: SimHarness) {
  const store = h.sim.world.stores.byName.get("Health") as HealthStore;
  return store.peek(playerHandleOf(h.sim.world)!)!;
}

/** Carry the run's max-health sums onto the player, as the level-up seam does. */
function sync(h: SimHarness): void {
  const run = h.sim.world.progression;
  syncPlayerMaxHealth(h.sim.world, runMaxHealthPct(run), runMaxHealthFlat(run));
}

/** Heal the player with the run's effectiveness, as a heal source would. */
function heal(h: SimHarness, amount: number): void {
  healPlayer(h.sim.world, amount, runHealingEffectiveness(h.sim.world.progression));
}

function take(h: SimHarness, upgradeDefId: string, times = 1): void {
  for (let i = 0; i < times; i += 1) {
    applyLevelUpSelection(h.sim, h.sim.world.progression, { kind: "apply", upgradeDefId });
  }
}

function push(h: SimHarness, stat: StatKey, op: "flat" | "pctAdd", value: number): void {
  const run = h.sim.world.progression;
  run.modifiers.push({
    id: run.nextModifierId,
    sourceKind: "runUpgrade",
    sourceId: "test",
    stat,
    op,
    value,
  });
  run.nextModifierId += 1;
}

describe("R-7.1 player max health from the in-run stat sheet", () => {
  it("R-7.1: with no attribute taken maxHealth is exactly PLAYER_BASE_HEALTH", () => {
    const h = classic();
    expect(playerHealth(h).maxHealth).toBe(PLAYER_BASE_HEALTH);
  });

  it("R-7.1: taking up_attr_max_health raises maxHealth by exactly 8% and does not heal", () => {
    const h = classic();
    const record = playerHealth(h);
    expect(record.health).toBe(PLAYER_BASE_HEALTH);

    take(h, attrMaxHealth.id);

    expect(record.maxHealth).toBe(PLAYER_BASE_HEALTH * (1 + 0.08));
    // The ceiling rose; the current health did not follow it.
    expect(record.health).toBe(PLAYER_BASE_HEALTH);
    expect(record.health).toBeLessThan(record.maxHealth);
  });

  it("R-7.1: a wounded player keeps exactly the health it had when the ceiling rises", () => {
    const h = classic();
    const record = playerHealth(h);
    record.health = 37.5;

    take(h, attrMaxHealth.id, 2);

    expect(record.maxHealth).toBe(PLAYER_BASE_HEALTH * (1 + (0.08 + 0.08)));
    expect(record.health).toBe(37.5);
  });

  it("R-7.1: percent and flat sums combine as base × (1 + Σpct) + Σflat", () => {
    const h = classic();
    push(h, "maxHealthPct", "pctAdd", 0.5);
    push(h, "maxHealthFlat", "flat", 25);
    sync(h);
    expect(playerHealth(h).maxHealth).toBe(PLAYER_BASE_HEALTH * 1.5 + 25);
  });

  it("R-7.1: a different attribute leaves maxHealth unchanged", () => {
    const h = classic();
    take(h, attrDamage.id, 3);
    expect(playerHealth(h).maxHealth).toBe(PLAYER_BASE_HEALTH);
  });

  it("R-7.1: a ceiling that falls below the current health pulls health down to it", () => {
    const h = classic();
    const record = playerHealth(h);
    push(h, "maxHealthFlat", "flat", 50);
    sync(h);
    record.health = PLAYER_BASE_HEALTH + 50;

    h.sim.world.progression.modifiers.length = 0;
    sync(h);

    expect(record.maxHealth).toBe(PLAYER_BASE_HEALTH);
    expect(record.health).toBe(PLAYER_BASE_HEALTH);
  });
});

describe("R-7.10 healing effectiveness", () => {
  it("R-7.10: with no modifier a heal applies at 1.0 and is clamped to maxHealth", () => {
    const h = classic();
    const record = playerHealth(h);
    record.health = 40;
    heal(h, 10);
    expect(record.health).toBe(50);
    heal(h, 1000);
    expect(record.health).toBe(record.maxHealth);
  });

  it("R-7.10: healingEffectiveness +50% scales a heal of 10 to 15", () => {
    const h = classic();
    const record = playerHealth(h);
    record.health = 40;
    push(h, "healingEffectiveness", "pctAdd", 0.5);
    heal(h, 10);
    expect(record.health).toBe(55);
  });

  it("R-7.10: a heal does not revive a dead player, whatever its effectiveness", () => {
    const h = classic();
    const record = playerHealth(h);
    record.health = 0;
    push(h, "healingEffectiveness", "pctAdd", 1);
    heal(h, 10);
    expect(record.health).toBe(0);
  });
});
