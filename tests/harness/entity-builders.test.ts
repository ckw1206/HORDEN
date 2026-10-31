import { describe, expect, it } from "vitest";
import { NULL_HANDLE } from "@/core/ecs";
import { mkBoss, mkDamageInstance, mkEnemy, mkOrb, mkPlayer } from "./entity-builders";

// 14 §3: every builder writes a fully-known component row — no field left to a
// stale default — so an assertion never depends on pool state. These tests assert
// the builders' real contract: the inputs appear on the row, and no field is
// left `undefined`.
describe("harness/entity-builders", () => {
  it("mkEnemy writes every field it is given", () => {
    const row = mkEnemy({ handle: NULL_HANDLE, tier: "fast", hp: 12, element: "Fire" });
    expect(row.tier).toBe("fast");
    expect(row.hp).toBe(12);
    expect(row.element).toBe("Fire");
    expect(row.position).toEqual({ x: 0, y: 0, z: 0 });
    for (const v of Object.values(row)) {
      expect(v).toBeDefined();
    }
  });

  it("mkPlayer writes every field, hp and maxHp independent", () => {
    const row = mkPlayer({ handle: NULL_HANDLE, hp: 70, maxHp: 100 });
    expect(row.hp).toBe(70);
    expect(row.maxHp).toBe(100);
    for (const v of Object.values(row)) {
      expect(v).toBeDefined();
    }
  });

  it("mkBoss writes the phase index it is given", () => {
    const row = mkBoss({ handle: NULL_HANDLE, tier: "guardian", hp: 500, phase: 2 });
    expect(row.phase).toBe(2);
    for (const v of Object.values(row)) {
      expect(v).toBeDefined();
    }
  });

  it("mkDamageInstance keeps the flags object it is given", () => {
    const flags = { wasCrit: true, canOverkill: false, canKnockback: true };
    const row = mkDamageInstance({
      sourceHandle: NULL_HANDLE,
      targetHandle: NULL_HANDLE,
      base: 30,
      element: "Lightning",
      flags,
    });
    expect(row.base).toBe(30);
    expect(row.flags).toBe(flags);
    for (const v of Object.values(row)) {
      expect(v).toBeDefined();
    }
  });

  it("mkOrb writes the xp value it is given (default 0 is not a stale default)", () => {
    const row = mkOrb({ handle: NULL_HANDLE, xpValue: 7 });
    expect(row.xpValue).toBe(7);
    for (const v of Object.values(row)) {
      expect(v).toBeDefined();
    }
  });

  it("an explicit position overrides the origin default", () => {
    const row = mkEnemy({
      handle: NULL_HANDLE,
      tier: "tank",
      hp: 1,
      element: "Earth",
      position: { x: 3, y: 4, z: 5 },
    });
    expect(row.position).toEqual({ x: 3, y: 4, z: 5 });
  });
});
