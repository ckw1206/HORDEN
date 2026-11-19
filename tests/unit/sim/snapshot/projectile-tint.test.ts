// `02` §9.1: a projectile row's tint lane carries its emitting skill's row in the ability table
// plus one, so the renderer can colour the body by the skill (`22`).
import { describe, expect, it } from "vitest";
import { abilityRowOf, cinderBolt } from "@/content/abilities";
import { MESH_KIND } from "@/core/contracts";
import { stateHash } from "@/sim/hash";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { drive, equip, newHarness, spawnDummy } from "../../abilities/ability-harness";

describe("projectile rows carry the skill (02 §9.1)", () => {
  it("publishes the emitting skill's ability row plus one in the tint lane", () => {
    const h = newHarness();
    spawnDummy(h.sim, 12, 0);
    equip(h.sim, [cinderBolt]);
    let tints: number[] = [];
    for (let i = 0; i < 90 && tints.length === 0; i += 1) {
      drive(h, 1);
      const snap = publishRenderSnapshot(h.sim, 0);
      const rows = snap.entityHandles.length;
      tints = [];
      for (let r = 0; r < rows; r += 1) {
        if (snap.entities[r * 7 + 5] === MESH_KIND.UNSPECIFIED_OR_PROJECTILE) {
          tints.push(snap.entities[r * 7 + 6]!);
        }
      }
    }
    expect(tints.length).toBeGreaterThan(0);
    expect(abilityRowOf("cinder_bolt")).toBeGreaterThanOrEqual(0);
    for (const t of tints) expect(t).toBe(abilityRowOf("cinder_bolt") + 1);
  });
});

describe("an enemy's shot is drawn on the hostile lane (16 §12.1)", () => {
  const spawnShot = (
    h: ReturnType<typeof newHarness>,
    faction: "player" | "enemy",
    x: number,
  ): void => {
    const store = h.sim.world.stores.byName.get("Projectile") as unknown as {
      spawn(spec: unknown): unknown;
    };
    store.spawn({
      ownerHandle: 0,
      ownerFaction: faction,
      behaviorKind: "straight",
      position: { x, y: 1, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      lifetimeTicks: 100,
      pierceRemaining: 0,
      homingTarget: null,
      ballistic: false,
      damage: { baseDamage: 1, element: "Fire", critEligible: true, bypassShield: false },
    });
  };
  const lanesAt = (h: ReturnType<typeof newHarness>): number[] => {
    const snap = publishRenderSnapshot(h.sim, 0);
    const out: number[] = [];
    for (let r = 0; r < snap.entityHandles.length; r += 1) {
      const lane = snap.entities[r * 7 + 5]!;
      if (lane === MESH_KIND.UNSPECIFIED_OR_PROJECTILE || lane === MESH_KIND.PROJECTILE_HOSTILE) {
        out.push(lane);
      }
    }
    return out;
  };

  it("16 §12.1: an enemy shot lands on the hostile lane and a player shot on the friendly lane", () => {
    const enemy = newHarness();
    spawnShot(enemy, "enemy", 9);
    expect(lanesAt(enemy)).toEqual([MESH_KIND.PROJECTILE_HOSTILE]);
    const player = newHarness();
    spawnShot(player, "player", 9);
    expect(lanesAt(player)).toEqual([MESH_KIND.UNSPECIFIED_OR_PROJECTILE]);
  });

  it("R-2.12: publishing the lane leaves the state hash where it was", () => {
    const h = newHarness();
    spawnShot(h, "enemy", 9);
    spawnShot(h, "player", 11);
    const before = stateHash(h.sim.world);
    publishRenderSnapshot(h.sim, 0);
    expect(stateHash(h.sim.world)).toBe(before);
  });
});
