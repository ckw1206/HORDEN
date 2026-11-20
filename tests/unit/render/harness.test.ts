import { describe, expect, it } from "vitest";
import { HIT_FLASH_S, buildDamageLabFrame, type LabFeedback } from "@/render/harness";
import type { RenderSnapshot } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import { allocHandle } from "@/core/ecs";
import { emptyWorldFields } from "./scene/snapshot-fixture";

/**
 * `15` §11.3.1/§11.3.2 fix the harness's job: it draws the `02` §9.1 snapshot
 * through flat placeholder primitives and shows **exactly two** feedback channels
 * beyond geometry — `DamageDealt`-driven damage numbers and hit flashes (`09`
 * §7.2/§7.3). These tests hold the pure frame builder to that job: it consumes
 * a snapshot and events and returns draw rows, with no DOM and no WebGL (so the
 * mapping is unit-testable, `AGENTS.md` §4).
 */

function snapshotWith(
  rows: readonly (readonly [number, number, number, number, number, number, number])[],
): RenderSnapshot {
  const entities = new Float32Array(rows.length * 7);
  const entityHandles = new Float64Array(rows.length);
  rows.forEach((row, i) => {
    row.forEach((v, lane) => (entities[i * 7 + lane] = v));
    entityHandles[i] = row[0];
  });
  return {
    tick: 10,
    alpha: 0.5,
    entities,
    entityHandles,
    player: {
      handle: allocHandle(1, 0),
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      grounded: true,
      stunned: false,
    },
    lockOnHandle: null,
    bosses: [],
    ...emptyWorldFields(),
  };
}

function damageDealt(
  target: EntityHandle,
  amount: number,
  wasCrit: boolean,
): GameEvent<"DamageDealt"> {
  return {
    kind: "DamageDealt",
    tick: 10,
    sourceHandle: allocHandle(1, 0),
    targetHandle: target,
    amount,
    overkill: 0,
    element: "Physical",
    wasCrit,
    abilityId: "fix_ability" as AbilityDefId,
  };
}

describe("render/harness buildDamageLabFrame — 15 §11.3", () => {
  it("draws one quad row per packed entity, carrying its position and tint", () => {
    const frame = buildDamageLabFrame(
      snapshotWith([[2, 1.5, 0, -3, 0, 4, 9]]),
      [],
      emptyFeedback(),
      HIT_FLASH_S,
    );
    expect(frame.quads).toHaveLength(1);
    expect(frame.quads[0]!.x).toBeCloseTo(1.5);
    expect(frame.quads[0]!.z).toBeCloseTo(-3);
    expect(frame.quads[0]!.tint).toBe(9);
  });

  it("anchors a damage number at the target entity's snapshot position (09 §7.2)", () => {
    const frame = buildDamageLabFrame(
      snapshotWith([[7, 2, 0, 4, 0, 1, 3]]),
      [damageDealt(allocHandle(7, 0), 42, false)],
      emptyFeedback(),
      HIT_FLASH_S,
    );
    expect(frame.numbers).toHaveLength(1);
    expect(frame.numbers[0]!.x).toBeCloseTo(2);
    expect(frame.numbers[0]!.z).toBeCloseTo(4);
    expect(frame.numbers[0]!.amount).toBe(42);
    expect(frame.numbers[0]!.crit).toBe(false);
  });

  it("marks a crit number so a crit is distinguishable (09 §7.3)", () => {
    const frame = buildDamageLabFrame(
      snapshotWith([[7, 0, 0, 0, 0, 1, 3]]),
      [damageDealt(allocHandle(7, 0), 5, true)],
      emptyFeedback(),
      HIT_FLASH_S,
    );
    expect(frame.numbers[0]!.crit).toBe(true);
  });

  it("drops a damage number whose target is not in the snapshot rather than guessing a position", () => {
    const frame = buildDamageLabFrame(
      snapshotWith([]),
      [damageDealt(allocHandle(7, 0), 5, false)],
      emptyFeedback(),
      HIT_FLASH_S,
    );
    expect(frame.numbers).toHaveLength(0);
  });

  it("flashes a flashed entity's quad to full discharge, and does not flash others", () => {
    const frame = buildDamageLabFrame(
      snapshotWith([
        [7, 0, 0, 0, 0, 1, 3],
        [9, 1, 0, 1, 0, 1, 3],
      ]),
      [],
      feedbackWith(7, 1),
      HIT_FLASH_S,
    );
    const flashed = frame.quads.find((q) => q.index === 7)!;
    const other = frame.quads.find((q) => q.index === 9)!;
    expect(flashed.flash).toBeCloseTo(1);
    expect(other.flash).toBe(0);
  });

  it("decays a flash by remaining time (09 §7.3 PRES_HIT_FLASH_S)", () => {
    const frame = buildDamageLabFrame(
      snapshotWith([[7, 0, 0, 0, 0, 1, 3]]),
      [],
      feedbackWith(7, HIT_FLASH_S / 2),
      HIT_FLASH_S,
    );
    expect(frame.quads[0]!.flash).toBeCloseTo(0.5);
  });
});

function emptyFeedback(): LabFeedback {
  return { flashUntil: new Map() };
}

function feedbackWith(targetIndex: number, remaining: number): LabFeedback {
  return { flashUntil: new Map([[targetIndex, remaining]]) };
}
