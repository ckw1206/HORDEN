/**
 * `R-21.8` — the `ground_line` delivery: circles along the aim, delayed by `lineStepS`, stopped
 * by the region's bounds and obstacles, held in the ability-zone store and hashed with it.
 *
 * A circle reaches an enemy whose capsule meets it, so a probe that must meet one circle only
 * stands 1.5 m beside its centre: inside `radiusM` and out of the neighbours' reach (2.5 m).
 */
import { describe, expect, it } from "vitest";
import { thornlineEruption } from "@/content/abilities";
import type { EntityHandle } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import { foldAbilityZones } from "@/sim/hash/zone-fold";
import { peekAbilityZones } from "@/sim/systems/ability-zones";
import {
  damageEvents,
  drive,
  equip,
  immortal,
  newHarness,
  spawnDummy,
  tape,
} from "../../abilities/ability-harness";
import { placePlayer } from "./kit-helpers";

/** Aim yaws: the aim is `(sin yaw, cos yaw)` on XZ (`R-14.7`). */
const AIM_PLUS_X = Math.PI / 2;
const AIM_MINUS_Z = Math.PI;
const AIM_PLUS_Z = 0;

type Harness = ReturnType<typeof newHarness>;

function liveZones(h: Harness) {
  const store = peekAbilityZones(h.sim.world);
  return store === undefined ? [] : store.records.filter((z) => z.live);
}

/** A harness with the eruption equipped and the player at `(px, pz)`. */
function setup(px: number, pz: number, extra = 0): Harness {
  const h = newHarness();
  immortal(h.sim);
  equip(h.sim, [thornlineEruption]);
  if (extra !== 0) {
    const run = h.sim.world.progression;
    run.modifiers.push({
      id: run.nextModifierId,
      sourceKind: "runUpgrade",
      sourceId: "test",
      stat: "areaDamagePct",
      op: "pctAdd",
      value: extra,
    });
    run.nextModifierId += 1;
  }
  placePlayer(h.sim, px, pz);
  return h;
}

/** Hits of the eruption on `handle` as `{tick, amount}`. */
function eruptionHits(events: ReturnType<Harness["drainEvents"]>, handle: EntityHandle) {
  return damageEvents(events, handle).filter((e) => e.abilityId === "thornline_eruption");
}

describe("R-21.8 ground line", () => {
  it("R-21.8: places lineCount circles, the i-th at (i+1) × lineSpacingM and due i × lineStepS after the fire", () => {
    const h = setup(0, 0);
    // One probe per circle, 1.5 m beside its centre: circle i alone meets probe i.
    const probes = [0, 1, 2, 3, 4, 5].map((i) => spawnDummy(h.sim, (i + 1) * 2, 1.5));
    h.drainEvents();
    drive(h, 60, tape(AIM_PLUS_X));
    const events = h.drainEvents();
    const ticks = probes.map((p) => eruptionHits(events, p).map((e) => e.tick));
    expect(ticks.every((t) => t.length === 1)).toBe(true);
    const fireTick = ticks[0]![0]!;
    ticks.forEach((t, i) => {
      expect(t[0]! - fireTick).toBe(secondsToTicks(i * thornlineEruption.lineStepS!));
    });
    expect(thornlineEruption.lineCount).toBe(6);
  });

  it("R-21.8: stops at the first circle whose centre is inside an obstacle (R-2.2)", () => {
    // The outer region's obstacle spans x ∈ [-5, 5], z ∈ [-57, -53]. Circles fall at
    // z = -47, -49, -51 and -53 (inside). A probe at z = -54.5 meets only a circle at -53.
    const h = setup(0, -45);
    const lastPlaced = spawnDummy(h.sim, 0, -50);
    const blocked = spawnDummy(h.sim, 0, -54.5);
    h.drainEvents();
    drive(h, 60, tape(AIM_MINUS_Z));
    const events = h.drainEvents();
    expect(eruptionHits(events, lastPlaced).length).toBeGreaterThan(0);
    expect(eruptionHits(events, blocked).length).toBe(0);
  });

  it("R-21.8: stops at the first circle whose centre is outside the region bounds (R-2.2)", () => {
    // Bounds reach z = 120. Circles fall at z = 116, 118, 120 and 122 (outside).
    const h = setup(0, 114);
    const placed = spawnDummy(h.sim, 0, 119);
    const beyond = spawnDummy(h.sim, 0, 123.5);
    h.drainEvents();
    drive(h, 60, tape(AIM_PLUS_Z));
    const events = h.drainEvents();
    expect(eruptionHits(events, placed).length).toBeGreaterThan(0);
    expect(eruptionHits(events, beyond).length).toBe(0);
  });

  it("R-21.8: each circle deals one instance to an enemy it meets, off the line nothing (R-5.13)", () => {
    const h = setup(0, 0);
    const onLine = spawnDummy(h.sim, 2, 1.5);
    const offLine = spawnDummy(h.sim, 2, 6);
    h.drainEvents();
    drive(h, 60, tape(AIM_PLUS_X));
    const events = h.drainEvents();
    expect(eruptionHits(events, onLine).length).toBe(1);
    expect(eruptionHits(events, offLine).length).toBe(0);
  });

  it("R-21.8: is area-flagged: areaDamagePct scales its instances (R-20.4)", () => {
    const amountWith = (extra: number): number => {
      const h = setup(0, 0, extra);
      const probe = spawnDummy(h.sim, 2, 1.5);
      h.drainEvents();
      drive(h, 20, tape(AIM_PLUS_X));
      return eruptionHits(h.drainEvents(), probe)[0]!.amount;
    };
    expect(amountWith(0.5) / amountWith(0)).toBeCloseTo(1.5, 6);
  });

  it("R-21.8: pending circles are hashed with the zone store (position and due tick)", () => {
    const h = setup(0, 0);
    spawnDummy(h.sim, 4, 0);
    for (let i = 0; i < 10 && liveZones(h).length === 0; i += 1) h.step(1, tape(AIM_PLUS_X));
    const zones = liveZones(h);
    expect(zones.length).toBeGreaterThan(0);
    const before = foldAbilityZones(0n, h.sim.world);
    const last = zones[zones.length - 1]!;
    last.x += 0.5;
    const moved = foldAbilityZones(0n, h.sim.world);
    last.x -= 0.5;
    last.nextTickAt += 1;
    const delayed = foldAbilityZones(0n, h.sim.world);
    last.nextTickAt -= 1;
    expect(moved).not.toBe(before);
    expect(delayed).not.toBe(before);
    expect(foldAbilityZones(0n, h.sim.world)).toBe(before);
  });

  it("R-21.8: every circle is released once it resolves (zone pool invariant)", () => {
    const h = setup(0, 0);
    spawnDummy(h.sim, 4, 0);
    drive(h, 10, tape(AIM_PLUS_X));
    expect(peekAbilityZones(h.sim.world)!.liveCount).toBeGreaterThan(0);
    drive(h, 60, tape(AIM_PLUS_X));
    // The 6 s cooldown has not elapsed: all six circles resolved and freed their slots.
    expect(peekAbilityZones(h.sim.world)!.liveCount).toBe(0);
  });
});
