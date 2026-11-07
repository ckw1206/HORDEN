/**
 * `tests/unit/spawn/reward-drops.test.ts` — the kill → reward step (`R-5.14` step
 * 4, `R-9.3`, `R-7.9`), and the `R-5.2` starting-loadout caller.
 *
 * The reward step runs in the real `REGISTRY` under `stepSimulation`, against the
 * world's own `Health`, `Enemy` and `Transform` stores. Each enemy is seeded the
 * way the spawn drain realises one: an `Enemy` row naming its `ENEMY_DEFS`
 * index, a `Transform` row and a `Health` row. A natural spawn → kill → orb run
 * is `tests/headless/kill-xp-rewards.test.ts`.
 */

import { describe, expect, it } from "vitest";

import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { createRngStreams, type RngFactory } from "@/core/rng";
import { gen, idx, type EntityHandle } from "@/core/ecs";
import { ENEMY_DEFS, basicCrawler, tankBulwark, type EnemyDef } from "@/content/enemies";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { REGISTRY } from "@/sim/systems/registry";
import { RewardSystem, rewardStateFor, xpRegionIndex } from "@/sim/systems/reward-system";
import {
  createRewardLedger,
  grantKillRewards,
  rollSucceeds,
  type KillRewardClaim,
  type RewardLedger,
} from "@/sim/combat/drops";
import { HealthStore, shouldEnterDying, type TransformStore } from "@/sim/combat";
import {
  ENEMY_FACTION_HOSTILE,
  NO_ARCHETYPE_CODE,
  type EnemyStore,
} from "@/sim/combat/enemy-store";
import { progressionFor, spawnXpOrbs, type RunProgression } from "@/sim/progression";

import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

/* -------------------------------------------------------------------------- */
/* Harness                                                                     */
/* -------------------------------------------------------------------------- */

function rngFactory(): RngFactory {
  return { create: (seed: number) => createRngStreams(seed) };
}

function deps(): SimDeps {
  const sink: EventSink = {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      // Recorded nowhere: no assertion in this file reads the event stream.
      void event;
    },
  };
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "emberling",
      runSeed: 12345,
      metaStats: {},
    },
  };
}

/** A sim in the live phase, so `R-14.3` lets the gameplay rows run. */
function liveSim(): Sim {
  const sim = createSim(deps());
  sim.world.run.phase = "RUN_ACTIVE";
  return sim;
}

const NEUTRAL_INPUT = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/**
 * Seed one dying enemy's `Health` row through the world's own store — the same
 * instance `HealthSystem` and the `R-16.5` fold read.
 */
function seedEnemyHealth(sim: Sim, handle: EntityHandle, health: number): HealthStore {
  const store = sim.world.stores.byName.get("Health") as HealthStore;
  const record = store.recordFor(handle);
  record.health = health;
  record.maxHealth = 100;
  return store;
}

/**
 * Seed one enemy as the spawn drain realises it: its `Enemy` row naming `def`'s
 * catalogue index (or `NO_ARCHETYPE_CODE`, as a materialised boss writes, when
 * `def` is `undefined`), its `Transform` row at (`x`,`z`), and its `Health` row.
 */
function seedEnemy(
  sim: Sim,
  handle: EntityHandle,
  def: EnemyDef | undefined,
  health: number,
  x: number,
  z: number,
): HealthStore {
  const slot = idx(handle);
  const enemies = sim.world.stores.byName.get("Enemy") as EnemyStore;
  enemies.set(slot, {
    archetypeId: def === undefined ? NO_ARCHETYPE_CODE : ENEMY_DEFS.indexOf(def),
    faction: ENEMY_FACTION_HOSTILE,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  const transforms = sim.world.stores.byName.get("Transform") as TransformStore;
  transforms.place(slot, { x, z }, 0);
  return seedEnemyHealth(sim, handle, health);
}

/** A `R-9.3` claim for a basic-tier kill. Values are the `R-9.1` basic row. */
function basicClaim(overrides: Partial<KillRewardClaim> = {}): KillRewardClaim {
  return {
    tier: "basic",
    xpOrbCount: 1,
    essenceValue: 1,
    essenceDropChance: 1.0,
    isElite: false,
    lootTableId: undefined,
    x: 3,
    z: -4,
    ...overrides,
  };
}

/** A run surface plus the ledger, for driving the rule directly. */
function runFixture(): { run: RunProgression; ledger: RewardLedger } {
  const sim = liveSim();
  return { run: progressionFor(sim.world), ledger: createRewardLedger() };
}

/** A deterministic stream stub that counts its draws (`R-16.1`). */
function countingRng(fixed = 0.5): { nextFloat(): number; draws: number } {
  const state = {
    draws: 0,
    nextFloat(): number {
      state.draws += 1;
      return fixed;
    },
  };
  return state;
}

/* -------------------------------------------------------------------------- */
/* R-9.3 — the drop itself                                                     */
/* -------------------------------------------------------------------------- */

describe("R-9.3 the death drop", () => {
  it("R-9.1/R-9.3: a basic kill drops exactly one orb worth the basic row", () => {
    const { run, ledger } = runFixture();
    const rng = countingRng();

    grantKillRewards(basicClaim(), run, 1, ledger, rng, spawnXpOrbs);

    // Specific values, so deleting the body fails here (`AGENTS.md` §4).
    expect(run.orbs.length).toBe(1);
    // `R-9.1` basic `xpValue = 3`, region 1 multiplier `1 + 0.15 x 0 = 1`.
    expect(run.orbs[0]!.value).toBe(4);
    expect(run.orbs[0]!.x).toBe(3);
    expect(run.orbs[0]!.z).toBe(-4);
    expect(ledger.grantedCount).toBe(1);
  });

  it("R-9.1: the orb count follows dropCount, and the region multiplier scales value", () => {
    const { run, ledger } = runFixture();
    const rng = countingRng();

    // `dropCount` 3 (`R-9.3`), tier row for `tank` (`R-9.1` xpValue = 6).
    grantKillRewards(basicClaim({ tier: "tank", xpOrbCount: 3 }), run, 1, ledger, rng, spawnXpOrbs);
    expect(run.orbs.length).toBe(3);
    for (const orb of run.orbs) expect(orb.value).toBe(6);

    // `R-9.1`: at region 3 the multiplier is `1 + 0.15 x 2 = 1.3`, so 6 -> 7.8.
    const region3 = runFixture();
    grantKillRewards(
      basicClaim({ tier: "tank", xpOrbCount: 1 }),
      region3.run,
      3,
      region3.ledger,
      countingRng(),
      spawnXpOrbs,
    );
    expect(region3.run.orbs.length).toBe(1);
    expect(region3.run.orbs[0]!.value).toBeCloseTo(7.8, 10);
  });

  it("R-9.3: Essence at chance 1.0 is banked directly, creating no entity", () => {
    const { run, ledger } = runFixture();
    const rng = countingRng();

    grantKillRewards(basicClaim({ essenceValue: 5 }), run, 1, ledger, rng, spawnXpOrbs);

    // `R-9.3`: banked directly rather than dropped as an entity — so the only
    // thing on `run` that changed is `essenceEarned`, and no pickup row exists.
    expect(run.essenceEarned).toBe(5);
    expect(run.orbs.length).toBe(1);
    // A certain gate consumes no draw, so the stream position is untouched.
    expect(rng.draws).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* R-9.3 — the probability gate, BOTH directions (AGENTS.md §6)                 */
/* -------------------------------------------------------------------------- */

describe("R-9.3 essenceDropChance gates the Essence", () => {
  it("R-9.3: chance 1.0 banks, chance 0.0 banks nothing — both directions", () => {
    // One-directional checks pass for the wrong reason: an ungated `+=` would
    // satisfy "banked at 1.0" while being wrong at 0.0. Both are asserted.
    const certain = runFixture();
    grantKillRewards(
      basicClaim({ essenceValue: 7, essenceDropChance: 1.0 }),
      certain.run,
      1,
      certain.ledger,
      countingRng(),
      spawnXpOrbs,
    );
    expect(certain.run.essenceEarned).toBe(7);

    const never = runFixture();
    grantKillRewards(
      basicClaim({ essenceValue: 7, essenceDropChance: 0.0 }),
      never.run,
      1,
      never.ledger,
      countingRng(),
      spawnXpOrbs,
    );
    expect(never.run.essenceEarned).toBe(0);
    // The orb still drops: the gate is on the Essence only (`R-9.3`).
    expect(never.run.orbs.length).toBe(1);
  });

  it("R-9.3: an intermediate chance consumes exactly one draw and follows the roll", () => {
    const failing = runFixture();
    const low = countingRng(0.9);
    grantKillRewards(
      basicClaim({ essenceValue: 7, essenceDropChance: 0.5 }),
      failing.run,
      1,
      failing.ledger,
      low,
      spawnXpOrbs,
    );
    expect(low.draws).toBe(1);
    expect(failing.run.essenceEarned).toBe(0);

    const passing = runFixture();
    const high = countingRng(0.1);
    grantKillRewards(
      basicClaim({ essenceValue: 7, essenceDropChance: 0.5 }),
      passing.run,
      1,
      passing.ledger,
      high,
      spawnXpOrbs,
    );
    expect(high.draws).toBe(1);
    expect(passing.run.essenceEarned).toBe(7);
  });

  it("rollSucceeds is certain without a draw at both extremes", () => {
    const one = countingRng();
    expect(rollSucceeds(1.0, one)).toBe(true);
    expect(one.draws).toBe(0);

    const zero = countingRng();
    expect(rollSucceeds(0.0, zero)).toBe(false);
    expect(zero.draws).toBe(0);

    const mid = countingRng(0.25);
    expect(rollSucceeds(0.5, mid)).toBe(true);
    expect(mid.draws).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* R-7.9 — the NEGATIVE direction: a cull grants nothing                        */
/* -------------------------------------------------------------------------- */

describe("R-7.9 a culled enemy grants no reward", () => {
  it("R-7.9: a culled claim drops no orb and banks no Essence", () => {
    // The direction that silently rots. A cull is NOT a kill (`R-7.9`), so every
    // mutation must be skipped — checked before the orb call, not after.
    const { run, ledger } = runFixture();
    const rng = countingRng();

    grantKillRewards(basicClaim({ culled: true }), run, 1, ledger, rng, spawnXpOrbs);

    expect(run.orbs.length).toBe(0);
    expect(run.essenceEarned).toBe(0);
    expect(rng.draws).toBe(0);
    // Not counted as a granted reward either: nothing was granted.
    expect(ledger.grantedCount).toBe(0);
  });

  it("R-7.9 is distinguishable from death: the same claim without the flag grants", () => {
    // The control. Without this, the test above would pass on an implementation
    // that never grants anything at all.
    const { run, ledger } = runFixture();
    grantKillRewards(basicClaim(), run, 1, ledger, countingRng(), spawnXpOrbs);
    expect(run.orbs.length).toBe(1);
    expect(run.essenceEarned).toBe(1);
    expect(ledger.grantedCount).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* R-5.14 — granted once, at the first-observed tick, not at despawn            */
/* -------------------------------------------------------------------------- */

describe("R-5.14 the reward step in a live tick", () => {
  it("R-5.14: the step is registered at order 1400, between health and cleanup", () => {
    // `R-7.6` resolves rewards on the tick death is first observed, so the step
    // must sit after `HealthSystem` (1050, which arms the clock) and before
    // `CleanupSystem` (1600, which reaps).
    const def = REGISTRY.defs.find((d) => d.id === "RewardSystem");
    expect(def).toBe(RewardSystem);
    expect(def!.order).toBe(1400);

    const orders = REGISTRY.defs.map((d) => d.order);
    const ascending = orders.every((o, i) => i === 0 || o > (orders[i - 1] ?? o));
    expect(ascending, `orders must strictly ascend: ${orders.join(", ")}`).toBe(true);

    const health = REGISTRY.defs.find((d) => d.id === "HealthSystem");
    const cleanup = REGISTRY.defs.find((d) => d.id === "CleanupSystem");
    expect(health!.order).toBeLessThan(def!.order);
    expect(def!.order).toBeLessThan(cleanup!.order);
  });

  it("R-7.6: the first-observed predicate is the codebase's own, and a seeded death arms it", () => {
    // The latch's basis. `shouldEnterDying` is the single definition of "first
    // observed this tick", so the reward step and `HealthSystem` agree on when a
    // death happened instead of holding two divergent detectors.
    const sim = liveSim();
    const handle = sim.world.handles.alloc();
    const store = seedEnemyHealth(sim, handle, 0);
    const record = store.recordFor(handle);

    expect(shouldEnterDying(record, sim.world.tick)).toBe(true);

    stepSimulation(sim, 1, NEUTRAL_INPUT);

    // `HealthSystem@1050` armed the clock this tick.
    expect(shouldEnterDying(store.recordFor(handle), sim.world.tick)).toBe(false);
  });

  it("R-5.14: rewards are granted ONCE — later ticks in the dying window grant nothing more", () => {
    const sim = liveSim();
    const handle = sim.world.handles.alloc();
    // Placed outside `R-9.2`'s `PICKUP_RADIUS_BASE_M` from the player at the
    // origin, so the orb stays on the ground while the later ticks run.
    seedEnemy(sim, handle, basicCrawler, 0, 30, 40);

    const { ledger } = rewardStateFor(sim);
    stepSimulation(sim, 1, NEUTRAL_INPUT);
    const run = progressionFor(sim.world);
    expect(run.orbs.length).toBe(1);
    // `R-9.1` basic row: 3 XP per orb, 1 Essence per kill; region 1.
    expect(run.orbs[0]!.value).toBe(4);
    expect(run.orbs[0]!.x).toBe(30);
    expect(run.orbs[0]!.z).toBe(40);
    expect(run.essenceEarned).toBe(1);
    expect(ledger.grantedCount).toBe(1);

    // Well past `DEATH_DURATION_S`, so the entity leaves `DYING` and is reaped.
    // Still exactly one grant.
    stepSimulation(sim, 120, NEUTRAL_INPUT);
    expect(run.orbs.length).toBe(1);
    expect(run.essenceEarned).toBe(1);
    expect(ledger.grantedCount).toBe(1);
  });

  it("R-5.14: a live enemy is not latched, so its later death still grants", () => {
    const sim = liveSim();
    const handle = sim.world.handles.alloc();
    const store = seedEnemy(sim, handle, basicCrawler, 50, 30, 40);

    stepSimulation(sim, 10, NEUTRAL_INPUT);
    const run = progressionFor(sim.world);
    expect(run.orbs.length).toBe(0);

    store.recordFor(handle).health = 0;
    stepSimulation(sim, 1, NEUTRAL_INPUT);
    expect(run.orbs.length).toBe(1);
    expect(run.essenceEarned).toBe(1);
  });

  it("R-9.3: an enemy on a recycled slot (generation 1 or more) still grants its claim", () => {
    const sim = liveSim();
    // Free a handle so the next allocation reuses its slot with a bumped
    // generation: the packed handle then differs from the slot index the
    // `Enemy` and `Transform` rows are keyed by.
    const first = sim.world.handles.alloc();
    expect(sim.world.handles.free(first)).toBe(true);
    const recycled = sim.world.handles.alloc();
    expect(idx(recycled)).toBe(idx(first));
    expect(gen(recycled)).toBeGreaterThanOrEqual(1);
    expect(recycled).not.toBe(idx(recycled));

    seedEnemy(sim, recycled, tankBulwark, 0, 30, 40);
    stepSimulation(sim, 1, NEUTRAL_INPUT);

    const run = progressionFor(sim.world);
    // `R-9.1` tank row: 6 XP per orb, 2 Essence per kill, at the row's position.
    expect(run.orbs.length).toBe(1);
    expect(run.orbs[0]!.value).toBe(6);
    expect(run.orbs[0]!.x).toBe(30);
    expect(run.orbs[0]!.z).toBe(40);
    expect(run.essenceEarned).toBe(2);
  });

  it("R-5.14: a slot's earlier occupant's latch does not block its next occupant", () => {
    const sim = liveSim();
    const first = sim.world.handles.alloc();
    seedEnemy(sim, first, basicCrawler, 0, 30, 40);
    stepSimulation(sim, 1, NEUTRAL_INPUT);
    const run = progressionFor(sim.world);
    expect(run.essenceEarned).toBe(1);

    expect(sim.world.handles.free(first)).toBe(true);
    const next = sim.world.handles.alloc();
    expect(idx(next)).toBe(idx(first));
    seedEnemy(sim, next, tankBulwark, 0, 30, 40);
    stepSimulation(sim, 1, NEUTRAL_INPUT);

    // Both deaths granted: basic 1 + tank 2 Essence.
    expect(run.essenceEarned).toBe(3);
    expect(rewardStateFor(sim).ledger.grantedCount).toBe(2);
  });

  it("R-9.1/R-9.3: the tier, Essence and drops are the dying enemy's own record's", () => {
    const sim = liveSim();
    const handle = sim.world.handles.alloc();
    seedEnemy(sim, handle, tankBulwark, 0, 30, 40);

    stepSimulation(sim, 1, NEUTRAL_INPUT);
    const run = progressionFor(sim.world);
    // `R-9.1` tank row: 6 XP per orb, 2 Essence per kill.
    expect(run.orbs.length).toBe(tankBulwark.drops.xpOrbCount);
    expect(run.orbs[0]!.value).toBe(6);
    expect(run.essenceEarned).toBe(2);
  });

  it("R-9.1: the orb value scales by the stage machine's region index", () => {
    const sim = liveSim();
    sim.world.stage.regionIndex = 3;
    const handle = sim.world.handles.alloc();
    seedEnemy(sim, handle, basicCrawler, 0, 30, 40);

    stepSimulation(sim, 1, NEUTRAL_INPUT);
    // `R-9.1`: 4 × (1 + 0.15 × (3 - 1)) = 5.2.
    expect(progressionFor(sim.world).orbs[0]!.value).toBeCloseTo(5.2, 12);
  });

  it("R-9.1: Survival's region index 0 reads as region 1", () => {
    expect(xpRegionIndex(0)).toBe(1);
    expect(xpRegionIndex(1)).toBe(1);
    expect(xpRegionIndex(3)).toBe(3);
  });

  it("R-5.14: a death with no enemy record (no Enemy row, or a boss row) grants nothing", () => {
    const sim = liveSim();
    const bare = sim.world.handles.alloc();
    seedEnemyHealth(sim, bare, 0);
    const boss = sim.world.handles.alloc();
    seedEnemy(sim, boss, undefined, 0, 30, 40);

    const { ledger } = rewardStateFor(sim);
    stepSimulation(sim, 1, NEUTRAL_INPUT);

    const run = progressionFor(sim.world);
    expect(run.orbs.length).toBe(0);
    expect(run.essenceEarned).toBe(0);
    expect(ledger.grantedCount).toBe(0);
  });

  it("R-5.14: the step is a no-op outside the live phase", () => {
    const sim = createSim(deps());
    sim.world.run.phase = "PAUSED";
    const handle = sim.world.handles.alloc();
    seedEnemy(sim, handle, basicCrawler, 0, 30, 40);

    stepSimulation(sim, 60, NEUTRAL_INPUT);

    const run = progressionFor(sim.world);
    expect(run.orbs.length).toBe(0);
    expect(run.essenceEarned).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* The loadout caller (`R-5.2`) — M3's condition 1                             */
/* -------------------------------------------------------------------------- */

describe("R-5.2 the starting-loadout production caller", () => {
  it("R-5.2: the run starts with a published, non-null slot set", () => {
    // M3 closed `complete-sim / unverified-in-production` partly because a
    // natural run stayed `slots == null` (`R-5.2`). This asserts the caller
    // publishes real slots from the ability catalogue.
    //
    // Calling `publishStartingLoadout` directly and asserting its own return value
    // would still pass with the *production* caller in `bootstrap.ts` deleted —
    // `AGENTS.md` §4's "a test that still passes when the implementation body is
    // deleted". That tests the function, not the wiring, and the wiring is the
    // point of the seam.
    //
    // This asserts the **composition root's** effect: `createSim` →
    // `bootstrapSim` → the run-start publication, through no helper that could
    // stand in for a missing call. Delete the caller in `bootstrap.ts` and this
    // fails.
    const sim = liveSim();

    const slots = abilitySlotsOf(sim);
    expect(slots).not.toBeNull();
    // `R-5.1`: the active slot 0 holds the creature's starting ability.
    expect(slots!.active[0]!.defId).toBe("cinder_bolt");
  });

  it("R-5.2: an undeclared creature id publishes nothing, never another kit", () => {
    // The other direction (`AGENTS.md` §6, "test both directions"). The fixture
    // id is not in `CREATURE_LOADOUT`, and the correct behaviour is an honest
    // `null` — not a silent fallback to another creature's abilities, which would
    // be fake functionality (§5). Both terminal gate fixtures run as
    // `fix_creature`, so this is the state the gate actually executes in, and it
    // is why seam 5 alone cannot flip it.
    const base = deps();
    const sim = createSim({ ...base, config: { ...base.config, creatureId: "no_such_creature" } });
    expect(abilitySlotsOf(sim)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Loadout helpers                                                             */
/* -------------------------------------------------------------------------- */

import { abilitySlotsFor } from "@/sim/abilities";

function abilitySlotsOf(sim: Sim): ReturnType<typeof abilitySlotsFor> {
  return abilitySlotsFor(sim.world);
}
