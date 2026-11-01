/**
 * The player entity, its `Health` row and `R-7.11`'s base health (M6-CAPABILITY).
 *
 * Every test name contains the `R-*` it asserts (`15` §5's gate), so the
 * rule-coverage checker sees `R-7.11` as covered. Every assertion drives the real
 * implementation — a test that still passed with the body deleted would assert
 * nothing (`AGENTS.md` §4), so each guard is shown to be load-bearing by the
 * mutation proof in the task report.
 *
 * The property under test, stated so its falsification is enumerable: **a
 * bootstrapped world contains exactly one player entity, it carries a `Health`
 * row whose `maxHealth` and `health` are `R-7.11`'s value, and the `Player` store
 * is the single answer to "which entity is the player".**
 */

import { describe, expect, it } from "vitest";
import { idx } from "@/core/ecs";
import {
  PLAYER_BASE_HEALTH,
  computeMaxHealth,
  type HealthStore,
  type PlayerStore,
} from "@/sim/combat";
import { allocatePlayerEntity, playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

/** A Classic sim over the fixed-version stub registry, as the gate fixtures use. */
function classicSim() {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** The world's `Health` store, by its `02` §4.4 name. */
function healthStoreOf(world: object): HealthStore {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Health",
  ) as HealthStore;
}

/** The world's `Player` store, by its `02` §4.4 name. */
function playerStoreOf(world: object): PlayerStore {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Player",
  ) as PlayerStore;
}

describe("M6-CAPABILITY — the player entity and R-7.11's base health", () => {
  it("R-7.11: a bootstrapped world has a player entity with maxHealth === PLAYER_BASE_HEALTH", () => {
    const { sim } = classicSim();
    const handle = playerHandleOf(sim.world);

    expect(handle, "bootstrapSim must allocate the player").toBeDefined();
    const record = healthStoreOf(sim.world).peek(handle!);
    expect(record, "the player must carry a Health row").toBeDefined();
    // R-7.11 is the base; R-7.1's model with no upgrades is the base unchanged.
    expect(record!.maxHealth).toBe(PLAYER_BASE_HEALTH);
    expect(record!.maxHealth).toBe(100.0);
  });

  it("R-7.11: the player starts at FULL health, not at the reset 0", () => {
    const { sim } = classicSim();
    const handle = playerHandleOf(sim.world)!;
    const record = healthStoreOf(sim.world).peek(handle)!;

    // `createHealth` leaves health at 0; the writer must set it to maxHealth.
    // Asserting the exact value (not just `> 0`) is what makes deleting the
    // initialisation line fail here rather than pass on a 0 default.
    expect(record.health).toBe(PLAYER_BASE_HEALTH);
    expect(record.health).toBe(record.maxHealth);
  });

  it("R-7.1: the player's maxHealth is baseMaxHealth × (1 + Σpct) + Σflat, so an upgrade scales it", () => {
    // The whole point of R-7.11 existing: `maxHealthPct` records must have a real
    // base. This drives `computeMaxHealth` through the same writer the run uses,
    // with non-zero sums, so a writer that ignored its arguments would fail.
    const { sim } = classicSim();
    const handle = allocatePlayerEntity(sim.world, 0.08, 5);
    const record = healthStoreOf(sim.world).peek(handle)!;

    expect(record.maxHealth).toBe(computeMaxHealth(PLAYER_BASE_HEALTH, 0.08, 5));
    expect(record.maxHealth).toBe(113);
    // And the base case is still the base case — the sums are not baked in.
    const bare = allocatePlayerEntity(sim.world);
    expect(healthStoreOf(sim.world).peek(bare)!.maxHealth).toBe(PLAYER_BASE_HEALTH);
  });

  it("R-7.11: the Player store row is the SINGLE answer to which entity is the player", () => {
    const { sim } = classicSim();
    const store = playerStoreOf(sim.world);
    const handle = playerHandleOf(sim.world)!;

    // The store row exists for the player's slot...
    expect(store.has(idx(handle))).toBe(true);
    // ...and the derivation from it agrees with `handles` — so there is one
    // player and no second source of truth to disagree with.
    const rows: number[] = [];
    store.forEachRow((index) => rows.push(index));
    expect(rows).toEqual([idx(handle)]);
  });

  it("R-16.5: the player's Health and Player rows are both foldable by the committed store set", () => {
    // `stateHash` throws when a `built` store is missing or malformed. If either
    // store were absent from `world.stores.byName`, or the `Player` row were not
    // written, this would throw rather than hash.
    const h = classicSim();
    expect(() => h.hash()).not.toThrow();
  });

  it("R-7.11: the player is the FIRST allocated entity, so the handle is deterministic", () => {
    // Two freshly bootstrapped worlds from one seed must place the player at the
    // same slot: the player's identity is gameplay state a replay depends on
    // (`R-16.1`, `R-16.7`).
    const a = classicSim();
    const b = classicSim();
    expect(playerHandleOf(a.sim.world)).toBe(playerHandleOf(b.sim.world));
    // Slot 0 is the reserved NULL_HANDLE, so the first real entity is slot 1.
    expect(idx(playerHandleOf(a.sim.world)!)).toBe(1);
  });
});
