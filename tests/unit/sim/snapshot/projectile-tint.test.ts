// `02` §9.1: a projectile row's tint lane carries its emitting skill's row in the ability table
// plus one, so the renderer can colour the body by the skill (`22`).
import { describe, expect, it } from "vitest";
import { abilityRowOf, cinderBolt } from "@/content/abilities";
import { MESH_KIND } from "@/core/contracts";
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
