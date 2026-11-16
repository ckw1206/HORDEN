/**
 * `R-21.10` contagion: a contagious status passes from a dead enemy to at most
 * `CONTAGION_MAX_TARGETS` nearest living enemies within `CONTAGION_RADIUS_M`, one tick after
 * the death, with the largest `sourceDamage` of the contagious instances.
 */
import { describe, expect, it } from "vitest";
import { creepingBlight } from "@/content/abilities";
import { CONTAGION_MAX_TARGETS, CONTAGION_RADIUS_M } from "@/content/classes";
import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import { DEATH_DURATION_TICKS } from "@/sim/lifecycle";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import {
  drive,
  equip,
  immortal,
  newHarness,
  spawnDummy,
  tape,
} from "../../abilities/ability-harness";
import { placePlayer, slay, statusesOf } from "./kit-helpers";

type Harness = ReturnType<typeof newHarness>;

/** Give `handle` a Poison instance with source damage `s`, contagious or not. */
function poison(h: Harness, handle: EntityHandle, s: number, contagion: boolean): void {
  statusStoreFor(h.sim.world).containerFor(handle).applyStatus("Poison", {
    sourceHandle: null,
    sourceDamage: s,
    nowTick: h.sim.world.tick,
    element: "Earth",
    contagion,
  });
}

/** The tick `handle` entered DYING (`R-7.6`). */
function deathTick(h: Harness, handle: EntityHandle): number {
  return healthStoreFor(h.sim.world).recordFor(handle).dyingUntilTick - DEATH_DURATION_TICKS;
}

/** Kill `corpse` and run until the tick after its death has resolved. */
function killAndSpread(h: Harness, corpse: EntityHandle): number {
  slay(h.sim, corpse);
  h.step(1, tape());
  const died = deathTick(h, corpse);
  expect(h.sim.world.tick).toBe(died); // the step that killed it
  return died;
}

function setup(): Harness {
  const h = newHarness();
  immortal(h.sim);
  placePlayer(h.sim, 0, 0);
  return h;
}

describe("R-21.10 contagion", () => {
  it("R-21.10: spreads on the tick after the death, not on the death tick", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const near = spawnDummy(h.sim, 22, 0);
    poison(h, corpse, 40, true);
    const died = killAndSpread(h, corpse);
    expect(statusesOf(h.sim, near, "Poison").length).toBe(0);
    h.step(1, tape());
    expect(h.sim.world.tick).toBe(died + 1);
    expect(statusesOf(h.sim, near, "Poison").length).toBe(1);
  });

  it("R-21.10: reaches at most CONTAGION_MAX_TARGETS, the nearest first, lowest entity index on a tie", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    // Four enemies at the same distance, then one nearer and one further.
    const ring = [
      spawnDummy(h.sim, 22, 0),
      spawnDummy(h.sim, 18, 0),
      spawnDummy(h.sim, 20, 2),
      spawnDummy(h.sim, 20, -2),
    ];
    const nearest = spawnDummy(h.sim, 20, 1);
    const far = spawnDummy(h.sim, 20, 4);
    poison(h, corpse, 40, true);
    killAndSpread(h, corpse);
    h.drainEvents();
    h.step(1, tape());
    const applied = h.drainEvents().filter((e) => e.kind === "StatusApplied");
    expect(applied.length).toBe(CONTAGION_MAX_TARGETS);
    const infected = [nearest, ...ring, far].filter(
      (e) => statusesOf(h.sim, e, "Poison").length > 0,
    );
    expect(CONTAGION_MAX_TARGETS).toBe(3);
    // The nearest, then the two lowest-index of the four equidistant ones.
    expect(infected).toEqual([nearest, ring[0]!, ring[1]!]);
  });

  it("R-21.10: never reaches an enemy beyond CONTAGION_RADIUS_M", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const out = spawnDummy(h.sim, 20 + CONTAGION_RADIUS_M + 0.5, 0);
    poison(h, corpse, 40, true);
    killAndSpread(h, corpse);
    h.step(1, tape());
    expect(statusesOf(h.sim, out, "Poison").length).toBe(0);
  });

  it("R-21.10: carries the largest sourceDamage among the contagious instances and the contagion flag", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const near = spawnDummy(h.sim, 21, 0);
    poison(h, corpse, 40, true);
    poison(h, corpse, 55, true);
    poison(h, corpse, 90, false); // larger, but not from a contagious application
    killAndSpread(h, corpse);
    h.step(1, tape());
    const [spread] = statusesOf(h.sim, near, "Poison");
    expect(spread!.sourceDamage).toBe(55);
    expect(spread!.contagion).toBe(true);
  });

  it("R-21.10: starts the new instance on a fresh base duration", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const near = spawnDummy(h.sim, 21, 0);
    poison(h, corpse, 40, true);
    const base = statusesOf(h.sim, corpse, "Poison")[0]!.remainingTicks;
    // Let the corpse's own instance age before it dies.
    drive(h, 30, tape());
    slay(h.sim, corpse);
    h.step(2, tape());
    const [spread] = statusesOf(h.sim, near, "Poison");
    expect(statusesOf(h.sim, corpse, "Poison")[0]!.remainingTicks).toBeLessThan(base - 30);
    // Applied at the start of the spread tick, then aged by that tick's status pass.
    expect(spread!.remainingTicks).toBe(base - 1);
  });

  it("R-21.10: spreads nothing from an instance that was not applied as contagious", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const near = spawnDummy(h.sim, 21, 0);
    poison(h, corpse, 40, false);
    killAndSpread(h, corpse);
    h.step(3, tape());
    expect(statusesOf(h.sim, near, "Poison").length).toBe(0);
  });

  it("R-21.10: obeys the target's stacking rules: Poison is added as an independent instance (R-8.4)", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const near = spawnDummy(h.sim, 21, 0);
    poison(h, near, 10, false);
    poison(h, corpse, 40, true);
    killAndSpread(h, corpse);
    h.step(1, tape());
    expect(statusesOf(h.sim, near, "Poison").map((i) => i.sourceDamage)).toEqual([10, 40]);
  });

  it("R-21.10: the spread instance spreads again when its bearer dies", () => {
    const h = setup();
    const first = spawnDummy(h.sim, 20, 0);
    const second = spawnDummy(h.sim, 22, 0);
    const third = spawnDummy(h.sim, 27, 0); // beyond the first corpse's reach, within the second's
    poison(h, first, 40, true);
    killAndSpread(h, first);
    h.step(1, tape());
    expect(statusesOf(h.sim, third, "Poison").length).toBe(0);
    slay(h.sim, second);
    h.step(3, tape());
    expect(statusesOf(h.sim, third, "Poison").length).toBe(1);
  });

  it("R-21.10: a dying enemy is not a target and is not infected by its own spread", () => {
    const h = setup();
    const corpse = spawnDummy(h.sim, 20, 0);
    const other = spawnDummy(h.sim, 21, 0);
    poison(h, corpse, 40, true);
    slay(h.sim, other);
    killAndSpread(h, corpse);
    h.step(1, tape());
    expect(statusesOf(h.sim, other, "Poison").length).toBe(0);
    expect(statusesOf(h.sim, corpse, "Poison").length).toBe(1);
  });

  it("R-21.10: the contagion flag is part of the hashed status row", () => {
    const h = setup();
    const a = spawnDummy(h.sim, 20, 0);
    poison(h, a, 40, false);
    const store = statusStoreFor(h.sim.world);
    const plain = [...store.get(idx(a))!.instances];
    store.peek(a)!.instances[0]!.contagion = true;
    const flagged = [...store.get(idx(a))!.instances];
    expect(flagged).not.toEqual(plain);
  });

  it("R-21.10: creeping_blight applies a contagious Poison to what it hits", () => {
    expect(creepingBlight.statusApplications).toEqual([
      { kind: "Poison", chance: 1.0, contagion: true },
    ]);
    const h = setup();
    equip(h.sim, [creepingBlight]);
    const target = spawnDummy(h.sim, 6, 0);
    drive(h, 120, tape(Math.PI / 2));
    const applied = statusesOf(h.sim, target, "Poison");
    expect(applied.length).toBeGreaterThan(0);
    expect(applied.every((i) => i.contagion)).toBe(true);
  });
});
