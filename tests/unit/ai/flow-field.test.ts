import { describe, expect, it } from "vitest";
import { buildSolidSet } from "@/sim/world";
import { FlowField, FLOW_REFRESH_TICKS } from "@/sim/ai/flow-field";

const BOUNDS = { minX: -40, maxX: 40, minZ: -40, maxZ: 40 };
const aabb = (minX: number, maxX: number, minZ: number, maxZ: number, maxY = 2) => ({
  aabb: { minX, maxX, minY: 0, maxY, minZ, maxZ },
});

/** Walk `steps` field steps of 2 m from `(x, z)`; returns where the walker ends and whether it hit a solid. */
function walk(field: FlowField, x: number, z: number, steps: number) {
  const dir = { x: 0, z: 0 };
  let px = x;
  let pz = z;
  for (let i = 0; i < steps; i += 1) {
    if (!field.direction(px, pz, dir)) break;
    px += dir.x * 2;
    pz += dir.z * 2;
  }
  return { x: px, z: pz };
}

describe("sim/ai flow field (D-672)", () => {
  // A 60 m wall across the middle with the only gap on the east end.
  const solids = buildSolidSet(0, [], [aabb(-40, 22, -1, 1)]);

  it("routes an enemy behind a wall around its end toward the player", () => {
    const field = new FlowField();
    field.refresh(solids, BOUNDS, 0, 0, 20);
    const end = walk(field, 0, -20, 60);
    expect(Math.hypot(end.x - 0, end.z - 20)).toBeLessThan(6);
  });

  it("returns false for the player's own cell and before any refresh", () => {
    const field = new FlowField();
    const out = { x: 0, z: 0 };
    expect(field.direction(0, -20, out)).toBe(false);
    field.refresh(solids, BOUNDS, 0, 0, 20);
    expect(field.direction(0, 20, out)).toBe(false);
  });

  it("only rebuilds on refresh ticks, so the field is a pure function of tick and player cell", () => {
    const a = new FlowField();
    const b = new FlowField();
    a.refresh(solids, BOUNDS, 0, 0, 20);
    b.refresh(solids, BOUNDS, 0, 0, 20);
    a.refresh(solids, BOUNDS, 7, 30, 30); // not a refresh tick: unchanged
    const outA = { x: 0, z: 0 };
    const outB = { x: 0, z: 0 };
    expect(a.direction(0, -20, outA)).toBe(b.direction(0, -20, outB));
    expect(outA).toEqual(outB);
    a.refresh(solids, BOUNDS, FLOW_REFRESH_TICKS, 30, 30);
    expect(a.direction(0, -20, outA)).toBe(true);
  });

  it("treats a step-height solid as open ground", () => {
    const open = buildSolidSet(0, [], [aabb(-40, 40, -1, 1, 0.3)]);
    const field = new FlowField();
    field.refresh(open, BOUNDS, 0, 0, 20);
    const end = walk(field, 0, -20, 25);
    expect(Math.hypot(end.x, end.z - 20)).toBeLessThan(6);
  });

  it("routes through a 6 m gap a body fits instead of round the wall's far end (D-694)", () => {
    // The gap's edges grow to ±1.8 m: 4 m cells that merely overlapped them sealed it, so the
    // field sent the walker some 75 m round an end of the wall instead of 40 m straight through.
    const gapped = buildSolidSet(0, [], [aabb(-30, -3, -1, 1), aabb(3, 30, -1, 1)]);
    const field = new FlowField();
    field.refresh(gapped, BOUNDS, 0, 0, 20);
    const end = walk(field, 0, -20, 22);
    expect(Math.hypot(end.x, end.z - 20)).toBeLessThan(4);
  });

  it("leads only to this tick's goal, so a walker headed elsewhere keeps its own way (D-694)", () => {
    const field = new FlowField();
    expect(field.leadsTo(0, 20)).toBe(false);
    field.refresh(solids, BOUNDS, 0, 0, 20);
    expect(field.leadsTo(0, 20)).toBe(true);
    expect(field.leadsTo(4, 20)).toBe(false);
    field.refresh(solids, BOUNDS, 1, 4, 20); // not a refresh tick: the goal still moves
    expect(field.leadsTo(4, 20)).toBe(true);
    expect(field.leadsTo(0, 20)).toBe(false);
  });
});
