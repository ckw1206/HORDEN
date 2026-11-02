/**
 * `tests/unit/spawn/reward-drops.test.ts` — the kill → reward step (`R-5.14` step
 * 4, `R-9.3`, `R-7.9`), and the `R-5.2` starting-loadout caller.
 *
 * **What is genuinely exercised.** The real `HealthStore` on a real `World`, the
 * real `R-7.6` death predicate (`shouldEnterDying`), the real latch, the real
 * `spawnXpOrbs`, the real Essence bank, and the reward step registered in the
 * real `REGISTRY` — so `stepSimulation` drives it.
 *
 * **What is NOT, stated up front because it is the whole point of the task's
 * honesty clause.** There is no enemy pool and no enemy component store
 * (measured: `createM2ComponentStores` registers only `Health`, `Projectile`,
 * `StatusEffects`, `Summon`), so a **natural spawn → death run cannot exist**.
 * The enemy *health row* is seeded through `world.stores.byName` — the
 * codebase's own sanctioned seam (`tests/determinism/replay-harness.ts:229`)
 * — and everything downstream of it is real. **No fake enemy source, no pool,
 * and no invented tier is used anywhere in this file.**
 */

import { describe, expect, it } from "vitest";

import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { createRngStreams, type RngFactory } from "@/core/rng";
import type { EntityHandle } from "@/core/ecs";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { REGISTRY } from "@/sim/systems/registry";
import { RewardSystem } from "@/sim/systems/reward-system";
import { rewardStateFor } from "@/sim/systems/reward-system";
import {
  createRewardLedger,
  grantKillRewards,
  rollSucceeds,
  type KillRewardClaim,
  type RewardLedger,
} from "@/sim/combat/drops";
import { HealthStore, shouldEnterDying } from "@/sim/combat";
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
    expect(run.orbs[0]!.value).toBe(3);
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
    seedEnemyHealth(sim, handle, 0);

    const { ledger, pending } = rewardStateFor(sim);
    // Placed **outside** `R-9.2`'s `PICKUP_RADIUS_BASE_M` from the player at the
    // origin, so the orb is still live when the later ticks run. Measured: a
    // drop at distance < 2.5 is collected on the next collection pass and its XP
    // is absorbed, which would make `orbs.length` fall for the *right* reason and
    // this test read as a spurious failure.
    pending.claims.set(handle, basicClaim({ x: 30, z: 40 }));

    stepSimulation(sim, 1, NEUTRAL_INPUT);
    const run = progressionFor(sim.world);
    expect(run.orbs.length).toBe(1);
    expect(run.essenceEarned).toBe(1);
    expect(ledger.grantedCount).toBe(1);

    // Run WELL past `DEATH_DURATION_S` (0.4 s = 24 ticks at 1/60) so the entity
    // leaves `DYING` and would be reaped. Still exactly one grant: no second orb,
    // no second Essence, and the latch count is unchanged.
    stepSimulation(sim, 120, NEUTRAL_INPUT);
    expect(run.orbs.length).toBe(1);
    expect(run.essenceEarned).toBe(1);
    expect(ledger.grantedCount).toBe(1);
  });

  it("R-5.14: an entity with no prepared claim latches but grants nothing", () => {
    // With no enemy component store the tier is unrecoverable, so the step
    // invents nothing. This is the honest-gap behaviour, asserted so it cannot
    // silently become a fabricated reward later.
    const sim = liveSim();
    const handle = sim.world.handles.alloc();
    seedEnemyHealth(sim, handle, 0);

    const { ledger } = rewardStateFor(sim);
    stepSimulation(sim, 1, NEUTRAL_INPUT);

    const run = progressionFor(sim.world);
    expect(run.orbs.length).toBe(0);
    expect(run.essenceEarned).toBe(0);
    // Latched, so the sweep does not re-examine it each tick of the window.
    expect(ledger.granted.has(handle)).toBe(true);
  });

  it("R-5.14: the step is a no-op outside the live phase", () => {
    const sim = createSim(deps());
    sim.world.run.phase = "PAUSED";
    const handle = sim.world.handles.alloc();
    seedEnemyHealth(sim, handle, 0);
    rewardStateFor(sim).pending.claims.set(handle, basicClaim());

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
    // **This test used to call `publishStartingLoadout` itself** — with a
    // hardcoded `"emberling"` — and then assert its own return value. A reviewer
    // caught that it would still pass with the *production* caller in
    // `bootstrap.ts` deleted, which is the `AGENTS.md` §4 defect stated exactly:
    // "a test that still passes when the implementation body is deleted". It
    // tested the function, not the wiring — and the wiring was the entire point
    // of the seam.
    //
    // It now asserts the **composition root's** effect: `createSim` →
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
